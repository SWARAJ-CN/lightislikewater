"""Register the animated underjaw, nape and side collar to the cast turnarounds."""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from .face import FITS
from .head_volume import deform_surfaces
from .portrait_fit import raster
from .profile_sculpt import accessor_array, read_glb
from .profile_texture import Lateral, encoded
from .register_profile import SIDE, outline
from .surfaces import CAST, between

HERE = Path(__file__).resolve().parent
# Upper edge of the photographed collar, in each side turnaround's pixel grid.
# The shirt rises at the nape and falls at the base of the throat.
COLLARS = {
    'toto': ((736,190),(751,178),(768,169),(787,160),(805,156),(821,162)),
    'joel': ((734,198),(747,190),(761,182),(780,175),(799,172),(819,176)),
    'mother': ((737,187),(751,174),(766,164),(782,157),(794,156),(809,158)),
    'father': ((716,169),(734,153),(748,143),(764,136),(779,132),(796,131))
}


class Neck:
    def __init__(self, name, positions, faces):
        with (HERE / 'profile-registration.json').open() as fd:
            self.side = Lateral(name, json.load(fd)[name])
        # A few antialiased hair tips on the pink studio background retain a
        # magenta rim. Extend the adjacent photographed fiber/skin color into
        # these texels before sampling the narrow hairline over the collar.
        view_rgb = self.side.view.rgb
        red, green, blue = view_rgb.astype('i2').transpose(2,0,1)
        spill = (red > green+20) & (blue > green+1)
        spill = ndimage.binary_dilation(spill, iterations=1)
        if spill.any():
            nearest = ndimage.distance_transform_edt(spill, return_distances=False, return_indices=True)
            view_rgb[spill] = view_rgb[nearest[0][spill], nearest[1][spill]]
        self.collar = np.array(COLLARS[name]).T
        self.height = CAST[name].height
        self.chin = FITS[name][-1]
        self.side_chin = SIDE[name][-1]
        front, view = self.side.front, self.side.view
        self.scale = self.height / view.height
        self.rows = np.arange(self.chin - 39, self.chin + 99)
        self.y = self.height * (1 - (self.rows - front.top) / front.height)
        self.base_front, self.base_back = self.outlines(positions, faces)
        # Use the actual breadth of each ring to parameterize its flanks. The
        # old arcsine UV projection pinches flat on the outside of the shoulder.
        self.right, self.left = self.outlines(positions[:,[2,1,0]], faces)
        spans = np.asarray([(row[0][0], row[-1][1]) for row in view.rows], dtype=float)
        sheet_rows = np.arange(len(spans)) / (len(spans) - 1) * view.height + view.top
        side_rows = self.photo_rows(self.rows)
        self.photo_front, self.photo_back = [
            np.interp(side_rows, sheet_rows, ndimage.gaussian_filter1d(c, 1.2))
            for c in spans.T
        ]
        target_z = (self.side.depth_origin - np.asarray([self.photo_front, self.photo_back])) * self.scale
        # The rear boundary of the upper reference can be bun or curls. Stop at
        # the hairline and bring the nape into alignment only below that point.
        front_band = between(self.rows,self.chin-19,self.chin-3)*(1-between(self.rows,self.chin+24,self.chin+53))
        rear_band = between(self.rows,self.chin-12,self.chin+3)*(1-between(self.rows,self.chin+28,self.chin+53))
        front_error = ndimage.gaussian_filter1d(target_z[0]-self.base_front,6)
        back_error = ndimage.gaussian_filter1d(target_z[1]-self.base_back,3.4)
        self.front_delta = np.clip(front_band*front_error*.48,-.004,.004)
        self.back_delta = np.clip(rear_band*back_error*.80,-.010,.010)
        # Slope limits keep the fitted skin normals continuous under a moving
        # jaw. A photographic chin edge moves a long way across just one row.
        for curve,limit in ((self.front_delta,.19),(self.back_delta,.30)):
            step = self.scale*limit
            for i in range(1,len(curve)):
                curve[i] = np.clip(curve[i],curve[i-1]-step,curve[i-1]+step)

    def photo_rows(self, rows):
        # At the neckline use the registered chin. At the shoulder the camera
        # landmarks converge back onto the measured standing-height calibration.
        front, view = self.side.front, self.side.view
        whole = view.top + (rows - front.top) * view.height / front.height
        from_chin = self.side_chin + (rows-self.chin) * view.height / front.height
        return from_chin + (whole-from_chin)*between(rows, self.chin+27, self.chin+86)

    def outlines(self, p, faces):
        return outline(p, faces, self.y), -outline(p*[1,1,-1], faces, self.y)

    def row(self, y):
        front = self.side.front
        return front.top + (1 - y / self.height) * front.height

    def axial(self, rows, z, limits):
        front, back = (np.interp(rows, self.rows, curve) for curve in limits)
        return np.clip((z-back) / np.maximum(front-back, .025), 0, 1)

    def warp(self, p):
        delta = np.zeros_like(p)
        rows = self.row(p[:,1])
        within = (rows > self.chin-22) & (rows < self.chin+57)
        if np.any(within):
            r, z = rows[within], p[within,2]
            along = self.axial(r, z, (self.base_front, self.base_back))
            # Keep the approved center-front chin and throat. The transition
            # under the mandible belongs to the flanks and blends into the nape.
            left,right = (np.interp(r,self.rows,c) for c in (self.left,self.right))
            breadth = np.abs(2*p[within,0]-left-right)/np.maximum(right-left,.035)
            throat = between(along,.20,.98)*np.interp(r,self.rows,self.front_delta)*between(breadth,.23,.73)
            nape = (1-between(along, .02, .73)) * np.interp(r, self.rows, self.back_delta)
            delta[within,2] = throat + nape
        return delta

    def directions(self, p, rows):
        left, right = (np.interp(rows, self.rows, curve) for curve in (self.left, self.right))
        x = (2*p[:,0]-left-right)/np.maximum(right-left, .035)
        z = 2*self.axial(rows,p[:,2],self.final_limits)-1
        return np.arctan2(x, z)

    def color_uv(self, original, p):
        rows = self.row(p[:,1])
        theta = self.directions(p,rows)
        old = ((original[:,0]*2048-3.5)/1113-.5)*2*np.pi
        angular_shift = (theta-old+np.pi) % (2*np.pi)-np.pi
        along = between(rows, self.chin-19, self.chin+1)*(1-between(rows,self.chin+57,self.chin+90))
        # The front and back stay on their original UVs. Existing seam-split
        # vertices remain associated with their own side of the mirror seam.
        gain = along*between(np.abs(np.sin(old)), .42, .82)*(original[:,0]<1120/2048)
        uv = original.copy()
        uv[:,0] += angular_shift * gain * 1113/(2048*2*np.pi)
        # At the shoulder apex the sleeve's cylindrical unwrap clamps a whole
        # patch of triangles onto its first texel row. Give those triangles
        # true height and depth coordinates before projecting the collar.
        for left,right in ((1120,1312),(1312,1504)):
            mask = (original[:,0]>=left/2048) & (original[:,0]<right/2048)
            r = rows[mask]
            upper = r.min()-1
            anchor = self.chin+72
            near = np.abs(r-anchor)<4
            level = np.median(original[mask,1][near])
            span = right-left-7
            old_angle = ((original[mask,0]*2048-left-3.5)/span-.5)*2*np.pi
            along = self.axial(r,p[mask,2],self.final_limits)
            wanted = np.sign(old_angle)*np.arccos(np.clip(2*along-1,-1,1))
            blend = 1-between(r,self.chin+47,anchor)
            uv[mask,0] += (wanted-old_angle)*span/(2*np.pi*2048)*blend*between(np.abs(np.sin(old_angle)),.32,.65)
            uv[mask,1] += (level*(r-upper)/(anchor-upper)-original[mask,1])*blend
        return uv

    def paint(self, atlas, old_uv, new_uv, p, normals, faces):
        w,h = atlas.size
        rows = self.row(p[:,1])
        band = (rows[faces].min(axis=1) < self.chin+93) & (rows[faces].max(axis=1) > self.chin-36)
        original = np.asarray(atlas)
        xy = new_uv*[w,h] - .5
        values = np.column_stack([p,old_uv,normals[:,[0,2]]])
        # The top of a sleeve meets the coat on a separate UV island. Bake the
        # identical optical projection onto both sides of this chart boundary.
        for start,end in ((0,1120), (1120,1312), (1312,1504)):
            group = band & (new_uv[faces,0].min(axis=1)>=start/2048) & (new_uv[faces,0].max(axis=1)<end/2048)
            selected = faces[group]
            if selected.size:
                self.paint_chart(atlas,original,xy,values,selected)

    def paint_chart(self, atlas, original, xy, values, faces):
        w,h = atlas.size
        lo = np.maximum(np.floor(xy[faces].min(axis=(0,1))).astype(int),0)
        hi = np.minimum(np.ceil(xy[faces].max(axis=(0,1))).astype(int)+1,[w,h])
        x0,y0 = lo
        x1,y1 = hi
        points = raster(xy-lo, values, faces, (y1-y0, x1-x0))
        yy,xx = np.where(np.isfinite(points[:,:,0]))
        positions = points[yy,xx,:3]
        source_uv = points[yy,xx,3:5]
        nx,nz = points[yy,xx,5:].T
        rows = self.row(positions[:,1])
        # The camera sees a single collar line from each side. Reproject the
        # same registered line onto both sides of the skinned cylindrical UV.
        t = self.axial(rows, positions[:,2], self.final_limits)
        left = np.interp(rows, self.rows, self.photo_front)
        right = np.interp(rows, self.rows, self.photo_back)
        px = right + t*(left-right)
        py = self.photo_rows(rows)
        side = self.side
        grid = [py*2, (px-side.x_origin)*2]
        tx,ty = [ndimage.map_coordinates(c, grid, order=1, mode='nearest') for c in side.map.transpose(2,0,1)]
        detail = np.stack([ndimage.map_coordinates(c, [ty,tx], order=1, mode='nearest') for c in side.rgb.transpose(2,0,1)], axis=1)
        lower = side.view.pixels(px, (py-side.view.top)/side.view.height)
        # Only use the close-up's fine details on overlapping skin. The jacket
        # and portrait have slightly different folds. Mixing broad color from
        # both pictures would print a second shirt/scarf edge around the neck.
        soft = np.stack([ndimage.map_coordinates(ndimage.gaussian_filter(c,2.4),
                         [ty,tx],order=1,mode='nearest') for c in side.rgb.transpose(2,0,1)],axis=1)
        match = 1-between(np.max(np.abs(detail-lower),axis=1),15,33)
        detail_weight = match * (1-between(ty,len(side.rgb)*.86,len(side.rgb)*.978))
        color = lower + (detail-soft)*detail_weight[:,None]
        theta = self.directions(positions,rows)
        facing = nz/np.maximum(np.hypot(nx,nz), .001)
        # Front-facing lapels, clavicles and the center of the throat retain
        # their frontal photo even when they sit near the side in projection.
        angle = np.cos(theta)
        side_view = (1-between(angle,.30,.76))*(1-between(facing,.04,.66))
        lower_neck = between(rows, self.chin-16, self.chin+1)
        # On a child the back of the scarf sits considerably higher than the
        # throat. The nape needs its real skin color before the front of the
        # chin begins to blend, or the old scarf stays visible above the new.
        nape = (1-between(t,.46,.71))*between(rows,self.chin-34,self.chin-17)
        shoulder = 1-between(rows, self.chin+55, self.chin+90)
        weight = side_view*np.maximum(lower_neck,nape)*shoulder
        old = np.asarray(atlas.crop((x0,y0,x1,y1)), dtype='f4').copy()
        source = np.stack([ndimage.map_coordinates(c,[source_uv[:,1]*h-.5,source_uv[:,0]*w-.5],
                           order=1,mode='nearest') for c in original.transpose(2,0,1)],axis=1).astype(float)
        coat = source + (color-source)*weight[:,None]
        # Use the camera's orthographic rays across the actual skin strip.
        # Normalizing to every horizontal silhouette would abruptly pull the
        # loose hair forward where the wide bun gives way to the thin nape.
        optical_x = np.clip(side.depth_origin-positions[:,2]/self.scale,left+.8,right-.8)
        direct = side.view.pixels(optical_x,(py-side.view.top)/side.view.height)
        collar_y = np.interp(optical_x,*self.collar)
        # At the anterior neck the same surface is oblique to both cameras.
        # Allow the side view to cover it until the photographed shirt begins.
        # The frontal blouse, tie and scarf knot keep their center projection.
        neck_strip = 1-between(py-collar_y,2,13)
        read_side = (1-between(angle,.76,.95))*np.maximum(lower_neck,nape)
        alpha = neck_strip*read_side
        old[yy,xx] = coat + (direct-coat)*alpha[:,None]
        valid = np.isfinite(points[:,:,0])
        distance, nearest = ndimage.distance_transform_edt(~valid,return_indices=True)
        gutter = (distance>0) & (distance<=4)
        old[gutter] = old[nearest[0][gutter],nearest[1][gutter]]
        atlas.paste(Image.fromarray(np.clip(old,0,255).astype('u1')), (x0,y0))


