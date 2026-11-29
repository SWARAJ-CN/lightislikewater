"""Fit the face in three dimensions against this actor's two portrait views.

A frontal body silhouette contains the outer ear and hair. Using it as the
width at every depth makes a ledge across the temple, especially in children.
Use the measured cheek and jaw landmarks to fit that surface independently of
the pinna. The side portrait supplies the sagittal contour and the frontal
landmarks supply relief across each row of the midface.
"""
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator, PchipInterpolator
from scipy.spatial import cKDTree

from .head_volume import deform_surfaces
from .portrait_fit import Fit, filled, raster, sample
from .profile_sculpt import accessor_array, node_matrices, read_glb
from .register_profile import outline
from .surfaces import between, CAST

HERE = Path(__file__).resolve().parent

# Pairs from the registered face mesh, moving from the lateral brow, across
# the malar and buccal planes, around the angle, and on to the mandibular body.
FLANK = [(127,356), (234,454), (93,323), (132,361), (58,288), (172,397),
         (136,365), (150,379), (116,345), (123,352), (50,280)]


def arclength(curve):
    length = np.r_[0., np.cumsum(np.linalg.norm(np.diff(curve,axis=0),axis=1))]
    at = np.arange(0,length[-1],.00038)
    return np.column_stack([np.interp(at,length,axis) for axis in curve.T])


