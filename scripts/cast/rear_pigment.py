"""Bake the registered rear photographic view into the occiput, nape and groom."""
import io
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from .portrait_fit import raster
from .profile_sculpt import accessor_array, node_matrices, read_glb
from .register_profile import outline
from .surfaces import CAST, between, load_views
from .texture_views import read_image, texture_view, write_views


class RearPortrait:
    def __init__(self, name, vertices, triangles):
        self.actor = CAST[name]
        self.back = load_views(name)[2]
        image = Image.open(Path(__file__).with_name('references')/'rear-detail.webp').convert('RGB')
        self.size = image.width//2
        idx = list(CAST).index(name)
        tx,ty = (idx%2)*self.size,(idx//2)*self.size
        rgb = np.array(image.crop((tx,ty,tx+self.size,ty+self.size)),dtype='f4')
        r,g,b = rgb.transpose(2,0,1)
        foreground = np.minimum(r,b)-g < 22
        footprint = ndimage.binary_fill_holes(ndimage.binary_closing(foreground,iterations=2))
        valid = ndimage.binary_erosion(footprint,iterations=4)
        fringe = (b>g*1.10)&(r>g*1.14)&(b>r*.85)
        valid &= ~(fringe & ~ndimage.binary_erosion(valid,iterations=4))
        nearest = ndimage.distance_transform_edt(~valid,return_distances=False,return_indices=True)
        self.photo = rgb[tuple(nearest)]
        # Register each horizontal section to its actual silhouette. The
        # costume sheet's bounding-box centre includes shoes/sleeves and
        # differs from the head centre, especially on Joel. Using it directly
        # stretches off-image pixels (including the reference ear) into bands.
        yy = np.arange(self.size)
        occupied = np.any(valid,axis=1)
        left = np.argmax(valid,axis=1)
        right = self.size-1-np.argmax(valid[:,::-1],axis=1)
        self.mid = ndimage.gaussian_filter1d(np.interp(yy,yy[occupied],((left+right)*.5)[occupied]),12)
        self.radius = ndimage.gaussian_filter1d(np.interp(yy,yy[occupied],((right-left)*.5)[occupied]),12)
        self.clearance = ndimage.distance_transform_edt(valid).astype('f4')
        # The rear close-up uses the same square crop as its full costume sheet.
        # The body's X axis points left in a photograph taken from behind.
        head = self.back.rows[:round((self.actor.chin+.02)*1024)]
        center = (min(row[0][0] for row in head)+max(row[-1][1] for row in head))*.5
        self.extent = round(self.back.height*(self.actor.chin+.059))
        self.x0 = round(center-self.extent/2)
        self.y0 = self.back.top-round(self.extent*.075)

        self.rows = np.linspace(self.actor.height*(1-self.actor.chin-.16),vertices[:,1].max()-.001,200)
        x = vertices[:,[2,1,0]]
        front = outline(vertices,triangles,self.rows)
        back = -outline(vertices*[1,1,-1],triangles,self.rows)
        right = outline(x,triangles,self.rows)
        left = -outline(x*[1,1,-1],triangles,self.rows)
        self.cx,self.cz = (right+left)*.5,(front+back)*.5
        self.rx,self.rz = np.maximum((right-left)*.5,.003),np.maximum((front-back)*.5,.003)
        self.cx = ndimage.gaussian_filter1d(self.cx,2.5)
        self.rx = ndimage.gaussian_filter1d(self.rx,2.5)

    def pigment(self, positions):
        px,py,pz = positions.T
        row = 1-py/self.actor.height
        sample_x = self.back.center-px*self.back.height/self.actor.height
        sample_y = row*self.back.height+self.back.top
        v = (sample_y-self.y0)*self.size/self.extent-.5
        hx = (px-np.interp(py,self.rows,self.cx))/np.interp(py,self.rows,self.rx)
        hz = (pz-np.interp(py,self.rows,self.cz))/np.interp(py,self.rows,self.rz)
        ref_rows = np.arange(self.size)
        source_mid = np.interp(v,ref_rows,self.mid)
        source_radius = np.interp(v,ref_rows,self.radius)
        u = source_mid-hx*source_radius
        detail = np.stack([ndimage.map_coordinates(c,[v,u],order=1,mode='nearest')
                           for c in self.photo.transpose(2,0,1)],axis=1)
        # The upper collar belongs to the same silhouette. At shoulder height
        # the full costume sheet takes over from the cropped photograph.
        flat_u = (sample_x-self.x0)*self.size/self.extent-.5
        adjustment = 1-between(v/self.size,.92,1.12)
        costume = self.back.pixels(sample_x+adjustment*(u-flat_u)*self.extent/self.size,row)
        edge = 1-between(v/self.size,.89,.99)
        color = costume+(detail-costume)*edge[:,None]
        turn = np.abs(np.arctan2(hx,hz))
        # The side view owns the pinnae. Keep the lateral hair and ear
        # silhouette under its projection so a second reference ear cannot
        # be painted behind the attached geometric one.
        ear_heights = between(row,self.actor.chin*.42,self.actor.chin*.56)*(1-between(row,self.actor.chin*.92,self.actor.chin*1.12))
        side = between(np.abs(hx),.65,.93)
        weight = between(turn,1.68,2.45)*(1-side*ear_heights)
        margin = ndimage.map_coordinates(self.clearance,[v,u],order=1,mode='nearest')
        weight *= 1-edge*(1-between(margin,5,25))
        weight *= 1-between(row,self.actor.chin+.076,self.actor.chin+.145)
        return color,weight


def paint_island(image, uv, points, triangles, portrait, pad=0):
    if not len(triangles):
        return
    height,width = image.shape[:2]
    chart = uv*[width,height]-.5
    lo = np.maximum(np.floor(chart[triangles].min(axis=(0,1))).astype(int)-pad,0)
    hi = np.minimum(np.ceil(chart[triangles].max(axis=(0,1))).astype(int)+1+pad,[width,height])
    world = raster(chart-lo,points,triangles,tuple((hi-lo)[::-1]))
    valid = np.isfinite(world[:,:,0])
    if pad and valid.any():
        dist,nearest = ndimage.distance_transform_edt(~valid,return_indices=True)
        gutter = (~valid)&(dist<=pad)
        world[gutter] = world[nearest[0][gutter],nearest[1][gutter]]
        valid |= gutter
    dy,dx = np.nonzero(valid)
    xx,yy = dx+lo[0],dy+lo[1]
    colors,weights = portrait.pigment(world[dy,dx])
    old = image[yy,xx,:3].astype('f4')
    image[yy,xx,:3] = np.rint(old+(colors-old)*weights[:,None]).clip(0,255).astype('u1')


def fit_rear_pigment(name, path):
    path = Path(path)
    binary,doc,start = read_glb(path)
    meta = doc['asset'].setdefault('extras',{})
    if meta.get('rearPortraitFit') == 1:
        return

    def read(index):
        return accessor_array(binary,doc,start,index)[0]

    def primitive(node_name):
        node = next(i for i,n in enumerate(doc['nodes']) if n.get('name')==node_name and 'mesh' in n)
        return doc['meshes'][doc['nodes'][node]['mesh']]['primitives'][0],node

    prim,_ = primitive(name.title())
    attr = prim['attributes']
    p,faces = read(attr['POSITION']),read(prim['indices']).reshape(-1,3)
    portrait = RearPortrait(name,p,faces)
    def color_slot(mesh):
        return doc['materials'][mesh['material']]['pbrMetallicRoughness']['baseColorTexture']

    slot = color_slot(prim)
    body_id = texture_view(doc,slot)
    source = read_image(binary,doc,start,body_id)
    body = np.array(source)
    uv = read(attr['TEXCOORD_'+str(slot.get('texCoord',0))])
    rows = 1-p[:,1]/portrait.actor.height
    usable = (rows[faces].min(1)<portrait.actor.chin+.15)
    # Paint either side of the back seam and each sleeve island separately,
    # with padding for bilinear sampling along the UV boundaries.
    for lo,hi in [(0,1120),(1120,1312),(1312,1504)]:
        selected = faces[usable&(uv[faces,0].min(1)>=lo/2048)&(uv[faces,0].max(1)<hi/2048)]
        paint_island(body,uv,p,selected,portrait,pad=3)
    raw = io.BytesIO()
    Image.fromarray(body).save(raw,'JPEG',qtables=source.quantization,subsampling=0,optimize=True)
    changes = {body_id:raw.getvalue()}

    # Lay the same flow of hair across the raised lock geometry and its
    # skinned scalp. The authored taper, alpha fibres and spring motion are
    # independent of pigment. Matching just the scalp leaves the old painted
    # highlights sliding over the finer rear viewpoint.
    world = node_matrices(doc,binary,start)
    locks,node = primitive('Layered locks')
    transform = world(node)
    p = read(locks['attributes']['POSITION'])@transform[:3,:3].T+transform[:3,3]
    tris = read(locks['indices']).reshape(-1,3)
    _,weights = portrait.pigment(p)
    lock_id = texture_view(doc,color_slot(locks))
    lock_image = np.array(read_image(binary,doc,start,lock_id))
    paint_island(lock_image,read(locks['attributes']['TEXCOORD_0']),p,tris[weights[tris].max(1)>0],portrait)
    raw = io.BytesIO()
    Image.fromarray(lock_image).save(raw,'PNG',optimize=True)
    changes[lock_id] = raw.getvalue()

    wisps,node = primitive('Combed hair')
    transform = world(node)
    p = read(wisps['attributes']['POSITION'])@transform[:3,:3].T+transform[:3,3]
    pigment,weight = portrait.pigment(p)
    srgb = pigment/255
    linear = np.where(srgb>.04045,((srgb+.055)/1.055)**2.4,srgb/12.92)
    color,offset = accessor_array(binary,doc,start,wisps['attributes']['COLOR_0'])
    color[:,:3] = np.rint(color[:,:3]+(255*linear-color[:,:3])*weight[:,None]).clip(0,255).astype('u1')
    binary[offset:offset+color.nbytes] = color.tobytes()
    meta['rearPortraitFit'] = 1
    write_views(path,binary,doc,start,changes)
