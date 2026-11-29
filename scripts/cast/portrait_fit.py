"""Fit the game's registered portrait landmarks to the skinned facial surface."""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import CubicSpline, PchipInterpolator, RBFInterpolator
from scipy.spatial import cKDTree

from .eyelids import EYES
from .head_volume import deform_surfaces
from .profile_sculpt import accessor_array, node_matrices, read_glb
from .profile_texture import Lateral
from .groom import ACROSS, STEPS
from .surfaces import CAST, between

HERE = Path(__file__).resolve().parent
# Ear outlines traced on the matching lateral tiles in a 450 x 450 frame.
# Clockwise on the head, starting at the tragus and crossing the upper helix.
EAR = {
    'toto': ([(266,241),(271,217),(286,201),(305,203),(316,221),(307,253),(285,274),(261,282),(255,274),(258,258)], (285,237), 777),
    'joel': ([(242,244),(247,226),(260,209),(276,208),(285,220),(279,253),(262,273),(239,289),(227,284),(232,264)], (255,245), 783),
    'mother': ([(257,236),(263,216),(277,199),(291,199),(303,215),(293,239),(277,258),(254,274),(248,265),(251,249)], (274,233), 770),
    'father': ([(251,218),(256,190),(269,172),(287,173),(298,191),(290,223),(274,244),(247,264),(239,257),(239,237)], (264,220), 759)
}
# From the outer to inner corner in the left tile, and inner to outer in the right tile.
LIDS = [
    ([33,246,161,160,159,158,157,173,133], [33,7,163,144,145,153,154,155,133]),
    ([362,398,384,385,386,387,388,466,263], [362,382,381,380,374,373,390,249,263])
]


