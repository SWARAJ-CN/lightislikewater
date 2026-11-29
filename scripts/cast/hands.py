"""Fit a continuous palm and five flexing digits to each original character wrist."""
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from .geometry import simplify, tables, triangulate_field
from .surfaces import between


DIGITS = (
    # Position across the palm, root, tip, radius as a fraction of palm width, curl.
    (.34,.37,.94,.117,.82), (.115,.38,1.,.125,.98),
    (-.115,.38,.95,.115,1.08), (-.32,.365,.83,.097,1.20),
    (.357,.205,.735,.126,.63)
)


def unit(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)


def digit_path(digit, size, slope, sign, grip):
    across,root,tip,radius,flex = DIGITS[digit]
    thumb = digit==4
    f = np.linspace(0,1,21)
    bend = ((.13+.48*grip)*between(f,0,.19)+(.19+1.00*grip)*between(f,.38,.59)+
            (.12+.62*grip)*between(f,.71,.87))
    pitch = np.arctan(sign*slope)-flex*bend-(.29 if thumb else 0)
    spread = ((.47 if thumb else across*.15)*(1-.72*grip) -
              (.66*grip*f if thumb else .04*across*grip*f))
    tangent = unit(np.stack([sign*np.sin(pitch),-np.cos(pitch),spread+np.zeros_like(f)],axis=1))
    # Project the dorsal direction onto the plane normal to the shaft; thumb
    # opposition then rolls its pad inward toward the index finger.
    dorsal = np.stack([sign*np.cos(pitch),np.sin(pitch),np.zeros_like(pitch)],axis=1)
    lateral = unit(np.cross(tangent,dorsal))*sign
    twist = (.61+.48*grip) if thumb else 0.
    dorsal,lateral = dorsal*np.cos(twist)-lateral*np.sin(twist), lateral*np.cos(twist)+dorsal*np.sin(twist)
    center = np.empty_like(tangent)
    center[0] = [root*slope-sign*(.039 if thumb else 0),-root,across*size]
    center[1:] = center[0]+np.cumsum(.5*(tangent[1:]+tangent[:-1]),axis=0)*(tip-root)/(len(f)-1)
    r = size*radius*np.interp(f,[0,.20,.34,.47,.56,.68,.77,.88,.96,1],
                              [1.20,1.08,.94,1.,.93,.82,.88,.81,.68,.48])
    basis = np.stack([dorsal,lateral,tangent],axis=-1)
    return center,basis,r


def sample_path(points,path,need_frame=False):
    """Nearest shaft segment and its interpolated frame, including round end caps."""
    centers,frames,radii = path
    nearest = np.full(len(points),np.inf)
    segment = np.zeros(len(points),dtype=int)
    fraction = np.zeros(len(points))
    for i,(a,b) in enumerate(zip(centers[:-1],centers[1:])):
        direction = b-a
        t = np.clip(((points-a)@direction)/direction.dot(direction),0,1)
        v = points-a-t[:,None]*direction
        distance = np.sqrt(np.einsum('ij,ij->i',v,v)) - (radii[i]*(1-t)+radii[i+1]*t)
        choose = distance<nearest
        nearest[choose]=distance[choose]
        segment[choose]=i
        fraction[choose]=t[choose]
    if not need_frame:
        return nearest
    return nearest,segment,fraction


def frame_at(path,ids,f):
    p,b,_ = path
    center=p[ids]+(p[ids+1]-p[ids])*f[:,None]
    basis=b[ids]+(b[ids+1]-b[ids])*f[:,None,None]
    return center,basis


def smooth_union(a,b,radius):
    return np.minimum(a,b)-np.maximum(radius-np.abs(a-b),0)**2/(4*radius)


