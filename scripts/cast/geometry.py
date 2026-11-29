"""Fuse anatomical sections into an indexed mesh; bake one UV material per actor."""
import json
import subprocess
from io import BytesIO
import numpy as np
from scipy import ndimage
from PIL import Image
from .surfaces import PARTS, between

CORNERS=np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]])
EDGES=np.array([[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]])
# Disjoint UV charts, with padding to protect anisotropic/mipmap sampling.
CHARTS=[(0,1120),(1120,192),(1312,192),(1504,272),(1776,272)]
WIDTH,HEIGHT=2048,1536
PAD=3


def tables(root):
    cmd="import {triTable} from 'three/addons/objects/MarchingCubes.js'; console.log(JSON.stringify(Array.from(triTable)));"
    return np.array(json.loads(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=root))).reshape(256,16)


def surface_mesh(body,table):
    xs=np.arange(-.31,.311,.0045)
    ys=np.unique(np.r_[np.arange(-.008,1.008,.0065),np.arange(1-body.a.chin-.015,1.005,.0028)])
    zs=np.arange(-.170,.201,.0045)
    x,y,z=np.meshgrid(xs,ys,zs,indexing='ij',sparse=True)
    field=body.field(0,x,y,z)
    for p in range(1,len(PARTS)):
        limb=body.field(p,x,y,z)
        k=.014 if p<=2 else .011
        field=np.minimum(field,limb)-np.maximum(k-abs(field-limb),0)**2/(4*k)
    return triangulate_field(xs,ys,zs,field,table)


def triangulate_field(xs,ys,zs,field,table):
    """Share edge vertices when building a closed surface from signed grid samples."""
    nx,ny,nz=field.shape
    case=np.zeros((nx-1,ny-1,nz-1),np.uint8)
    for n,(a,b,c) in enumerate(CORNERS):
        case|=(field[a:a+nx-1,b:b+ny-1,c:c+nz-1]<0).astype('B')<<n
    cell=np.array(np.nonzero((case!=0)&(case!=255))).T
    cases=case[tuple(cell.T)]
    stride=np.array([ny*nz,nz,1])
    corners=CORNERS@stride
    low=corners[EDGES].min(axis=1)
    axes=np.argmax(np.abs(CORNERS[EDGES[:,0]]-CORNERS[EDGES[:,1]]),axis=1)
    tris=[]
    for c in np.unique(cases):
        edges=table[c][table[c]>=0]
        base=cell[cases==c]@stride
        tris.append(((base[:,None]+low[edges])*3+axes[edges]).reshape(-1,3))
    edge_ids,indices=np.unique(np.concatenate(tris),return_inverse=True)
    indices=indices.reshape(-1,3)
    base=edge_ids//3
    other=base+stride[edge_ids%3]
    grid=[xs,ys,zs]
    def coordinates(ids):
        return np.array([grid[d][v] for d,v in enumerate(np.unravel_index(ids,field.shape))]).T
    a,b=coordinates(base),coordinates(other)
    f=field.ravel()
    ratio=f[base]/(f[base]-f[other])
    vertices=a+(b-a)*ratio[:,None]
    a,b,c=vertices[indices].transpose(1,0,2)
    face_normals=np.cross(b-a,c-a)
    if np.sum(a*face_normals)<0:
        indices=indices[:,[0,2,1]]
        face_normals*=-1
    normals=np.zeros_like(vertices)
    for i in range(3):np.add.at(normals,indices[:,i],face_normals)
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
    return vertices,normals,indices


def chart_height(body,p,v,inverse=False):
    if p==0:
        # Reserve half the vertical texture space for face and hair.
        actual=[0,body.a.chin+.05,1]
        packed=[0,.50,1]
    else:
        actual=[body.starts[p],body.ends[p]]
        packed=[0,1]
    return np.interp(v,packed,actual) if inverse else np.interp(v,actual,packed)


def unwrap(body,verts,normals,triangles):
    centers=verts[triangles].mean(axis=1)
    fields=np.stack([body.field(p,*centers.T) for p in range(5)])
    group=np.argmin(fields,axis=0)
    faces=[];source_ids=[];uvs=[];count=0
    for p,(left,width) in enumerate(CHARTS):
        faces_in=triangles[group==p]
        xyz=verts[faces_in]
        v=np.clip(1-xyz[:,:,1],0,1)
        cx,rx,cz,rz=body.section(p,v)
        theta=np.arcsin(np.clip((xyz[:,:,0]-cx)/rx,-1,1))
        # Separate the two sides of the cylindrical seam at the back.
        back=xyz[:,:,2]<cz
        theta=np.where(back,np.where(theta>=0,np.pi-theta,-np.pi-theta),theta)
        u=theta/(2*np.pi)+.5
        seam=np.ptp(u,axis=1)>.5
        u=np.where(seam[:,None]&(u<.5),1,u)
        split=(seam[:,None]&(theta<0)).astype(int)
        ids,first,ind=np.unique((faces_in*2+split).ravel(),return_index=True,return_inverse=True)
        source=ids//2
        source_ids.extend(source)
        uu=(left+PAD+.5+u.ravel()[first]*(width-1-2*PAD))/WIDTH
        vv=(.5+chart_height(body,p,v.ravel()[first])*(HEIGHT-1))/HEIGHT
        uvs.append(np.stack((uu,vv),axis=1))
        faces.append(ind.reshape(-1,3)+count);count+=len(source)
    return np.array(source_ids),np.concatenate(uvs),np.concatenate(faces)


