"""Register cheek pigment on the finished surface using both original portraits."""
import io
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from .fine_relief import fine_relief
from .portrait_fit import Fit, raster, sample
from .profile_sculpt import accessor_array, read_glb
from .surfaces import between
from .texture_views import read_image, texture_view, write_views


def cheek_pigment(fit, positions, longitude, old):
    x, y = fit.image_xy(positions)
    depth, row = fit.lateral.project(positions)
    width = np.abs(x-fit.mid)/fit.half_width
    height = (y-fit.eye)/(fit.chin-fit.eye)
    brow = 1-between(np.abs(height+.15), .048, .18)

    # A frontal projection flattens the ear/sideburn into a dark, vertical
    # mark under the outer lid. Taper the frontal sampling footprint before
    # it reaches that occluding boundary, leaving the eyelids and brows intact.
    eye_band = 1-between(np.abs(height+.045), .10, .30)
    edge = .67+.10*eye_band+.07*brow
    span = edge+.14*np.tanh(np.maximum(width-edge,0)/.20)
    front_x = fit.mid+np.sign(x-fit.mid)*np.minimum(width,span)*fit.half_width
    front = np.stack([sample(c,front_x,y) for c in fit.lateral.face.transpose(2,0,1)],axis=-1)

    # Optical depth alone collapses adjacent temple texels onto nearly the
    # same pixel at the turning cheek plane. Distribute these rays along the
    # measured distance from the exterior canthus to the ear in profile.
    canthus = fit.pairs[5,0]
    ear = fit.lateral.depth_origin-fit.ear_depth*fit.lateral.view.height/fit.height
    fraction = np.interp(longitude, [.35,.50,.65,.82,1,1.20,1.42,1.62],
                          [.02,.11,.18,.24,.30,.38,.57,.90])
    corridor = between(longitude,.40,.66)*(1-between(longitude,1.15,1.46))
    side_x = depth+.9*corridor*(canthus+fraction*(ear-canthus)-depth)
    side = fit.lateral.pixels(side_x,row)
    mix = between(longitude,.48+.09*brow,1.05)*between(width,.54+.16*brow,.86+.09*brow)
    color = front+(side-front)*mix[:,None]

    weight = between(height,-.34,-.10)*(1-between(height,.66,.96))
    weight *= between(longitude,.40,.72)*(1-between(longitude,1.17,1.52))
    # Where a swept-back haircut enters the lateral source, keep the actual
    # fitted hairline. Replacing clear skin here with projected hair creates
    # another false lock in front of the ear.
    luminance = np.array([.299,.587,.114])
    base_light, new_light = old@luminance, color@luminance
    dark_fringe = (1-between(new_light/np.maximum(base_light,1),.64,.92))*between(base_light,80,140)
    weight *= 1-dark_fringe
    # Keep the boundary under overhanging bangs attached to the lifted
    # locks, particularly Joel's curl at the tip of his eyebrow.
    forelock = (1-between(height,-.16,-.015))*(1-between(longitude,1.02,1.24))
    weight *= 1-forelock*(1-between(base_light/np.maximum(new_light,1),.57,.89))
    return color, weight


def fit_face_pigment(name, path):
    path = Path(path)
    binary, doc, start = read_glb(path)
    metadata = doc['asset'].setdefault('extras',{})
    if metadata.get('cheekPigmentFit') == 1:
        return
    body = next(m for m in doc['meshes'] if m['name'].lower()==name)['primitives'][0]
    material = doc['materials'][body['material']]
    color_slot = material['pbrMetallicRoughness']['baseColorTexture']
    normal_slot = material['normalTexture']

    def read(index):
        return accessor_array(binary,doc,start,index)[0]

    color_id, normal_id = texture_view(doc,color_slot), texture_view(doc,normal_slot)
    albedo, normal = read_image(binary,doc,start,color_id), read_image(binary,doc,start,normal_id)
    pixels = np.array(albedo)
    weights = np.zeros(pixels.shape[:2],dtype='f4')
    fit = Fit(name)
    attributes = body['attributes']
    positions = read(attributes['POSITION'])
    source_uv = read(attributes['TEXCOORD_0'])
    uv = read(attributes['TEXCOORD_'+str(color_slot.get('texCoord',0))])
    faces = read(body['indices']).reshape(-1,3)
    polar = ((source_uv[:,0]*2048-3.5)/1113-.5)*2*np.pi
    values = np.column_stack([positions,polar])
    height = (fit.image_xy(positions)[1]-fit.eye)/(fit.chin-fit.eye)
    frontal = (np.abs(polar)<1.72)&(height>-.52)&(height<1.06)
    faces = faces[np.any(frontal[faces],axis=1)]
    chart = uv*np.array(albedo.size)-.5
    lo = np.maximum(np.floor(chart[faces].min(axis=(0,1))).astype(int),0)
    hi = np.minimum(np.ceil(chart[faces].max(axis=(0,1))).astype(int)+1,albedo.size)
    projection = raster(chart-lo,values,faces,tuple((hi-lo)[::-1]))
    dy,dx = np.nonzero(np.isfinite(projection[:,:,0]))
    x,y = lo[0]+dx,lo[1]+dy
    points = projection[dy,dx]
    old = pixels[y,x].astype('f4')
    color,weight = cheek_pigment(fit,points[:,:3],np.abs(points[:,3]),old)
    pixels[y,x] = np.rint(old+(color-old)*weight[:,None]).clip(0,255).astype('u1')
    weights[y,x] = weight

    # The head and normal charts coincide over this cheek band. Match their
    # different texel densities and retire the embossed outline of the old
    # sideburn. Use only local skin-scale relief from the registered pigment.
    # Broad shadows in either source portrait belong to the lighting, not pores.
    mask = np.asarray(Image.fromarray(weights).resize(normal.size,Image.Resampling.BOX))
    corrected = Image.fromarray(pixels)
    light = np.asarray(corrected.convert('L').resize(normal.size,Image.Resampling.LANCZOS),dtype='f4')/255
    detail = ndimage.gaussian_filter(light,.52)-ndimage.gaussian_filter(light,2.6)
    dv,du = np.gradient(detail)
    vectors = np.stack([-1.20*du,1.20*dv,np.ones_like(du)],axis=-1)
    vectors /= np.linalg.norm(vectors,axis=-1,keepdims=True)
    base = np.asarray(normal,dtype='f4')
    relief = base+(127.5*(vectors+1)-base)*mask[:,:,None]
    relief = fine_relief(fit,positions,faces,source_uv,relief)
    replacements = {}
    for i,source,changed in [(color_id,albedo,corrected),(normal_id,normal,Image.fromarray(np.uint8(np.rint(relief).clip(0,255))))]:
        out = io.BytesIO()
        changed.save(out,'JPEG',qtables=source.quantization,subsampling=0,optimize=True)
        replacements[i] = out.getvalue()

    metadata['cheekPigmentFit'] = 1
    write_views(path,binary,doc,start,replacements)