def wrist_section(points,tris,slope):
    """Sample the original wrist's radii where the fitted skin leaves the cuff."""
    samples=np.linspace(-.095,.43,32)
    angles=np.arange(72)*2*np.pi/72
    ray=np.stack([np.cos(angles),np.sin(angles)],axis=1)
    cut=points[tris]
    cut=cut[(cut[:,:,1].max(1)>-.47)&(cut[:,:,1].min(1)<.13)&
            (abs(cut[:,:,0]).min(1)<.64)&(abs(cut[:,:,2]).min(1)<.58)]
    def cross(a,b):
        return a[...,0]*b[...,1]-a[...,1]*b[...,0]
    radii=[]
    for t in samples:
        h=-t
        bands=cut[(cut[:,:,1].min(1)<=h)&(cut[:,:,1].max(1)>h)]
        runs=[]
        for a,b in ((0,1),(1,2),(2,0)):
            p,q=bands[:,a],bands[:,b]
            crosses=(p[:,1]<=h)!=(q[:,1]<=h)
            pct=np.divide(h-p[:,1],q[:,1]-p[:,1],out=np.zeros(len(p)),where=crosses)
            hit=p+(q-p)*pct[:,None]
            runs.append((crosses,hit[:,[0,2]]-[slope*t,0]))
        a,b=np.stack([run[1] for run in runs],axis=1)[np.stack([run[0] for run in runs],axis=1)].reshape(-1,2,2).transpose(1,0,2)
        seg=b-a
        det=cross(ray[:,None],seg)
        safe=np.where(abs(det)>1.e-10,det,np.nan)
        u=cross(a,seg)/safe
        v=cross(a,ray[:,None])/safe
        hits=np.where((u>0)&(v>=0)&(v<=1),u,np.inf).min(axis=1)
        good=np.isfinite(hits)
        if not good.all():
            hits=np.interp(angles,angles[good],hits[good],period=2*np.pi)
        radii.append(hits)
    radii=gaussian_filter(np.asarray(radii),(.55,.70),mode=('nearest','wrap'))
    def sample(t,x,z):
        a=np.mod(np.arctan2(z,x),2*np.pi)*len(angles)/(2*np.pi)
        v=np.clip((t-samples[0])/(samples[-1]-samples[0])*(len(samples)-1),0,len(samples)-1)
        return map_coordinates(radii,[v,a],order=1,mode='grid-wrap')
    return sample


def hand_surface(width,thick,slope,sign,table,wrist_radius):
    paths=[digit_path(i,width,slope,sign,0) for i in range(5)]
    centers=np.vstack([p[0] for p in paths])
    # The palm begins under the original wrist, swells through the thenar pad,
    # then separates naturally into interdigital webs in the same isosurface.
    v=np.array([-.07,.01,.13,.245,.33,.425,.482,.520,.550])
    half_z=width*np.array([.012,.22,.365,.446,.489,.503,.453,.285,.012])
    half_x=thick*np.array([.016,.26,.41,.49,.48,.375,.253,.130,.012])
    def field(p):
        t=-p[:,1];xx=p[:,0]-slope*t
        rz=np.interp(t,v,half_z);rx=np.interp(t,v,half_x)
        z=p[:,2]/rz
        # The fleshy mound under the thumb and the smaller ulnar pad taper
        # into the palmar arch. Fingertips are separate beyond the webs.
        thenar=np.exp(-((t-.27)/.17)**2-((z-.48)/.41)**2)
        ulnar=np.exp(-((t-.34)/.18)**2-((z+.64)/.36)**2)
        x=(xx+sign*thick*(.13*thenar+.055*ulnar))/rx
        palm=(np.sqrt(x*x+z*z)-1)*np.minimum(rx,rz)
        palm=np.maximum(palm,np.maximum(v[0]-t,t-v[-1]))
        # The first full ring has the outline of the actual skinned wrist.
        # Blend its cross-sections into the metacarpals, burying the closed
        # proximal cap beneath the cuff and removing any visible join.
        radius=wrist_radius(t,xx,p[:,2])
        wrist=np.hypot(xx,p[:,2])-radius*(.86+.14*between(t,-.07,.035))
        wrist=np.maximum(wrist,-.073-t)
        blend=between(t,.11,.46)
        palm=wrist+(palm-wrist)*blend
        for path in paths:
            palm=smooth_union(palm,sample_path(p,path),.012+.050*(1-between(t,.42,.63)))
        return palm
    bounds=np.vstack([centers,[-.29,.075,-width*.55],[.29,-.55,width*.55]])
    axes=[np.arange(lo-.10,hi+.13,.0215) for lo,hi in zip(bounds.min(0),bounds.max(0))]
    grid=np.meshgrid(*axes,indexing='ij')
    samples=np.column_stack([g.ravel() for g in grid])
    value=field(samples).reshape(grid[0].shape)
    positions,normals,triangles=triangulate_field(*axes,value,table)
    return positions,normals,triangles,paths


def curl_hand(p,paths,width,slope,sign):
    weights=[];motions=[];progress=[];dorsal=[]
    for i,rest in enumerate(paths):
        nearest,ids,f=sample_path(p,rest,True)
        center,basis=frame_at(rest,ids,f)
        tip,flexed=frame_at(digit_path(i,width,slope,sign,1),ids,f)
        local=np.einsum('ni,nij->nj',p-center,basis)
        phase=(ids+f)/(len(rest[0])-1)
        target=tip+np.einsum('nij,nj->ni',flexed,local)
        motions.append((target-p)*between(phase,.0,.18)[:,None])
        weights.append(nearest);progress.append(phase)
        radius=rest[2][ids]*(1-f)+rest[2][ids+1]*f
        dorsal.append(local[:,0]/radius)
    d=np.stack(weights,axis=1)
    # Partition only the webs. Every freed finger owns its joints and tip.
    w=np.exp(-(d-d.min(1,keepdims=True))/.012)
    w/=w.sum(1,keepdims=True)
    delta=np.sum(np.stack(motions,axis=1)*w[:,:,None],axis=1)
    select=np.argmin(d,axis=1)
    row=np.arange(len(p))
    return delta,np.stack(progress,axis=1)[row,select],np.stack(dorsal,axis=1)[row,select]


