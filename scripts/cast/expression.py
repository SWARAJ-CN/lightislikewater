"""Project expressive blend shapes and an animated oral aperture onto each fitted face."""
import numpy as np
from scipy import ndimage
from .eyelids import EYES
from .face import FITS
from .surfaces import between
from .geometry import jpeg

SHAPES=['JawOpen','LipRound','LipWide','BrowLift']
MOUTH={'toto':(295.5,14.4),'joel':(294.7,19.),'mother':(281.6,15.8),'father':(274.5,15.8)}

class Expression:
    def __init__(self,body):
        self.body=body
        self.cx,self.width=MOUTH[body.name]
        self.ly=FITS[body.name][5]
        self.sx=np.linspace(-1,1,65)
        start,extent=body.portrait_crop
        gain=body.portrait.shape[0]/extent
        x=self.cx+self.sx*self.width
        search=self.ly+np.arange(-3.8,3.9,.2)[:,None]+np.zeros_like(x)
        coords=[search*gain,np.broadcast_to((x-start)*gain,search.shape)]
        gray=body.portrait@np.array([.34,.5,.16])
        darkness=ndimage.map_coordinates(gray,coords,order=1)
        self.seam=ndimage.gaussian_filter1d(search[np.argmin(darkness,axis=0),np.arange(len(x))],2.4)

    def shapes(self,xyz):
        body=self.body;h=body.front.height
        x=xyz[:,0]*h+body.front.center
        y=(1-xyz[:,1])*h+body.front.top
        cx,rx,cz,rz=body.section(0,(y-body.front.top)/h)
        front=between((xyz[:,2]-cz)/rz,.26,.64)
        u=(x-self.cx)/self.width
        dy=y-np.interp(u,self.sx,self.seam)
        mask=np.exp(-abs(u/1.12)**4)*front
        dx=self.width*.41
        lower=between(dy,-1.9,2.1)*np.exp(-(np.maximum(0,dy)/20)**2)
        lip=np.exp(-(dy/6.8)**2)*mask
        jaw=np.stack([np.zeros_like(u),-dx*lower*mask,-dx*.24*lower*mask],axis=1)
        round_lip=np.stack([-u*3.8*lip,-np.tanh(dy/3)*1.15*lip,3.8*lip],axis=1)
        wide=np.stack([u*3.2*lip,1.2*abs(u)*lip,-.7*lip],axis=1)
        ea,eb,ey,ew=EYES[body.name]
        brow=(np.exp(-((x-ea)/(1.3*ew))**2)+np.exp(-((x-eb)/(1.3*ew))**2))*np.exp(-((y-ey+9.5)/5.7)**2)*front
        lift=np.stack([np.zeros_like(u),2.3*brow,.48*brow],axis=1)
        return [d/h*body.a.height for d in [jaw,round_lip,wide,lift]]

    def aperture(self):
        body=self.body;h=body.front.height
        uv=[];positions=[];targets=[[] for _ in SHAPES];faces=[]
        for i,u in enumerate(np.linspace(-1,1,35)):
            arch=max(0,1-u*u)**.66
            x=self.cx+u*self.width*.97
            seam=np.interp(u*.97,self.sx,self.seam)
            for j,f in enumerate(np.linspace(0,1,6)):
                y=seam-.15+f*.3
                v=(y-body.front.top)/h
                xx=(x-body.front.center)/h
                cx,rx,cz,rz=body.section(0,v);axis=np.clip((xx-cx)/rx,-1,1)
                zz=cz+body.radius_z(0,v,axis,np.sqrt(1-axis*axis),rz)+.0016
                pt=np.array([xx,1-v,zz])
                positions.append(pt*body.a.height);uv.append([(1+u)/2,f])
                amount=self.width*.41*arch*f
                for k,d in enumerate([[0,-amount,-.15*amount],[-u*3.8,-1.15*(2*f-1)*arch,3.8],[u*3.2,1.2*abs(u),-.7],[0,0,0]]):
                    targets[k].append(np.array(d)/h*body.a.height)
                if i and j:
                    n=i*6+j;faces.extend([n-7,n,n-1,n-7,n-6,n])
        return np.array(positions),np.array(uv),np.array(faces),np.array(targets)

def oral_texture():
    u,v=np.meshgrid(np.linspace(-1,1,160),np.linspace(0,1,64))
    rgb=np.zeros((*u.shape,3))+[61,26,26]
    teeth=(1-between(v,.13,.30))*(1-between(abs(u),.56,.94))
    teeth*=.89-.065*np.cos(u*21)**14
    tongue=between(v,.57,.98)*(1-between(abs(u),.67,1))*.65
    for shade,mix in [([190,169,144],teeth),([135,69,70],tongue)]:
        rgb=rgb*(1-mix[...,None])+np.array(shade)*mix[...,None]
    return jpeg(rgb,94)