def raster(xy, values, faces, shape, depth=False):
    """Paint the actual triangles into a UV or depth map, including the split UV seams."""
    output = np.full((*shape, values.shape[1]), np.nan, dtype='f4')
    for ids in faces:
        a,b,c = xy[ids]
        lo = np.maximum(np.ceil(np.minimum(np.minimum(a,b),c)),0).astype(int)
        hi = np.minimum(np.floor(np.maximum(np.maximum(a,b),c)),[shape[1]-1,shape[0]-1]).astype(int)
        if np.any(lo>hi): continue
        ba,ca = b-a,c-a
        det = ba[0]*ca[1]-ba[1]*ca[0]
        if abs(det)<1e-6: continue
        y,x = np.ogrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        u = ((x-a[0])*ca[1]-(y-a[1])*ca[0])/det
        v = (ba[0]*(y-a[1])-ba[1]*(x-a[0]))/det
        inside = (u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)
        va,vb,vc = values[ids]
        data = va + u[...,None]*(vb-va) + v[...,None]*(vc-va)
        region = output[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        if depth:
            inside &= ~np.isfinite(region[...,0]) | (region[...,0]<data[...,0])
        region[inside] = data[inside]
    return output


def filled(image):
    missing = ~np.isfinite(image)
    nearest = ndimage.distance_transform_edt(missing, return_distances=False, return_indices=True)
    return image[tuple(nearest)]


def sample(image, x, y):
    return ndimage.map_coordinates(image, [y,x], order=1, mode='nearest')


class Fit:
    def __init__(self, name):
        self.name = name
        self.pairs = np.asarray(json.loads((HERE/'profile-registration.json').read_text())[name])
        self.lateral = Lateral(name,self.pairs)
        self.front = self.lateral.front
        self.height = CAST[name].height
        self.offset = self.lateral.front_offset
        self.extent = self.lateral.front_extent
        with np.load(HERE/'references/facial-fit.npz') as source:
            self.lm = source[name].astype(float)*627/16384
        self.scale = self.height*self.extent/(self.front.height*627)
        self.eye = self.lm[[33,263],1].mean()
        self.chin = self.lm[152,1]
        self.top = self.lm[10,1]
        self.mid = self.lm[168,0]
        self.half_width = (self.lm[454,0]-self.lm[234,0])/2
        _,_,ear = EAR[name]
        self.ear_depth = (self.lateral.depth_origin-ear)*self.height/self.lateral.view.height

    def image_xy(self,p):
        return ((self.front.center+p[:,0]*self.front.height/self.height-self.offset)*627/self.extent,
                (self.front.top+(1-p[:,1]/self.height)*self.front.height)*627/self.extent)

    def coords(self,x,y,z):
        return np.column_stack([(x*self.extent/627+self.offset-self.front.center)*self.height/self.front.height,
                                self.height-(y*self.extent/627-self.front.top)*self.height/self.front.height,z])

    def warp(self,points):
        delta = np.zeros_like(points)
        x,y = self.image_xy(points)
        region = (y>self.top-65)&(y<self.chin+40)
        if not region.any(): return delta
        x,y,p = x[region],y[region],points[region]
        u=(x-self.mid)/self.half_width
        v=(y-self.eye)/(self.chin-self.eye)
        z=(p[:,2]-self.ear_depth)/(self.half_width*self.scale)
        # Smooth, low-spatial-frequency planes across the whole head. Local
        # depth from a frontal capture becomes ambiguous at the silhouette.
        # Register the temple behind the cheek rather than pasting a bounded
        # displacement image onto the front of the face.
        side=np.exp(-((abs(u)-1.03)/.41)**2)
        temple=np.exp(-((v-.01)/.48)**2-((z-.48)/.73)**2)
        ear_seat=np.exp(-((v-.14)/.42)**2-((z+.005)/.34)**2)
        jaw=np.exp(-((v-.73)/.35)**2-((z-.43)/.63)**2)
        rounded=np.exp(-((v-.34)/.32)**2-((z-.82)/.37)**2)
        band=between(y,self.top-65,self.top-12)*(1-between(y,self.chin+2,self.chin+40))
        delta[region,0]=np.sign(u)*side*band*self.scale*(-13*temple-8*ear_seat-5*jaw+4*rounded)
        malar=np.exp(-((abs(u)-.57)/.26)**2-((v-.26)/.24)**2)
        delta[region,2]=self.scale*3.0*malar*between(z,.41,.91)
        return delta

    def final_depth(self,points,indices):
        x,y = self.image_xy(points)
        lo = self.eye-75
        hi = self.chin+15
        selected=indices[(y[indices].min(axis=1)<hi)&(y[indices].max(axis=1)>lo)]
        return ndimage.gaussian_filter(filled(raster(np.column_stack([x,y]),points[:,2:3],selected,(627,627),True)[:,:,0]), .65)

    def paint(self, rgb, uv, xyz, indices):
        """Frontally project the portrait onto the finished cheeks and jaw."""
        w = rgb.width
        # Only the upper part of the torso chart contains the head.
        for x0 in range(0,int(.55*w),256):
            x1=min(x0+256,int(.55*w))
            self.paint_strip(rgb,uv,xyz,indices,x0,x1)

    def paint_strip(self,rgb,uv,xyz,indices,x0,x1):
        w,h=rgb.size
        y0,y1 = 0,int(.49*h)
        chart = uv*np.array([w,h]) - [.5+x0,.5+y0]
        selected = indices[(chart[indices,1].min(axis=1) < y1)&
                           (chart[indices,0].max(axis=1) >= 0)&(chart[indices,0].min(axis=1)<x1-x0)]
        p = raster(chart,xyz,selected,(y1-y0,x1-x0))
        valid=np.isfinite(p[:,:,0])
        p=np.nan_to_num(p)
        x,y=self.image_xy(p.reshape(-1,3))
        x=x.reshape(valid.shape)
        y=y.reshape(valid.shape)
        tx = (np.arange(x0,x1)+.5)/w
        theta = ((tx*2048-3.5)/1113-.5)*2*np.pi
        cosine=np.cos(theta)
        # Both side quadrants receive the actual profile after the fit.
        # Angle-only blending near the eye can print the eye twice along
        # separate projection rays; begin lateral pigment behind its corner.
        sx,sy=self.lateral.project(p)
        eye_x=self.pairs[5,0]
        face=between(y,self.top-8,self.eye-36)*(1-between(y,self.chin-8,self.chin+15))
        lateral=between(cosine,-.83,-.52)*(1-between(cosine,.41,.84))*between(sx,eye_x+4,eye_x+27)
        weight=valid*face*lateral
        base=np.array(rgb.crop((x0,y0,x1,y1)),dtype='f4')
        side=self.lateral.pixels(sx,sy)
        base+=(side-base)*weight[:,:,None]
        # The frontal image's facial features already match the live atlas.
        # Re-register only the near-front features and preserve the original
        # frontal hairline and the actor's side portrait at the temple.
        extent=np.abs(x-self.mid)/self.half_width
        weight=valid*face*between(cosine,.57,.85)*(1-between(extent,.68,.94))
        source=self.lateral.face
        color=np.stack([sample(c,x,y) for c in source.transpose(2,0,1)],axis=-1)
        base+=(color-base)*weight[:,:,None]
        rgb.paste(Image.fromarray(base.clip(0,255).astype('u1')),(x0,y0))

    def ear(self, xyz, indices, transform):
        outline, canal, _ = EAR[self.name]
        outline=np.asarray(outline,float)
        canal=np.asarray(canal)
        angle=np.linspace(0,1,len(outline)+1)
        curve=CubicSpline(angle,np.concatenate([outline,outline[:1]]),bc_type='periodic')
        radius=np.linspace(.01,1,22)[:,None]
        t=np.linspace(0,1,65)[None,:]
        photo=canal+radius[...,None]*(curve(t)-canal)
        # Invert the registered side portrait to position the actual helix,
        # tragus and lobule on the skin. Both ears retain separate surfaces.
        inverse=RBFInterpolator(self.pairs[:,2:],self.pairs[:,:2],smoothing=.000005)
        sheet=inverse(photo.reshape(-1,2)/450)
        sx,sy=sheet.T
        scale=self.height/self.lateral.view.height
        y=self.height-(sy-self.lateral.view.top)*scale
        z=(self.lateral.depth_origin-sx)*scale
        vx,vy=self.lateral.project(xyz)
        density=3
        bx,by=np.floor(sheet.min(axis=0)-6)
        width,height=np.ceil((sheet.max(axis=0)+6-[bx,by])*density).astype(int)
        local=np.column_stack([(vx-bx)*density,(vy-by)*density])
        rows=indices[(local[indices,0].min(axis=1)<width)&(local[indices,0].max(axis=1)>0)
                     &(local[indices,1].min(axis=1)<height)&(local[indices,1].max(axis=1)>0)]
        uv=(photo-photo.min(axis=(0,1)))/(photo.max(axis=(0,1))-photo.min(axis=(0,1)))
        u,v=np.meshgrid(np.linspace(0,1,192),np.linspace(0,1,192))
        rect=photo.min(axis=(0,1))+np.stack([u,v],axis=-1)*(photo.max(axis=(0,1))-photo.min(axis=(0,1)))
        h,w=self.lateral.rgb.shape[:2]
        color=np.stack([sample(c,rect[:,:,0]*w/450,rect[:,:,1]*h/450)
                        for c in self.lateral.rgb.transpose(2,0,1)],axis=-1)
        # Let the lobe and forward root disappear gradually under the skin.
        # A hard opaque ear boundary reads as a cut-out when oblique to camera.
        mask=Image.new('L',(192,192))
        border=np.column_stack([uv[-1,:,0]*191,uv[-1,:,1]*191])
        ImageDraw.Draw(mask).polygon([tuple(pt) for pt in border],fill=255)
        dist=ndimage.distance_transform_edt(np.pad(np.asarray(mask)>0,1))[1:-1,1:-1]
        softness=7+17*(1-between(u,.28,.65))
        alpha=between(dist,.5,softness)
        tex=Image.fromarray(color.clip(0,255).astype('u1'))
        tex.putalpha(Image.fromarray(np.rint(alpha*255).astype('u1')))
        image=io.BytesIO()
        tex.save(image,'PNG',optimize=True)
        verts=[]
        norms=[]
        for sign in [-1,1]:
            side=raster(local,xyz[:,0:1]*sign,rows,(height,width),True)[:,:,0]
            skin=sample(filled(side),(sx-bx)*density,(sy-by)*density)
            # The photographic helix carries pigment, not depth. Build a
            # shallow raised rim only along its true traced position; roll
            # the edge back under the head so there is no second visible arc.
            helix=np.exp(-((radius-.84)/.14)**2)*(1-.78*np.exp(-((t-.035)/.16)**2))
            concha=np.exp(-((radius-.30)/.29)**2)
            seat=(1-between(radius,.83,1))
            relief=(.0015+.0025*helix-.0008*concha)*seat-.00035*(1-seat)
            points=np.stack([(skin+relief.ravel())*sign,y,z],axis=-1).reshape(22,65,3)
            n=np.cross(np.gradient(points,axis=1),np.gradient(points,axis=0))
            n*=np.where(sign*n[:,:,0:1]<0,-1,1)
            n[:,[0,-1]]=(n[:,0:1]+n[:,-1:])*.5
            n=n.reshape(-1,3)@transform[:3,:3]
            verts.append((points.reshape(-1,3)-transform[:3,3])@np.linalg.inv(transform[:3,:3]).T)
            norms.append(n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12))
        return np.concatenate(verts),np.concatenate(norms),np.tile(uv.reshape(-1,2),(2,1)),image.getvalue()

    def lid_color(self):
        # The upper eyelashes move with the lid. At closure the sliding
        # panel overlaps their rest position and carries the actual lash
        # pigment near the new meeting line. Both ends fade into the canthi.
        halves=[]
        for upper,lower in LIDS:
            top,bottom=self.lm[upper,:2],self.lm[lower,:2]
            t,r=np.meshgrid(np.linspace(-.026,1.026,256),np.linspace(-.01,1.01,96))
            x=top[0,0]+t*(top[-1,0]-top[0,0])
            t=np.clip(t,0,1)
            x=np.clip(x,top[0,0],top[-1,0])
            up=PchipInterpolator(top[:,0],top[:,1])(x)
            low=PchipInterpolator(bottom[:,0],bottom[:,1])(x)
            span=low-up
            upper=up-2.9-.26*span
            lower=low+1.7+.065*span
            def pigment(y):
                return np.stack([sample(c,x,y) for c in self.lateral.face.transpose(2,0,1)],axis=-1)
            # Pull the original orbital skin down around the cornea while
            # leaving its inner/outer corners and native lower lid intact.
            top_color=pigment(upper-(1-np.clip(r/.78,0,1))*0.5-np.sin(np.pi*np.clip(r/.79,0,1))*(2+.13*span))
            lower_color=pigment(lower+(1-np.clip((r-.78)/.22,0,1))*(1+.12*span))
            boundary=.76+.06*np.sin(t*np.pi)
            grad=between(r-boundary,-.055,.075)
            color=top_color+(lower_color-top_color)*grad[:,:,None]
            # The orbital fold follows the edge of the open eye. Drawing its
            # pigment across the entire closed panel would bake on a dark
            # ring. Carry surrounding fine skin texture onto the mobile lid,
            # and retain the photographed boundary only at its narrow border.
            skin=pigment(low+8+3*np.sin(t*np.pi)+1.8*r)
            interior=between(r,-.02,.12)*(1-between(r,.89,1.015))
            interior*=between(t,-.008,.09)*(1-between(t,.91,1.008))
            color+=(skin-color)*(.83*interior)[:,:,None]
            arch=np.maximum(.08,np.sin(t*np.pi))
            lash=pigment(up-.6)
            weight=.59*np.exp(-((r-boundary)/.035)**2)*arch
            color+=(lash-color)*weight[:,:,None]
            color*=1-.08*np.exp(-((r-.34)/.16)**2)[:,:,None]*arch[:,:,None]
            halves.append(color)
        out=io.BytesIO()
        Image.fromarray(np.concatenate(halves,axis=1).clip(0,255).astype('u1')).save(out,'JPEG',quality=96,subsampling=0)
        return out.getvalue()

    def ocular(self, depth, columns, rows, eyelid):
        geometry=[]
        normals=[]
        uv=[]
        closed=[]
        ea,eb,ey,rx=EYES[self.name]
        for side, ((upper,lower),mx) in enumerate(zip(LIDS,(ea,eb))):
            top,bottom=self.lm[upper,:2],self.lm[lower,:2]
            t,r=np.meshgrid(np.linspace(0,1,columns),np.linspace(0,1,rows),indexing='ij')
            x=top[0,0]+t*(top[-1,0]-top[0,0])
            upper_y=PchipInterpolator(top[:,0],top[:,1])(x)
            lower_y=PchipInterpolator(bottom[:,0],bottom[:,1])(x)
            span=lower_y-upper_y
            # Leave the wet upper/lower margin to the original photographic
            # skin. Only the inset optical opening carries the mobile iris.
            upper_y=upper_y+.052*span
            lower_y=lower_y-.030*span
            span=lower_y-upper_y
            arch=np.sin(np.pi*t)
            def surface(y,offset):
                z=sample(depth,x,y)+offset
                return self.coords(x.ravel(),y.ravel(),z.ravel()).reshape(columns,rows,3)
            if eyelid:
                y=upper_y-.3+.11*r
                pos=surface(y,-.0013)
                # Cover the photographed open lash as well as the cornea
                # at rest. At the canthi the stitched edge remains compact.
                full_span=span/.918
                top=upper_y-.052*full_span-(2.9+.26*full_span)*arch
                low=lower_y+.030*full_span+(1.7+.065*full_span)*arch
                finish=surface(top+r*(low-top),.00078+.00028*arch+.0017*np.sin(r*np.pi)*arch)
                closed.append((finish-pos).reshape(-1,3))
                gx=(side+.025+.95*t)*.5
                gy=.01+.98*r
                # Use the upper orbital plane's normal. The almost closed seam
                # is too thin to derive reliable tangents at both tear ducts.
                dx=(sample(depth,x+2,y)-sample(depth,x-2,y))/(4*self.scale)
                dy=(sample(depth,x,y+2)-sample(depth,x,y-2))/(4*self.scale)
                n=np.stack([-dx,dy,np.ones_like(dx)],axis=-1)
            else:
                y=upper_y+r*span
                pos=surface(y,.00030+.00115*arch*np.sin(np.pi*r))
                n=np.cross(np.gradient(pos,axis=1),np.gradient(pos,axis=0))
                n=np.where(n[:,:,2:]<0,-n,n)
                # Degenerate corner columns share their adjacent normals.
                n[[0,-1]]=n[[1,-2]]
                gx=(side+.5+.5*(x*self.extent/627+self.offset-mx)/(1.28*rx))*.5
                gy=.5+.5*(y*self.extent/627-ey)/(4.9*1.35)
            geometry.append(pos.reshape(-1,3))
            normals.append((n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-12)).reshape(-1,3))
            uv.append(np.stack([gx,gy],axis=-1).reshape(-1,2))
        return np.concatenate(geometry),np.concatenate(normals),np.concatenate(uv),np.concatenate(closed) if eyelid else None