def averaged_normals(points,tris):
    a,b,c=points[tris].transpose(1,0,2)
    face=np.cross(b-a,c-a)
    result=np.zeros_like(points)
    for column in tris.T:
        np.add.at(result,column,face)
    return unit(result)


def fit_hands(body, rig, vertices, normals, triangles, joints, weights):
    palm=vertices.copy()
    positions,shading,colors,indices,bones,tips=[],[],[],[],[],[]
    dominant=joints[np.arange(len(vertices)),weights.argmax(axis=1)]
    root=Path(__file__).resolve().parents[2]
    table=tables(root)
    for side,sign,chart in [('Left',1,2),('Right',-1,1)]:
        joint=rig.names.index(side+'Hand')
        select=dominant==joint
        source=vertices[select]
        wrist,length=source[:,1].max(),np.ptp(source[:,1])
        f=(wrist-source[:,1])/length
        def section(t):
            ring=source[abs(f-t)<.082]
            lo,hi=np.percentile(ring,[3,97],axis=0)
            return (lo+hi)*.5,hi-lo
        mid,extent=section(.39)
        a,_=section(.19);b,_=section(.76)
        slope=(b[0]-a[0])/(.57*length)
        origin=np.array([mid[0]-.39*length*slope,wrist,mid[2]])
        width,thick=extent[2]/length,extent[0]/length
        wrist_radius=wrist_section((vertices-origin)/length,triangles,slope)
        p,n,tris,paths=hand_surface(width,thick,slope,sign,table,wrist_radius)
        delta,phase,dorsal=curl_hand(p,paths,width,slope,sign)
        # Keep samples where the nails turn away or neighbouring fingers bend
        # apart. The dense sampling grid is just an authoring surface.
        chart_coordinates=np.column_stack([phase,np.clip(dorsal,-1,1)*.5])
        deformation=np.column_stack([np.linalg.norm(delta,axis=1),between(-p[:,1],.05,.32)])
        keep,tris=simplify(root,p,n,chart_coordinates,tris,deformation)
        p,n,delta,phase,dorsal=[a[keep] for a in (p,n,delta,phase,dorsal)]
        world=origin+p*length
        # Only original wrist vertices remain on the exterior. Tuck the
        # photographed mitten well inside the new palm before its webs begin.
        trim=between(f,.014,.32)
        reduced=f-.92*np.maximum(0,f-.235)
        center=origin[0]+length*f*slope
        palm[select,0]=origin[0]+length*reduced*slope+(source[:,0]-center)*(1-.83*trim)
        palm[select,1]=wrist-length*reduced
        palm[select,2]=origin[2]+(source[:,2]-origin[2])*(1-.81*trim)
        # Sample the original actor's cylindrical arm chart at the cuff.
        # Across the hand retain its complexion but remove baked references
        # to posed fingers. The new joints cast their own moving shadows.
        v=1-world[:,1]
        cx,rx,cz,rz=body.section(chart,v)
        theta=np.arctan2((world[:,0]-cx)/rx,(world[:,2]-cz)/rz)
        sample=body.sample(chart,theta,v)
        f=-p[:,1]
        region=(f>.26)&(f<.49)&(sample[:,0]>sample[:,1]*1.06)&(sample[:,1]>sample[:,2]*1.02)
        skin=np.median(sample[region] if region.any() else sample,axis=0)
        alpha=between(f,.075,.34)
        rgb=sample+(skin-sample)*alpha[:,None]
        pad=phase*np.maximum(0,-dorsal)
        nail=between(phase,.78,.86)*(1-between(phase,.975,1))*between(dorsal,.63,.83)
        knuckle=np.exp(-((phase-.45)/.033)**2)+.6*np.exp(-((phase-.76)/.027)**2)
        rgb+=pad[:,None]*[4,-2,-2]+nail[:,None]*[12,1,3]-knuckle[:,None]*np.clip(abs(dorsal),0,1)[:,None]*[7,6,5]
        rgb=np.clip(rgb/255,0,1)
        linear=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
        # The original sleeve shares motion with the forearm above the wrist.
        # Carry those same blended weights and shading through the new opening.
        nearby=(abs(vertices[:,1]-wrist)<length*.52)&(abs(vertices[:,0]-mid[0])<length*.68)&(abs(vertices[:,2]-mid[2])<length*.52)
        ids=np.flatnonzero(nearby)
        dist,near=cKDTree(vertices[ids]).query(world,k=5)
        near=ids[near]
        w=1/(dist+.00025)**2
        w/=w.sum(1,keepdims=True)
        cuff=1-between(f,.05,.32)
        wrist_norm=unit(np.sum(normals[near]*w[:,:,None],axis=1))
        n=unit(n+(wrist_norm-n)*cuff[:,None])
        wt=np.zeros((len(p),len(rig.names)))
        for k in range(5):
            for slot in range(4):
                wt[np.arange(len(p)),joints[near[:,k],slot]]+=weights[near[:,k],slot]*w[:,k]
        wt/=np.maximum(1e-10,wt.sum(1,keepdims=True))
        wt*=cuff[:,None];wt[:,joint]+=1-cuff
        j=np.argsort(-wt,axis=1)[:,:4];w4=np.take_along_axis(wt,j,axis=1)
        w4=np.rint(255*w4/w4.sum(1,keepdims=True)).astype(int)
        w4[:,0]+=255-w4.sum(1)
        pos_offset=sum(len(m) for m in positions)
        indices.append(tris+pos_offset);positions.append(world);shading.append(n);colors.append(linear)
        bones.append((j,w4))
        bend_norm=averaged_normals(p+delta,tris)
        tips.append((delta*length,(bend_norm-averaged_normals(p,tris))*(1-cuff[:,None]),side))
    smooth=averaged_normals(palm,triangles)
    moved=np.any(abs(palm-vertices)>1e-8,axis=1)&(np.linalg.norm(smooth,axis=1)>.1)
    result=normals.copy();result[moved]=smooth[moved]
    return palm,result,(positions,shading,colors,indices,bones,tips)