def jpeg(rgb,quality):
    out=BytesIO();Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(out,format='JPEG',quality=quality,subsampling=0,optimize=True)
    return out.getvalue()


def bake(body):
    albedo=np.empty((HEIGHT,WIDTH,3),dtype='B')
    rough=np.empty_like(albedo)
    for p,(left,width) in enumerate(CHARTS):
        u=np.clip((np.arange(width)-PAD)/(width-1-2*PAD),0,1)
        theta,v=np.meshgrid((u-.5)*2*np.pi,np.linspace(0,1,HEIGHT))
        v=chart_height(body,p,v,inverse=True)
        rgb=body.sample(p,theta,v)
        # Skin, hair, textiles and leather have different specular widths.
        r=np.full(v.shape,.87)
        if p==0:
            r=np.where(v<body.a.chin,.62,r)
            hair=(v<body.a.chin)&(rgb[:,:,0]<100)
            r[hair]=.53
            # Moisture at the eyes and lips catches the moving apartment light.
            from .eyelids import EYES
            xa,xb,eye_y,eye_rx=EYES[body.name]
            cx,rx,cz,rz=body.section(p,v)
            xp=body.front.center+(cx+rx*np.sin(theta))*body.front.height
            yp=body.front.top+v*body.front.height
            eye_x=np.minimum(abs(xp-xa),abs(xp-xb))
            iris=((eye_x/eye_rx)**2+((yp-eye_y)/3.6)**2)
            r=np.where((iris<1)&(np.cos(theta)>.4),.25,r)
            mouth=between(rgb[:,:,0]-rgb[:,:,1],45,80)*(1-between(abs(v-(body.a.chin-.030)),.004,.011))
            r-=.12*mouth*np.maximum(np.cos(theta),0)
        elif p<=2:r=np.where(v>body.a.wrist,.64,r)
        else:r=np.where(v>.912,.48,r)
        if p==0:
            # Preserve fine pigment and eyebrow detail when viewed in close-up.
            mid=ndimage.gaussian_filter(rgb,(1.15,1.15,0))
            portrait=(1-between(v,body.a.chin,body.a.chin+.018))*between(np.cos(theta),.15,.75)
            rgb+=.22*(rgb-mid)*portrait[:,:,None]
        albedo[:,left:left+width]=np.clip(rgb,0,255)
        rough[:,left:left+width]=np.stack([np.full(v.shape,255),r*255,np.zeros(v.shape)],axis=2)
    # Local high frequencies drive a restrained surface grain; large shadows
    # stay out of the normal map. Strength is bounded on skin and clothing.
    luminance=np.dot(albedo.astype(float)/255,[.299,.587,.114])
    grain=luminance-ndimage.gaussian_filter(luminance,2.0)
    dv,du=np.gradient(grain)
    normals=np.stack([-du*.9,dv*.9,np.ones_like(du)],axis=-1)
    normals/=np.linalg.norm(normals,axis=-1,keepdims=True)
    def smaller(data):
        return np.asarray(Image.fromarray(np.uint8(np.clip(data,0,255))).resize((1024,512),Image.Resampling.LANCZOS))
    return [jpeg(albedo,94),jpeg(smaller((normals*.5+.5)*255),88),jpeg(smaller(rough),88)]


def simplify(root,xyz,normals,uv,triangles,weights):
    # Include the two leading skin weights so the knees and wrists retain loops.
    attrs=np.concatenate([normals,uv,weights[:,:2]],axis=1)
    packet=(np.array([len(xyz),triangles.size],dtype='<u4').tobytes()+
            xyz.astype('<f4').tobytes()+attrs.astype('<f4').tobytes()+triangles.astype('<u4').tobytes())
    result=subprocess.check_output(['node',str(root/'scripts/cast/simplify.mjs')],input=packet,cwd=root)
    ids,faces=np.unique(np.frombuffer(result,dtype='<u4'),return_inverse=True)
    return ids,faces.reshape(-1,3)
