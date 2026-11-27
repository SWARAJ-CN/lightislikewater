"""Small skinned eyelid patches using the same fitted facial volume and atlas."""
import numpy as np
from scipy import ndimage
from .geometry import CHARTS, WIDTH, HEIGHT, PAD, chart_height

# front-reference eye centers, height and half-width of the lid rim
EYES={'toto':(275.0,314.2,95.5,9.0),'joel':(270.7,316.4,107.4,9.7),
      'mother':(263.7,299.8,85.5,8.5),'father':(257.8,292.3,80.6,8.4)}

def build_lids(body):
    a,b,eye_y,span=EYES[body.name]
    pos=[];closed=[];uv=[];faces=[];norm=[]
    def sample(xp,yp):
        v=(yp-body.front.top)/body.front.height
        x=(xp-body.front.center)/body.front.height
        cx,rx,cz,rz=body.section(0,v)
        u=np.clip((x-cx)/rx,-.999,.999)
        c=np.sqrt(1-u*u)
        z=cz+body.radius_z(0,v,u,c,rz)+.0028
        left,width=CHARTS[0]
        su=(left+PAD+.5+(.5+np.arcsin(u)/(2*np.pi))*(width-1-2*PAD))/WIDTH
        sv=(.5+chart_height(body,0,v)*(HEIGHT-1))/HEIGHT
        return [x,1-v,float(z)],[float(su),float(sv)]
    for eye_index,eye in enumerate((a,b)):
        offset=len(pos)
        for i,t in enumerate(np.linspace(-1,1,19)):
            arch=max(0,1-t*t)**.7
            xp=eye+span*t
            upper=eye_y-5.1*arch
            for j,r in enumerate(np.linspace(0,1,4)):
                pt,unused=sample(xp,upper-.60+r*.70)
                target,unused=sample(xp,upper-.60+r*(.7+10.4*arch))
                coords=[(eye_index*64+1.5+(t+1)*30.5)/128,(.5+63*r)/64]
                pos.append(pt);closed.append(target);uv.append(coords)
                norm.append([(eye-body.front.center)/body.front.height*2,.06,1])
                if i and j:
                    k=offset+i*4+j;faces.extend([k-5,k-1,k,k-5,k,k-4])
    n=np.array(norm);n/=np.linalg.norm(n,axis=1,keepdims=True)
    # Local x increases to the right and row order runs down the face.
    faces=np.array(faces).reshape(-1,3)[:,::-1]
    return np.array(pos),np.array(closed)-pos,n,np.array(uv),faces


def lid_texture(body):
    from .geometry import jpeg
    left,right,eye_y,span=EYES[body.name]
    t,r=np.meshgrid(np.linspace(-1,1,64),np.linspace(0,1,64))
    half=[]
    for eye in (left,right):
        xp=eye+span*t
        arch=np.maximum(0,1-t*t)**.7
        def pigment(yp):
            start,extent=body.portrait_crop
            gain=body.portrait.shape[0]/extent
            coords=[yp*gain,(xp-start)*gain]
            return np.stack([ndimage.map_coordinates(body.portrait[:,:,i],coords,order=1,mode='nearest') for i in range(3)],axis=-1)
        cheek=pigment(eye_y+8.5+2.5*arch)
        brow=pigment(eye_y-5.1*arch-.75)
        lower=pigment(eye_y+5.3*arch)
        # Continue the complexion at the boundary, then paint the very fine
        # lash meeting line within the lid, leaving a sliver of lower-lid skin.
        color=cheek.copy()
        for border,w in [(brow,np.exp(-(r/.16)**2)),(lower,np.exp(-((1-r)/.12)**2))]:
            color=color*(1-w[:,:,None])+border*w[:,:,None]
        eyelash=np.exp(-((r-(.61+.14*arch))/.045)**2)*arch
        crease=np.exp(-((r-.24)/.085)**2)*arch
        color*= (1-.55*eyelash-.075*crease+.03*np.sin(np.pi*r))[:,:,None]
        half.append(color)
    return jpeg(np.concatenate(half,axis=1),94)
