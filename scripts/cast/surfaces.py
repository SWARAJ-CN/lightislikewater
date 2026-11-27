"""Fit full-volume cross sections to calibrated orthographic costume turnarounds.

Coordinates use standing height as the unit. v grows from the crown to the sole.
The surface is fused before triangulation, so elbows, shoulders and hips deform
as one skin. Reference color is baked into a separate cylindrical UV chart per limb.
"""
from dataclasses import dataclass
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
from .face import fit_face

HEIGHT = 1024
V = np.linspace(0, 1, HEIGHT)
PARTS = ('body', 'arm_r', 'arm_l', 'leg_r', 'leg_l')
# Positions on the source sheets, specified as fractions of standing height.
@dataclass(frozen=True)
class Anatomy:
    height: float
    chin: float
    shoulder: float
    crotch: float
    wrist: float
    fingers: float
    nose: float
    eyes: float
    side_wrist_x: float
    skirt: bool = False

CAST = {
    'toto': Anatomy(1.38, .149, .209, .540, .477, .568, .103, .080, 771),
    'joel': Anatomy(1.22, .180, .233, .605, .489, .586, .125, .099, 764),
    'mother': Anatomy(1.65, .134, .185, .711, .449, .555, .096, .067, 754, True),
    'father': Anatomy(1.79, .135, .177, .579, .461, .555, .091, .068, 736),
}


def between(x, a, b):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def lookup(values, v):
    return np.interp(v, V, values)


class View:
    def __init__(self, rgb, mask, box, reverse=False):
        ys, xs = box
        self.top, self.height = ys.start, ys.stop-ys.start-1
        self.center = (xs.start+xs.stop-1)/2
        self.sign = -1 if reverse else 1
        # Pull uncontaminated pigments out to the UV border for mip filtering.
        clean = ndimage.binary_erosion(mask[ys, xs], iterations=2)
        idx = ndimage.distance_transform_edt(~clean, return_distances=False, return_indices=True)
        self.rgb = rgb[ys, xs][tuple(idx)].copy()
        r,g,b=self.rgb.astype(float).transpose(2,0,1)
        spill=(b>g*1.23)&(r>g*1.25)&(b>r*.80)
        self.rgb[:,:,2][spill]=g[spill]*.91
        self.rgb[:,:,0][spill]=np.minimum(r[spill],g[spill]*1.34)
        self.x0 = xs.start
        self.rows = []
        for v in V:
            y = self.top + round(v*self.height)
            edges = np.flatnonzero(np.diff(np.r_[False, mask[y,xs], False]))
            spans = [(a+xs.start,b-1+xs.start) for a,b in zip(edges[::2],edges[1::2]) if b-a>=2]
            spans = spans or [(self.center,self.center)]
            self.rows.append(spans)

    def pixels(self, x, v):
        return np.stack([ndimage.map_coordinates(self.rgb[:,:,k], [v*self.height, x-self.x0], order=1,mode='nearest') for k in range(3)],axis=-1).astype(float)


def load_views(name):
    src=Path(__file__).with_name('references')/(name+'.webp')
    rgb=np.array(Image.open(src).convert('RGB'))
    r,g,b=rgb.astype(np.int16).transpose(2,0,1)
    fg=(np.minimum(r,b)-g)<60
    label,count=ndimage.label(fg)
    ids=np.argsort(np.bincount(label.ravel())[1:])[-3:]+1
    boxes=ndimage.find_objects(label)
    ids=sorted(ids,key=lambda i:boxes[i-1][1].start)
    return [View(rgb,label==i,boxes[i-1],reverse=j==2) for j,i in enumerate(ids)]