def fit_neck(name, path):
    path = Path(path)
    buf, doc, start = read_glb(path)
    extras = doc['asset'].setdefault('extras', {})
    revision = extras.get('neckProfileFit', 0)
    if revision == 4:
        return
    if revision:
        raise ValueError('Apply the neck fit to the registered pre-neck geometry.')
    body = next(m for m in doc['meshes'] if m['name'].lower()==name)['primitives'][0]
    def read(index):
        return accessor_array(buf,doc,start,index)[0]
    attr = body['attributes']
    faces = read(body['indices']).reshape(-1,3)
    neck = Neck(name, read(attr['POSITION']), faces)
    deform_surfaces(doc,buf,start,neck.warp)
    positions = read(attr['POSITION'])
    neck.final_limits = neck.outlines(positions,faces)

    mat = doc['materials'][body['material']]['pbrMetallicRoughness']
    source = doc['textures'][mat['baseColorTexture']['index']]['source']
    image_index = doc['images'][source]['bufferView']
    source_view = doc['bufferViews'][image_index]
    off = start + source_view['byteOffset']
    atlas = Image.open(io.BytesIO(buf[off:off+source_view['byteLength']])).convert('RGB')
    original_uv = read(attr['TEXCOORD_0'])
    uv = neck.color_uv(original_uv, positions)
    neck.paint(atlas,original_uv,uv,positions,read(attr['NORMAL']),faces)
    # Keep normal and roughness aligned with the original chart. Only
    # the photographic color uses the corrected collar and sleeve rings.
    uv_bytes = uv.astype('<f4').tobytes()
    uv_view = len(doc['bufferViews'])
    doc['bufferViews'].append({'buffer':0,'byteOffset':0,'byteLength':len(uv_bytes),'target':34962})
    attr['TEXCOORD_1'] = len(doc['accessors'])
    doc['accessors'].append({'bufferView':uv_view,'componentType':5126,'count':len(uv),'type':'VEC2'})
    mat['baseColorTexture']['texCoord'] = 1
    picture = encoded(atlas,94)
    binary = bytearray()
    for i,view in enumerate(doc['bufferViews']):
        off = start+view['byteOffset']
        data = picture if i==image_index else uv_bytes if i==uv_view else buf[off:off+view['byteLength']]
        view.update(byteOffset=len(binary), byteLength=len(data))
        binary.extend(data)
        binary.extend(b'\0'*(-len(binary)%4))
    doc['buffers'][0]['byteLength'] = len(binary)
    extras['neckProfileFit'] = 4
    desc = json.dumps(doc,separators=(',',':')).encode()
    desc += b' '*(-len(desc)%4)
    tmp = path.with_suffix('.neck.tmp')
    tmp.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(desc)+len(binary))+
                    struct.pack('<I4s',len(desc),b'JSON')+desc+
                    struct.pack('<I4s',len(binary),b'BIN\0')+binary)
    tmp.replace(path)
