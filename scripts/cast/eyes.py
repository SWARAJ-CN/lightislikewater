"""Fitted corneal surfaces with separately sampled photographic iris and sclera maps."""
import numpy as np
from scipy import ndimage
from .eyelids import EYES
from .geometry import jpeg

def build_eyes(body):
    a,b,ey,rx=EYES[body.name]
    pos=[];uv=[];normal=[];tri=[]
    textures=[]
    for side,mx in enumerate([a,b]):
        # The full tile contains a margin for tracked eye movements.
        u,v=np.meshgrid(np.linspace(-1.28,1.28,128),np.linspace(-1.35,1.35,64))
        start,extent=body.portrait_crop
        gain=len(body.portrait)/extent
        coords=[(ey+4.9*v)*gain,(mx+rx*u-start)*gain]
        textures.append(np.stack([ndimage.map_coordinates(body.portrait[:,:,i],coords,order=1) for i in range(3)],axis=2))
        offset=len(pos)
        for i,t in enumerate(np.linspace(-1,1,25)):
            arch=max(.004,1-t*t)**.74
            for j,w in enumerate(np.linspace(-1,1,11)):
                xx=mx+rx*t*.92; yy=ey+4.15*w*arch
                x=(xx-body.front.center)/body.front.height
                frac=(yy-body.front.top)/body.front.height
                cx,rad,cz,rz=body.section(0,frac)
                k=np.clip((x-cx)/rad,-1,1)
                dome=(1-t*t)*(1-w*w)
                z=cz+body.radius_z(0,frac,k,np.sqrt(1-k*k),rz)+.00065+.00125*dome
                pos.append([x*body.a.height,(1-frac)*body.a.height,z*body.a.height])
                n=np.array([.30*t,-.28*w*arch,1]);normal.append(n/np.linalg.norm(n))
                uv.append([(side+(.5+.5*.92*t/1.28))*.5,.5+.5*(yy-ey)/(4.9*1.35)])
                if i and j:
                    k=offset+i*11+j;tri.extend([k-12,k,k-1,k-12,k-11,k])
    return np.array(pos),normal,uv,tri,jpeg(np.concatenate(textures,axis=1),97)