def fit_widths(view, anatomy):
    """Recover branch contours even where the sleeve merges into the shoulder."""
    result = np.full((5,HEIGHT,2),np.nan)
    arm_root=anatomy.shoulder-.026
    for i,(v,spans) in enumerate(zip(V,view.rows)):
        ranges=sorted(tuple(sorted(((a-view.center)/view.height*view.sign,
                                    (b-view.center)/view.height*view.sign))) for a,b in spans)
        # Classify the separated hands by horizontal distance, including the thumb.
        arm_range = arm_root < v < anatomy.fingers+.009
        detached_hands = arm_root < v < anatomy.fingers+.05
        outside = [r for r in ranges if detached_hands and min(abs(r[0]),abs(r[1]))>.090 and r[0]*r[1]>0]
        central = [r for r in ranges if r not in outside] or ranges
        lo,hi=central[0][0],central[-1][1]
        mid=(lo+hi)*.5
        if arm_range and len(outside)<2 and v<anatomy.shoulder+.13:
            cap=np.interp(v,[arm_root,anatomy.shoulder+.012,anatomy.shoulder+.15],[.084,.105,.090])
            lo,hi=max(lo,-cap),min(hi,cap)
        result[0,i]=[lo,hi]
        for side,p in [(-1,1),(1,2)]:
            if arm_range:
                candidates=[r for r in outside if side*sum(r)>0]
                if candidates:
                    result[p,i]=[candidates[0][0],candidates[-1][1]]
                elif v<anatomy.shoulder+.13:
                    outer=max(side*r[j] for r in ranges for j in (0,1))
                    width=.067*between(v,arm_root,anatomy.shoulder+.028)
                    result[p,i]=sorted((side*outer,side*(outer-width)))
            if v>anatomy.crotch-.10:
                matching=[r for r in central if r[1]<mid+.003] if side<0 else [r for r in central if r[0]>mid-.003]
                if matching:
                    result[p+2,i]=[matching[0][0],matching[-1][1]]
                else:
                    result[p+2,i]=[lo,mid+.007] if side<0 else [mid-.007,hi]
    for cur in result:
        for k in (0,1):
            good=np.isfinite(cur[:,k])
            cur[:,k]=ndimage.gaussian_filter1d(np.interp(V,V[good],cur[good,k]),1.9)
    return result