def fit_portrait(name,path):
    buf,doc,start=read_glb(path)
    extras=doc['asset'].setdefault('extras',{})
    if extras.get('portraitFit') == 1: return
    def primitive(node_name):
        node=next(n for n in doc['nodes'] if n.get('name')==node_name)
        return doc['meshes'][node['mesh']]['primitives'][0]
    def read(i):
        return accessor_array(buf,doc,start,i)[0]
    def write(i,data):
        _,off=accessor_array(buf,doc,start,i)
        data=np.asarray(data,dtype='<f4')
        buf[off:off+data.nbytes]=data.tobytes()
        acc=doc['accessors'][i]
        if 'min' in acc: acc.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
    body=primitive(name.title())
    attr=body['attributes']
    indices=read(body['indices']).reshape(-1,3)
    fit=Fit(name)
    # The helix stays outboard of the fitted temple. Eyes and lids are rebuilt
    # against the *triangulated* final socket below, including the blink endpoint.
    deform_surfaces(doc,buf,start,fit.warp,skip=('Ear cartilage','Eyes','Eyelids'))
    positions=read(attr['POSITION'])
    depth=fit.final_depth(positions,indices)
    for role,columns,rows,lid in [('Eyes',25,11,False),('Eyelids',19,4,True)]:
        prim=primitive(role)
        p,n,uv,target=fit.ocular(depth,columns,rows,lid)
        for key,value in [('POSITION',p),('NORMAL',n),('TEXCOORD_0',uv)]:
            write(prim['attributes'][key],value)
        if lid: write(prim['targets'][0]['POSITION'],target)

    ear=primitive('Ear cartilage')
    ear_node=next(i for i,n in enumerate(doc['nodes']) if n.get('name')=='Ear cartilage')
    earpos,normal,uv,ear_image=fit.ear(positions,indices,node_matrices(doc,buf,start)(ear_node))
    for key,value in [('POSITION',earpos),('NORMAL',normal),('TEXCOORD_0',uv)]:
        write(ear['attributes'][key],value)
    ear_index=doc['materials'][ear['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
    ear_tex=doc['images'][doc['textures'][ear_index]['source']]
    ear_tex['mimeType']='image/png'
    ear_view=ear_tex['bufferView']
    doc['materials'][ear['material']]['alphaMode']='BLEND'

    # The layered groom stores its own fitted scalp in the Settle target.
    # Sink the resting ridges towards that surface and carry fine edge fibres
    # with their parent locks. Leave weighted tips free for all motion clips.
    locks=primitive('Layered locks')
    pos_id=locks['attributes']['POSITION']
    hair=read(pos_id)
    settle=doc['accessors'][locks['targets'][3]['POSITION']]['sparse']
    def sparse_offset(part):
        return start+doc['bufferViews'][part['bufferView']]['byteOffset']+part.get('byteOffset',0)
    ids=settle['indices']
    dtype={5121:'u1',5123:'<u2',5125:'<u4'}[ids['componentType']]
    rows=np.frombuffer(buf,dtype,settle['count'],sparse_offset(ids)).copy()
    off=sparse_offset(settle['values'])
    motion=np.frombuffer(buf,'<f4',3*len(rows),off).reshape(-1,3).copy()
    sink=np.zeros_like(hair)
    sink[rows]=.52*motion
    cols=hair.reshape(-1,STEPS,ACROSS,3)
    # Slightly narrow each ridge along its own direction rather than changing
    # the scalp silhouette or moving the roots relative to the head bone.
    sink+=((cols[:,:,ACROSS//2:ACROSS//2+1]-cols)*.10).reshape(-1,3)
    write(pos_id,hair+sink)
    motion-=sink[rows]
    buf[off:off+motion.nbytes]=motion.tobytes()
    acc=doc['accessors'][locks['targets'][3]['POSITION']]
    acc.update(min=np.minimum(0,motion.min(axis=0)).tolist(),max=np.maximum(0,motion.max(axis=0)).tolist())
    wisps=primitive('Combed hair')['attributes']['POSITION']
    wispp=read(wisps)
    dist,near=cKDTree(hair).query(wispp,k=4)
    weights=1/np.maximum(dist,.0002)**2
    weights/=weights.sum(axis=1,keepdims=True)
    write(wisps,wispp+(weights[:,:,None]*sink[near]).sum(axis=1))

    mat=doc['materials'][body['material']]['pbrMetallicRoughness']
    index=doc['textures'][mat['baseColorTexture']['index']]['source']
    image_id=doc['images'][index]['bufferView']
    view=doc['bufferViews'][image_id]
    off=start+view['byteOffset']
    rgb=Image.open(io.BytesIO(buf[off:off+view['byteLength']])).convert('RGB')
    fit.paint(rgb,read(attr['TEXCOORD_0']),positions,indices)
    image=io.BytesIO()
    rgb.save(image,'JPEG',quality=94,subsampling=0,optimize=True)
    lid_index=doc['materials'][primitive('Eyelids')['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
    lid_view=doc['images'][doc['textures'][lid_index]['source']]['bufferView']
    replacements={image_id:image.getvalue(),ear_view:ear_image,lid_view:fit.lid_color()}
    extras['portraitFit']=1
    binary=bytearray()
    for i,v in enumerate(doc['bufferViews']):
        off=start+v['byteOffset']
        part=replacements.get(i,buf[off:off+v['byteLength']])
        v.update(byteOffset=len(binary),byteLength=len(part))
        binary.extend(part)
        binary.extend(b'\0'*(-len(binary)%4))
    doc['buffers'][0]['byteLength']=len(binary)
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(binary))+
                     struct.pack('<I4s',len(header),b'JSON')+header+
                     struct.pack('<I4s',len(binary),b'BIN\0')+binary)