def add_digits(glb,model,height,data):
    positions,normals,colors,indices,bones,tips=data
    j,w=[np.vstack(part).astype('B') for part in zip(*bones)]
    size=len(j)
    attr={'POSITION':glb.accessor(np.vstack(positions)*height,'<f4','VEC3',True),
          'NORMAL':glb.accessor(np.vstack(normals),'<f4','VEC3'),
          'COLOR_0':glb.accessor(np.rint(255*np.column_stack([np.vstack(colors),np.ones(size)])),'u1','VEC4',normalized=True),
          'JOINTS_0':glb.accessor(j,'u1','VEC4'),'WEIGHTS_0':glb.accessor(w,'u1','VEC4',normalized=True)}
    targets=[]
    for side in ('Left','Right'):
        positions=np.vstack([delta if s==side else np.zeros_like(delta) for delta,_,s in tips])
        normals=np.vstack([delta if s==side else np.zeros_like(delta) for _,delta,s in tips])
        targets.append({'POSITION':glb.sparse_delta(positions*height),'NORMAL':glb.sparse_delta(normals)})
    mat=len(model['materials'])
    model['materials'].append({'name':'Finger skin','pbrMetallicRoughness':{'roughnessFactor':.73,'metallicFactor':0}})
    mesh=len(model['meshes'])
    model['meshes'].append({'name':'Articulated fingers','extras':{'targetNames':['LeftCurl','RightCurl']},
        'weights':[0,0],'primitives':[{'attributes':attr,'material':mat,
        'indices':glb.accessor(np.vstack(indices).ravel(),'<u2','SCALAR'),'targets':targets}]})
    node=len(model['nodes']); model['nodes'].append({'name':'Articulated fingers','mesh':mesh,'skin':0})
    model['scenes'][0]['nodes'].append(node)
    for clip in model['animations']:
        clock=clip['samplers'][0]['input']
        t=np.linspace(0,1,glb.accessors[clock]['count'])
        phase=2*np.pi*t[:,None]+[0,np.pi]
        if clip['name']=='Walk': curl=.20-.085*np.cos(phase-.30)
        elif clip['name']=='Run': curl=.69-.16*np.cos(phase-.43)
        elif clip['name']=='Jump':
            reach=np.interp(t,[0,.11,.18,.40,.70,.85,1],[.10,.32,.14,.37,.08,.32,.10])
            curl=np.repeat(reach[:,None],2,axis=1)
        elif clip['name']=='Boat': curl=np.full(phase.shape,.67)
        else: curl=.11+.018*np.sin(phase)
        slot=len(clip['samplers'])
        clip['samplers'].append({'input':clock,'output':glb.accessor(curl.ravel(),'<f4','SCALAR'),'interpolation':'LINEAR'})
        clip['channels'].append({'sampler':slot,'target':{'node':node,'path':'weights'}})