class Body:
    def __init__(self,name):
        self.a=CAST[name]
        self.name=name
        portrait=Image.open(Path(__file__).with_name('references')/'face-detail.webp').convert('RGB')
        tile=portrait.width//2
        index=['toto','joel','mother','father'].index(name)
        x0,y0=(index%2)*tile,(index//2)*tile
        image=np.array(portrait.crop((x0,y0,x0+tile,y0+tile))).astype(float)
        r,g,b=image.transpose(2,0,1)
        valid=ndimage.binary_erosion(np.minimum(r,b)-g<48,iterations=4)
        clean=ndimage.distance_transform_edt(~valid,return_distances=False,return_indices=True)
        self.portrait=image[tuple(clean)]
        self.portrait_crop={'toto':(194,201),'joel':(185,215),'mother':(187,188),'father':(178,188)}[name]
        self.front,self.side,self.back=load_views(name)
        self.f=fit_widths(self.front,self.a)
        self.b=fit_widths(self.back,self.a)
        spine=np.mean([np.mean(row[0]) for row in self.side.rows[int(.82*HEIGHT):int(.85*HEIGHT)]])
        self.depth_origin=spine
        self.zlo=ndimage.gaussian_filter1d(np.array([(spine-row[-1][1])/self.side.height for row in self.side.rows]),1.6)
        self.zhi=ndimage.gaussian_filter1d(np.array([(spine-row[0][0])/self.side.height for row in self.side.rows]),1.6)
        self.starts=[0,self.a.shoulder-.026,self.a.shoulder-.026,self.a.crotch-.10,self.a.crotch-.10]
        self.ends=[self.a.crotch+(.005 if self.a.skirt else .027),self.a.fingers,self.a.fingers,1,1]
        self.profiles=[self.profile(p) for p in range(5)]
        self.face=fit_face(self,name)

    def profile(self,p):
        a=self.a
        left,right=self.f[p].T
        cx=(left+right)*.5
        rx=np.maximum(.0009,(right-left)*.5)
        cz=(self.zlo+self.zhi)*.5
        rz=np.maximum(.001,(self.zhi-self.zlo)*.5)
        if p in (1,2):
            # The full lateral silhouette includes the torso. Fit a sleeve and
            # hand cross section around the lateral-view shoulder and wrist.
            joint_z=(self.depth_origin-a.side_wrist_x)/self.side.height
            cz=np.interp(V,[a.shoulder,a.shoulder+.13,a.wrist,a.fingers],[.002,-.005,joint_z,joint_z+.004])
            hand=between(V,a.wrist-.01,a.wrist+.03)
            rz=rx*(.95+(.35*between(V,a.shoulder-.02,a.shoulder+.03))*(1-between(V,a.shoulder+.03,a.shoulder+.10)))
            rz=rz*(1-hand)+hand*np.minimum(.029,.010+rx*1.2)
            rz*=np.clip((a.fingers-V)/.018,.04,1)
        elif p>=3:
            if a.skirt:
                rz=np.minimum(rz,.043+(V>.91)*.08)
            else:
                rz=np.minimum(rz,rx*1.38+.013+between(V,.88,.94)*.08)
            grow=between(V,self.starts[p],self.starts[p]+.068)
            rx=rx*(.53+.47*grow)
            rz=rz*(.58+.42*grow)
        else:
            # The cranium, cheek and jaw vary smoothly. The front face gets its
            # localized nose, orbital and lip relief from the registered surface.
            skin=(1-between(V,a.chin,a.chin+.021))*between(V,.010,.029)
            for arr in (cx,rx,cz,rz):
                arr[:]=arr*(1-skin)+ndimage.gaussian_filter1d(arr,8.5)*skin
            if not a.skirt:
                shrink=between(V,a.crotch-.055,a.crotch+.026)
                rx=rx*(1-.88*shrink)
                rz=rz*(1-.77*shrink)
        return np.array([cx,rx,cz,rz])

    def section(self,p,v):
        return [lookup(s,v) for s in self.profiles[p]]

    def facial_offset(self,v,x):
        v,x=np.broadcast_arrays(v,x)
        return self.face((v,x))

    def radius_z(self,p,v,u,angle_cos,rz):
        # Mild superellipse across the frontal facial plane and cloth panels.
        exponent=np.where((v<self.a.chin)&(p==0),.75,.94)
        depth=rz*np.sign(angle_cos)*abs(angle_cos)**exponent
        if p==0:
            cx,rx,_,_=self.section(0,v)
            depth=depth+self.facial_offset(v,cx+rx*u)*between(angle_cos,0,.25)
        return depth

    def field(self,p,x,y,z):
        v=1-y
        cx,rx,cz,rz=self.section(p,v)
        u=(x-cx)/rx
        # Bring depth into the same analytical section used during UV baking.
        q=(z-cz)/rz
        if p==0:
            q=q-self.facial_offset(v,x)/rz*between(q,0,.22)
        exponent=np.where((v<self.a.chin)&(p==0),.75,.94)
        radial=(np.sqrt(u*u+np.abs(q)**(2/exponent))-1)*np.minimum(rx,rz)
        return np.maximum(radial,np.maximum(self.starts[p]-v,v-self.ends[p]))

    def sample(self,p,theta,v):
        u,c=np.sin(theta),np.cos(theta)
        cx,rx,cz,rz=self.section(p,v)
        z=cz+self.radius_z(p,v,u,c,rz)
        def project(view,widths):
            mid=(lookup(widths[p,:,0],v)+lookup(widths[p,:,1],v))*.5
            radius=(lookup(widths[p,:,1],v)-lookup(widths[p,:,0],v))*.5
            xp=view.center+view.sign*(mid+radius*u)*view.height
            rgb=view.pixels(xp,v)
            if p==0 and view is self.front:
                start,extent=self.portrait_crop
                gain=self.portrait.shape[0]/extent
                coords=[(view.top+v*view.height)*gain,(xp-start)*gain]
                detail=np.stack([ndimage.map_coordinates(self.portrait[:,:,i],coords,order=1,mode='nearest') for i in range(3)],axis=-1)
                weight=(1-between(v,self.a.chin+.003,self.a.chin+.028))[...,None]
                rgb=rgb*(1-weight)+detail*weight
            return rgb
        front=project(self.front,self.f);back=project(self.back,self.b)
        front_weight=between(c,-.14,.14)[...,None]
        color=back*(1-front_weight)+front*front_weight
        side=self.side.pixels(self.depth_origin-z*self.side.height,v)
        # Use the profile where it has unobstructed surface correspondence.
        side_weight=(1-between(abs(c),.23,.62))
        if p==0:
            head=between(abs(u),.60,.97)*(1-between(v,self.a.chin-.002,self.a.chin+.025))
            # The frontal portrait ends at the jaw silhouette. Switch to the
            # lateral photograph before the cheek reaches that texture border.
            cheek=between(v,self.a.eyes+.007,self.a.eyes+.028)*(1-between(v,self.a.chin-.009,self.a.chin+.009))
            head+=cheek*(1-head)*between(abs(u),.48,.76)
            cloth=side_weight*.75*between(v,self.a.chin+.03,self.a.shoulder+.04)*(1-between(v,self.a.wrist-.075,self.a.wrist-.025))
            side_weight=head+cloth
        elif p>=3:side_weight*=between(v,.90,.945)
        else:side_weight*=.70
        return color*(1-side_weight[...,None])+side*side_weight[...,None]