class FacialVolume:
    def __init__(self, name, positions, triangles):
        self.fit = fit = Fit(name)
        x,y = fit.image_xy(positions)
        lm = fit.lm[:468]
        tris = triangles[(y[triangles].min(1)<fit.chin+95) & (y[triangles].max(1)>fit.top-80)]
        front = self.depth(positions,tris)
        nose = sample(front,lm[1:2,0],lm[1:2,1])[0]
        self.width = fit.half_width*fit.scale
        self.center = fit.coords(np.array([fit.mid]),np.array([fit.eye]),np.array([0.]))[0,0]
        self.eye, self.chin = fit.coords(np.zeros(2),np.array([fit.eye,fit.chin]),np.zeros(2))[:,1]

        # Millimetre-spaced sagittal slices resolve the turn under the chin.
        self.step = .001
        self.lower = np.array([self.chin-.052, fit.ear_depth-.085])
        ny,nz = np.ceil((np.array([self.eye+.078,nose+.025])-self.lower)/self.step).astype(int)+1
        yi,zi = np.indices((ny,nz))
        yy,zz = self.lower[:,None,None]+np.stack([yi,zi])*self.step
        self.flanks = []
        for sign, column in [(-1,0),(1,1)]:
            img = raster(np.column_stack([1e3*(positions[:,2]-self.lower[1]),y]),
                         sign*positions[:,0:1],tris,(627,nz),True)[:,:,0]
            outer = filled(img)
            ids = np.array(FLANK)[:,column]
            x0,y0,z0 = lm[ids].T
            landmark = fit.coords(x0,y0,nose-(z0-lm[1,2])*fit.scale)
            measured = sample(outer,(landmark[:,2]-self.lower[1])/self.step,y0)
            correction = np.clip(sign*landmark[:,0]-measured,-.020,.006)
            total = np.zeros_like(yy)
            denom = np.full_like(yy,.10)
            for point, shift in zip(landmark,correction):
                confidence = np.exp(-((yy-point[1])/.018)**2-((zz-point[2])/.026)**2)
                total += shift*confidence
                denom += confidence
            self.flanks.append(.90*total/denom)
        a,b = self.flanks
        self.flanks = (.80*a+.20*b, .20*a+.80*b)
        self.profile = self.profile_field(name, positions, tris, yy, zz, nose)

        # Measure the face *after* correcting the sides. Relative relief at
        # fixed height keeps the bridge, vermilion and chin on the profile.
        self.front = self.depth(positions+self.silhouette(positions),tris)
        v,u = np.mgrid[:627,:627]
        surface = LinearNDInterpolator(lm[:,:2], -lm[:,2]*fit.scale)(u,v)
        valid = np.isfinite(surface)
        surface = ndimage.gaussian_filter(filled(surface),2)
        center = np.interp(np.arange(627),lm[[10,168,1,13,152],1],
                           lm[[10,168,1,13,152],0])
        rows = np.arange(627)
        reference = surface-sample(surface,center,rows)[:,None]
        actual = self.front-sample(self.front,center,rows)[:,None]
        across = np.abs(u-center[:,None])/fit.half_width
        margin = between(ndimage.distance_transform_edt(valid),4,25)
        midface = between(across,.065,.24)*(1-between(across,.67,.91))
        lower_face = between(v,fit.top+2,fit.eye-48)*(1-between(v,fit.chin-34,fit.chin+3))
        self.relief = ndimage.gaussian_filter(np.clip(reference-actual,-.007,.007),4.5)
        self.relief *= .70*midface*lower_face*margin
        # An occasional triangle surviving the body simplifier has two
        # nearly coincident vertices on a much longer edge. The vertices of
        # such a sliver must see a locally linear warp to keep their winding.
        self.slivers = []
        moved = positions+self(positions)
        old, new = positions[tris], moved[tris]
        def area_vector(t):
            return np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
        inverted = (area_vector(old)*area_vector(new)).sum(1)<0
        for ids in tris[inverted]:
            a,b,c = np.roll(ids,-np.argmax(np.linalg.norm(positions[ids]-positions[np.roll(ids,-1)],axis=1)))
            edge = positions[b]-positions[a]
            u = np.clip((positions[c]-positions[a])@edge/(edge@edge),0,1)
            linear = (1-u)*(moved[a]-positions[a])+u*(moved[b]-positions[b])
            self.slivers.append((positions[c],linear-(moved[c]-positions[c])))

    def depth(self, p, tris):
        x,y = self.fit.image_xy(p)
        return filled(raster(np.c_[x,y],p[:,2:3],tris,(627,627),True)[:,:,0])

    def profile_field(self, name, p, tris, yy, zz, nose):
        fit = self.fit
        image = Image.open(HERE/'references/profile-detail.webp').convert('RGB')
        w = image.width//2
        i = list(CAST).index(name)
        tile = np.array(image.crop((i%2*w,i//2*w,(i%2+1)*w,(i//2+1)*w)),dtype='i2')
        red,green,blue = tile.transpose(2,0,1)
        mask = ndimage.binary_fill_holes(~((np.minimum(red,blue)-green>29)&(blue>red*.66)))
        edge = ndimage.gaussian_filter1d(np.argmax(mask,axis=1).astype(float),1.2)
        # Eye, pronasale, oral fissure and menton; camera pitch is registered
        # before taking the horizontal extent of the real profile silhouette.
        rows = fit.pairs[[5,7,10,12],3]*w
        facial_rows = np.r_[fit.eye,fit.lm[[1,13,152],1]]
        heights = fit.coords(np.zeros(4),facial_rows,np.zeros(4))[:,1]
        scale = (heights[0]-heights[-1])/(rows[-1]-rows[0])
        photo = np.arange(rows[0]-57,rows[-1]+45,.28)
        ys = PchipInterpolator(rows,heights)(np.clip(photo,rows[0],rows[-1]))
        ys -= (np.minimum(photo-rows[0],0)+np.maximum(photo-rows[-1],0))*scale
        zs = nose+(fit.pairs[7,2]*w-np.interp(photo,np.arange(w),edge))*scale
        target = arclength(np.c_[ys,zs])
        current = arclength(np.c_[ys,outline(p,tris,ys)])
        _, pairs = cKDTree(target).query(current)
        displacement = ndimage.gaussian_filter1d(target[pairs]-current,5.5,axis=0)
        displacement = .76*np.clip(displacement,[-.008,-.009],[.008,.009])
        # Register by the shortest surface-normal change. At the horizontal
        # underside this lowers the chin instead of elongating it forwards.
        dist, nearest = cKDTree(current).query(np.stack([yy,zz],axis=-1))
        field = displacement[nearest]*np.exp(-(dist/.018)**2)[...,None]
        band = between(yy,self.chin-.018,self.chin-.004)*(1-between(yy,self.eye+.012,self.eye+.027))
        return ndimage.gaussian_filter(field*band[...,None],(1.6,1.6,0))

    def silhouette(self,p):
        delta = np.zeros_like(p)
        use=(p[:,1]>self.lower[0]) & (p[:,1]<self.eye+.079)
        if not np.any(use):
            return delta
        q = p[use]
        at = ((q[:,1:]-self.lower)/self.step).T
        signed = (q[:,0]-self.center)/self.width
        side = between(np.abs(signed),.54,.98)
        dx = np.where(signed<0,-ndimage.map_coordinates(self.flanks[0],at,order=1),
                       ndimage.map_coordinates(self.flanks[1],at,order=1))
        dy,dz = (ndimage.map_coordinates(self.profile[...,i],at,order=1) for i in range(2))
        # The mandibular pad is broader than the nasal tip. Standard
        # deviations are for this actor's measured half-face breadth.
        breadth = .23+.61*(1-between(q[:,1],self.chin+.027,self.chin+.073))
        midline = np.exp(-(signed/breadth)**2)
        delta[use] = np.stack([dx*side,dy*midline,dz*midline],axis=1)
        return delta

    def __call__(self,p):
        delta = self.silhouette(p)
        use = (p[:,1]>self.chin-.012)&(p[:,1]<self.eye+.082)
        if np.any(use):
            q = p[use]+delta[use]
            x,y = self.fit.image_xy(q)
            surface = sample(self.front,x,y)
            delta[use,2] += sample(self.relief,x,y)*np.exp(-((q[:,2]-surface)/.020)**2)
        for center,adjustment in self.slivers:
            delta += np.exp(-np.sum((p-center)**2,axis=1)/(.00014**2))[:,None]*adjustment
        return delta


def fit_pinna(name, doc, buf, start):
    # This chart is the actor's traced helix, ordered tragus -> superior
    # helix -> posterior rim -> lobule. Its outermost ring stays in the skin.
    node_index = next(i for i,n in enumerate(doc['nodes']) if n.get('name')=='Ear cartilage')
    node = doc['nodes'][node_index]
    attr = doc['meshes'][node['mesh']]['primitives'][0]['attributes']
    trans = node_matrices(doc,buf,start)(node_index)
    linear = trans[:3,:3]
    pos,offset = accessor_array(buf,doc,start,attr['POSITION'])
    world = (pos@linear.T+trans[:3,3]).reshape(2,22,65,3)
    radius = np.linspace(.01,1,22)[:,None]
    arc = np.linspace(0,1,65)[None,:]
    # The posterior/superior helix stands proud; the tragus and base curl
    # into the skull. The bifurcating antihelix surrounds the recessed concha.
    posterior = .5+.5*np.cos(2*np.pi*(arc-.45))
    lamina = np.exp(-((radius-.72)/.29)**2)*(.0018+.0062*posterior)
    rim = .0026*np.exp(-((radius-.86)/.10)**2)*(.32+.68*posterior)
    fork = .0011*np.exp(-((radius-.42-.085*np.sin(arc*2*np.pi))/.09)**2)*posterior
    # The mother's anterior rotation and Joel's small helix place the
    # superior rim closer to the temple. A tall rim there would flare out
    # in the three-quarter view even with the right profile outline.
    height = {'mother':.44,'joel':.73,'toto':.86,'father':.86}[name]
    relief = height*(lamina+rim+fork)*(1-between(radius,.85,1))*between(radius,.10,.36)
    world[:,:,:,0] += np.array([-1,1])[:,None,None]*relief
    new = ((world.reshape(-1,3)-trans[:3,3])@np.linalg.inv(linear).T).astype('<f4')
    buf[offset:offset+new.nbytes] = new.tobytes()
    acc = doc['accessors'][attr['POSITION']]
    acc.update(min=new.min(0).tolist(),max=new.max(0).tolist())
    norm = np.cross(np.gradient(world,axis=2),np.gradient(world,axis=1))
    norm *= np.where(norm[:,:,:,0:1]*np.array([-1,1])[:,None,None,None]<0,-1,1)
    norm[:,:,[0,-1]] = .5*(norm[:,:,0:1]+norm[:,:,-1:])
    norm = norm.reshape(-1,3)@linear
    norm /= np.linalg.norm(norm,axis=1,keepdims=True).clip(1e-10)
    _,offset = accessor_array(buf,doc,start,attr['NORMAL'])
    data=norm.astype('<f4').tobytes()
    buf[offset:offset+len(data)] = data


def fit_anatomy(name,path):
    path = Path(path)
    buf,doc,start = read_glb(path)
    extras = doc['asset'].setdefault('extras',{})
    if extras.get('facialAnatomyFit')==1:
        return
    body = next(m['primitives'][0] for m in doc['meshes'] if m.get('name')==name.title())
    p,_ = accessor_array(buf,doc,start,body['attributes']['POSITION'])
    faces,_ = accessor_array(buf,doc,start,body['indices'])
    warp = FacialVolume(name,p,faces.reshape(-1,3))
    deform_surfaces(doc,buf,start,warp)
    fit_pinna(name,doc,buf,start)
    extras['facialAnatomyFit']=1
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    binary=buf[start:]
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(binary))+
                     struct.pack('<I4s',len(header),b'JSON')+header+
                     struct.pack('<I4s',len(binary),b'BIN\0')+binary)
