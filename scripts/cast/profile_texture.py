"""Project the matching lateral portraits onto the final rigged head and outer ears.

Run after geometry fitting. The body UVs, animation channels and mesh attributes
stay in the original bind space. Landmark pairs are in costume-sheet pixels and
in normalized coordinates within each profile tile (top row Toto and Joel).
"""
import argparse
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import RBFInterpolator, LinearNDInterpolator

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from cast.profile_sculpt import accessor_array, node_matrices, read_glb
from cast.surfaces import CAST, between, load_views

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parents[1] / 'client/public/models'
SIZE = (3072, 2304)
R = Image.Resampling


def encoded(image, quality):
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=quality, subsampling=0, optimize=True)
    return out.getvalue()


class Lateral:
    def __init__(self, cast, pairs):
        grid = Image.open(HERE/'references/profile-detail.webp').convert('RGB')
        ix = list(CAST).index(cast)
        w, h = grid.width//2, grid.height//2
        x0, y0 = (ix % 2)*w, (ix//2)*h
        raw = np.asarray(grid.crop((x0,y0,x0+w,y0+h)), dtype=np.float32)
        r,g,b = raw.transpose(2,0,1)
        # Extend the nearest interior texel through removed chroma pixels.
        mask = ~((np.minimum(r,b)-g>29) & (b>r*.66))
        # Partially covered strand texels pick up pink from the chroma
        # background. Restrict de-spill to the hair/foreground boundary so
        # warm cheeks, lip colour and the darker interior locks stay intact.
        fringe = (ndimage.distance_transform_edt(mask)<15) & (b>g+2) & (r>g+4)
        spill = np.where(fringe, np.maximum(0,b-g), 0)
        raw[:,:,0] -= np.minimum(spill*.80, np.maximum(r-g*.99,0))
        raw[:,:,2] -= np.minimum(spill*1.12, np.maximum(b-g*.94,0))
        mask = ndimage.binary_erosion(mask, iterations=2)
        nearest = ndimage.distance_transform_edt(~mask,return_distances=False,return_indices=True)
        self.rgb = raw[tuple(nearest)]
        points = np.asarray(pairs)
        self.origin = points[:,:2].mean(axis=0)
        self.scale = np.ptp(points[:,:2],axis=0).max()
        self.warp = RBFInterpolator((points[:,:2]-self.origin)/self.scale,
                                   points[:,2:]*[w,h], smoothing=.00012)
        self.front,self.view,_ = load_views(cast)
        portrait = Image.open(HERE/'references/face-detail.webp').convert('RGB')
        w = portrait.width//2
        x0,y0=(ix%2)*w,(ix//2)*w
        face=np.array(portrait.crop((x0,y0,x0+w,y0+w)),dtype=np.float32)
        r,g,b=face.transpose(2,0,1)
        keep=ndimage.binary_erosion(np.minimum(r,b)-g<42,iterations=3)
        nearest=ndimage.distance_transform_edt(~keep,return_distances=False,return_indices=True)
        self.face=face[tuple(nearest)]
        self.front_offset,self.front_extent={'toto':(194,201),'joel':(185,215),'mother':(187,188),'father':(178,188)}[cast]
        self.depth_origin = np.mean([np.mean(row[0]) for row in self.view.rows[int(.82*1024):int(.85*1024)]])
        self.a = CAST[cast]
        # Evaluate the smooth calibrated warp once in costume-sheet space.
        x = np.arange(580,920,.5)
        y = np.arange(0,280,.5)
        xx,yy = np.meshgrid(x,y)
        coords = self.warp((np.stack([xx.ravel(),yy.ravel()],axis=1)-self.origin)/self.scale)
        self.map = coords.reshape(len(y),len(x),2)
        self.x_origin=x[0]

    def pixels(self,px,py):
        grid = [py*2,(px-self.x_origin)*2]
        sx,sy = [ndimage.map_coordinates(channel,grid,order=1,mode='nearest') for channel in self.map.transpose(2,0,1)]
        return np.stack([ndimage.map_coordinates(channel,[sy,sx],order=1,mode='nearest')
                         for channel in self.rgb.transpose(2,0,1)],axis=-1)

    def project(self,positions):
        return (self.depth_origin-positions[...,2]*self.view.height/self.a.height,
                self.view.top+(1-positions[...,1]/self.a.height)*self.view.height)

    def frontal(self,x,py):
        v=(py-self.view.top)/self.view.height
        scale=len(self.face)/self.front_extent
        coords=[(self.front.top+v*self.front.height)*scale,
                (self.front.center+x/self.a.height*self.front.height-self.front_offset)*scale]
        return np.stack([ndimage.map_coordinates(c,coords,order=1,mode='nearest')
                         for c in self.face.transpose(2,0,1)],axis=-1)


def image_view(doc, binary, index):
    view=doc['bufferViews'][index]
    return binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]


def replace_cast(cast, path, pairs):
    buf,doc,start=read_glb(path)
    if doc['asset'].get('extras',{}).get('profileTextureEdition')==1:
        return
    sampler=Lateral(cast,pairs)
    binary=buf[start:]
    replacements={}
    def array(index):
        return accessor_array(buf,doc,start,index)[0]
    def add_view(data):
        index=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteLength':len(data)})
        replacements[index]=data
        return index

    body=next(m for m in doc['meshes'] if m['name'].lower()==cast)['primitives'][0]
    pbr=doc['materials'][body['material']]['pbrMetallicRoughness']
    texture=doc['textures'][pbr['baseColorTexture']['index']]
    view=doc['images'][texture['source']]['bufferView']
    atlas=Image.open(io.BytesIO(image_view(doc,binary,view))).convert('RGB')
    atlas=atlas.resize(SIZE,R.LANCZOS)
    # Interpolate the actual model's UV -> bind position correspondence after
    # sculpting, including asymmetries. The cylindrical chart never wraps in
    # either lateral region. Leave the centre, back seam and clothes untouched.
    uv=array(body['attributes']['TEXCOORD_0'])
    pos=array(body['attributes']['POSITION'])
    head=(uv[:,0]<1120/2048)&(uv[:,1]<.53)
    coordinates,unique=np.unique(uv[head],axis=0,return_index=True)
    screen=np.column_stack((*sampler.project(pos[head][unique]),pos[head][unique,0]))
    to_sheet=LinearNDInterpolator(coordinates,screen)
    gain=SIZE[0]/2048
    eye_x,eye_y=pairs[5][:2]
    x0,x1=int(35*gain),int(1085*gain)
    for y0 in range(0,int(.5*SIZE[1]),48):
        y1=min(y0+48,int(.5*SIZE[1]))
        xx,yy=np.meshgrid((np.arange(x0,x1)+.5)/SIZE[0],(np.arange(y0,y1)+.5)/SIZE[1])
        screen=to_sheet(xx,yy)
        valid=np.isfinite(screen[...,0])
        px,py,world_x=np.nan_to_num(screen).transpose(2,0,1)
        old=np.array(atlas.crop((x0,y0,x1,y1)),dtype=np.float32)
        new=sampler.pixels(px,py)
        theta=((xx*2048-3.5)/1113-.5)*2*np.pi
        cosine=np.cos(theta)
        # The photo contributes from the visible cheek through the temple
        # and nape. Keep a clean transition before the frontal eye/mouth.
        alpha=between(cosine,-.97,-.49)*(1-between(cosine,.53,.92))
        chin_y=sampler.view.top+sampler.a.chin*sampler.view.height
        alpha*=1-between(py,chin_y+1,chin_y+19)
        alpha*=valid
        # The legacy cylindrical bake carries a pinched vertical strip of
        # hair pigment beside the outer orbit. Start this overlap from the
        # actual frontal portrait, then use lateral skin across the temple.
        frontal=sampler.frontal(world_x,py)
        face_band=between(py,eye_y-23,eye_y-11)*(1-between(py,chin_y-5,chin_y+3))
        sides=between(abs(np.sin(theta)),.32,.63)*between(cosine,.17,.56)
        clean=face_band*sides*valid
        old=old+(frontal-old)*clean[...,None]
        temple=face_band*between(px,eye_x+1,eye_x+13)*between(cosine,.08,.55)
        alpha=alpha+(1-alpha)*temple*(1-between(cosine,.82,.94))*valid
        ocular=(1-between(abs(py-eye_y),5,12))*(1-between(px,eye_x+1,eye_x+12))
        alpha*=1-ocular*between(cosine,.1,.55)
        color=old+(new-old)*alpha[...,None]
        # At a three-quarter angle the same photographed eyebrow can be
        # visible along two different projection rays. Keep the real
        # frontal brow, and sample adjacent cheek pigment on the temple
        # wall where the eye cannot anatomically be visible.
        temple=between(cosine,.13,.35)*(1-between(cosine,.72,.86))
        temple*=between(py,eye_y-35,eye_y-18)*(1-between(py,eye_y+10,eye_y+30))
        temple*=1-between(px,eye_x+10,eye_x+23)
        dermis=sampler.pixels(eye_x+9+(px-eye_x)*.29,eye_y+18+(py-eye_y)*.14)
        weight=temple*valid
        color=color+(dermis-color)*weight[...,None]
        # At the front of the temporal bone the reference fringe overlaps
        # the face. Keep its measured hairline instead of carrying cheek
        # pigment up over the sideburn and widening the apparent forehead.
        face_u=(sampler.front.center+world_x/sampler.a.height*sampler.front.height-
                sampler.front_offset)/sampler.front_extent
        face_v=(sampler.front.top+(py-sampler.view.top)/sampler.view.height*
                sampler.front.height)/sampler.front_extent
        at_side=between(abs(face_u-.50),.155,.22)
        forehead=1-between(face_v,.34,.42)
        hair_zone=(at_side+(1-at_side)*forehead)*(1-between(face_v,.53,.63))
        shade=1-between(frontal[...,0]*.36+frontal[...,1]*.56+frontal[...,2]*.08,94,145)
        # The temporal hairline slopes backwards from the brow towards the
        # ear. Limit the frontal projection by the matching profile here:
        # otherwise a second, forward sideburn is stamped beside the eyelid.
        brow_to_ear=np.interp(py-eye_y,[-32,-16,0,16],[-14,3,22,34])
        oblique=1-between(cosine,.59,.92)
        in_front=1-between(px-eye_x,brow_to_ear-9,brow_to_ear+8)
        fringe=hair_zone*shade*between(cosine,-.09,.47)*valid*(1-oblique*in_front)
        color+=(frontal-color)*fringe[...,None]
        atlas.paste(Image.fromarray(np.uint8(np.clip(color,0,255))), (x0,y0))
    replacements[view]=encoded(atlas,94)

    # Use the same optical projection on the raised pinnae. The former vertex
    # pigment sampled a 25px-wide ear and often disagreed with the head below.
    nodes=doc['nodes']
    ear,nd=next((i,n) for i,n in enumerate(nodes) if n.get('name')=='Ear cartilage')
    primitive=doc['meshes'][nd['mesh']]['primitives'][0]
    attrs=primitive['attributes']
    world=node_matrices(doc,buf,start)(ear)
    p=array(attrs['POSITION'])@world[:3,:3].T+world[:3,3]
    sx,sy=sampler.project(p)
    lo=np.array([sx.min(),sy.min()])-1
    hi=np.array([sx.max(),sy.max()])+1
    uv=(np.column_stack([sx,sy])-lo)/(hi-lo)
    tile=192
    tx,ty=np.meshgrid(lo[0]+(np.arange(tile)+.5)/tile*(hi[0]-lo[0]),lo[1]+(np.arange(tile)+.5)/tile*(hi[1]-lo[1]))
    image_data=encoded(Image.fromarray(np.uint8(np.clip(sampler.pixels(tx,ty),0,255))),96)
    doc['images'].append({'name':'Profile ear colour','mimeType':'image/jpeg','bufferView':add_view(image_data)})
    doc['textures'].append({'source':len(doc['images'])-1,'sampler':texture.get('sampler',0)})
    mat=doc['materials'][primitive['material']]['pbrMetallicRoughness']
    mat['baseColorTexture']={'index':len(doc['textures'])-1}
    doc['accessors'].append({'bufferView':add_view(uv.astype('<f4').tobytes()),'componentType':5126,'count':len(uv),'type':'VEC2'})
    attrs['TEXCOORD_0']=len(doc['accessors'])-1
    attrs.pop('COLOR_0',None)
    result=bytearray()
    for i,v in enumerate(doc['bufferViews']):
        chunk=replacements[i] if i in replacements else image_view(doc,binary,i)
        v['byteOffset']=len(result)
        v['byteLength']=len(chunk)
        result.extend(chunk)
        result.extend(b'\0'*(-len(result)%4))
    doc['buffers'][0]['byteLength']=len(result)
    doc['asset'].setdefault('extras',{})['profileTextureEdition']=1
    desc=json.dumps(doc,separators=(',',':')).encode()
    desc+=b' '*(-len(desc)%4)
    payload=struct.pack('<4sII',b'glTF',2,28+len(desc)+len(result))
    payload+=struct.pack('<I4s',len(desc),b'JSON')+desc+struct.pack('<I4s',len(result),b'BIN\0')+result
    tmp=path.with_suffix('.profile.tmp')
    tmp.write_bytes(payload)
    tmp.replace(path)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--models',type=Path,default=OUTPUT)
    parser.add_argument('cast',nargs='*')
    args=parser.parse_args()
    landmarks=json.loads((HERE/'profile-registration.json').read_text())
    for name in args.cast or list(CAST):
        replace_cast(name,args.models/(name+'.glb'),landmarks[name])
        print(name,flush=True)
