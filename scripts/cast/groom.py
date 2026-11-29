"""Build a lightweight swept-lock groom in the finished actor's scalp coordinates."""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

from .export import GLB
from .combed_fibres import fit_fibres
from .head_detail import unit
from .profile_sculpt import accessor_array, node_matrices, read_glb
from .surfaces import CAST, between


# Part angle, sweep bias, layering density, length and volume (metres).
STYLE = {
    'toto': (-.69, .25, 235, .056, .0085),
    'joel': (-.36, .05, 280, .048, .010),
    'mother': (-.12, .00, 205, .075, .0058),
    'father': (-.81, .58, 215, .053, .0055),
}
NX, NY = 512, 220
STEPS, ACROSS = 11, 5


def fibre_atlas(rgb, starts_x, starts_y, step_x, step_y, limits):
    """Bake the actor's own pigment into each lifted lock with tapered fibre edges."""
    strips=len(starts_x)
    cols=int(np.ceil(np.sqrt(strips*80/36)))
    rows=(strips+cols-1)//cols
    width,height=36,80
    atlas=np.zeros((rows*height,cols*width,4),dtype=np.uint8)
    u=np.linspace(-1,1,width)[None,None,:]
    v=np.linspace(0,1,height)[None,:,None]
    def stretch(values):
        a=v[0,:,0]*(STEPS-1)
        low=np.minimum(a.astype(int),STEPS-2)
        return (values[:,low]*(1-(a-low))+values[:,low+1]*(a-low))[:,:,None]
    x=stretch(starts_x)+u*stretch(step_x)
    y=np.minimum(stretch(starts_y)+u*stretch(step_y),stretch(limits)-3)
    colors=sample(rgb,x,y)
    rng=np.random.default_rng(9831)
    phase=rng.uniform(0,2*np.pi,(strips,1,1))
    # Many fine streamers, grouped in irregular sweeping bundles. A softer
    # root and open feather edges leave the underlying part visible.
    warped=(u+.052*np.sin(v*6+phase+u*5)+.019*np.sin(v*12+phase*2+u*14))
    fibers=.5+.5*np.sin(warped*69+phase)
    bundles=.5+.5*np.sin(warped*18+np.sin(warped*5+phase))
    fringe=.62*abs(u)**1.4+.22*v+.28*between(v,.51,1)
    coverage=np.clip((.71+.33*bundles+.22*fibers-fringe)*1.2,0,1)
    coverage*=between(1-np.abs(u),.03,.38)*between(v,.03,.16)*(1-between(v,.80+.09*bundles,.98+.02*bundles))
    colors*=((.94+.085*fibers+.042*bundles))[...,None]
    payload=np.uint8(np.clip(np.concatenate([colors,coverage[...,None]*255],axis=-1),0,255))
    for i,img in enumerate(payload):
        row,col=divmod(i,cols)
        atlas[row*height:(row+1)*height,col*width:(col+1)*width]=img
    out=io.BytesIO()
    Image.fromarray(atlas).save(out,format='PNG',optimize=True)
    return out.getvalue(),cols,rows,width,height


def scalp_chart(cast,doc,buf,start):
    body=next(m for m in doc['meshes'] if m['name']==cast.title())['primitives'][0]
    def attr(name):
        return accessor_array(buf,doc,start,body['attributes'][name])[0]
    uv=attr('TEXCOORD_0');pos=attr('POSITION')
    keep=(uv[:,0]<1120/2048)&(uv[:,1]<.54)
    points,ids=np.unique(uv[keep],axis=0,return_index=True)
    world=pos[keep][ids]
    a=CAST[cast]
    frac,theta=np.meshgrid(np.linspace(0,a.chin*1.02,NY),np.arange(NX)/NX*2*np.pi-np.pi,indexing='ij')
    u=(3.5+(theta/(2*np.pi)+.5)*1113)/2048
    v=(.5+frac/(a.chin+.05)*.5*1535)/1536
    xyz=LinearNDInterpolator(points,world)(u,v)
    missing=~np.isfinite(xyz[...,0])
    xyz[missing]=NearestNDInterpolator(points,world)(u[missing],v[missing])
    material=doc['materials'][body['material']]['pbrMetallicRoughness']
    index=doc['textures'][material['baseColorTexture']['index']]['source']
    view=doc['bufferViews'][doc['images'][index]['bufferView']]
    offset=start+view['byteOffset']
    image=np.asarray(Image.open(io.BytesIO(buf[offset:offset+view['byteLength']])).convert('RGB'))
    rgb=np.stack([map_coordinates(c,[v*image.shape[0]-.5,u*image.shape[1]-.5],order=1) for c in image.transpose(2,0,1)],axis=-1).astype(float)
    # Smooth only the normals used for lifting the groom. Triangle boundaries
    # on the scalp must not kink the silhouette of an individual lock.
    du=(np.roll(xyz,-1,axis=1)-np.roll(xyz,1,axis=1))*.5
    normals=unit(gaussian_filter(np.cross(np.gradient(xyz,axis=0),du),(2,2,0),mode=('nearest','wrap','nearest')))
    # Follow the contiguous hair patch from crown toward face, ears or collar.
    r,g,b=rgb.transpose(2,0,1)
    skin=(r>147)&(g>94)&(r-b>29)
    skin=gaussian_filter(skin.astype(float),(3.2,2.2),mode=('nearest','wrap'))>.68
    hairline=np.full(NX,NY-6,dtype=float)
    for x in range(NX):
        hits=np.flatnonzero(skin[28:,x])
        if len(hits):hairline[x]=hits[0]+28
    hairline=np.minimum(hairline,NY*(.89-.29*np.maximum(0,np.cos(theta[0]))**1.6))
    hairline=gaussian_filter1d(hairline,2.1,mode='wrap')
    # Tangent of the local painted fibres from the structure tensor. Use twice
    # their angle so averaging cannot cancel opposing but collinear gradients.
    lum=gaussian_filter(rgb@[.30,.55,.15],.9)
    gy,gx=np.gradient(lum)
    xx,xy,yy=[gaussian_filter(q,3.1,mode=('nearest','wrap')) for q in (gx*gx,gx*gy,gy*gy)]
    trace=xx+yy+1e-6
    flow=np.stack([(yy-xx)/trace,-2*xy/trace],axis=-1)
    return xyz,normals,rgb,hairline,flow


def sample(grid,x,y):
    # Wrap the cylindrical seam without wrapping the hairline at the neck.
    at=[np.clip(y,0,NY-1),np.mod(x,NX)]
    return np.stack([map_coordinates(c,at,order=1,mode='grid-wrap') for c in grid.transpose(2,0,1)],axis=-1)


def build(cast,path):
    buf,doc,start=read_glb(path)
    if any(m['name']=='Layered locks' for m in doc['meshes']):return
    xyz,normal,rgb,hairline,flow=scalp_chart(cast,doc,buf,start)
    part,bias,count,length,lift=STYLE[cast]
    rng=np.random.default_rng(913+sum(map(ord,cast)))
    # Blue-noise-like layered placement: interleave staggered rows, then jitter
    # individual roots within their own cell. The sparse crown gets fewer locks.
    seeds=[]
    for layer in range(11):
        v=(layer+.45)/11
        columns=round(count/9*(.49+.67*np.sin(v*np.pi*.68)))
        for i in range(columns):
            x=(i+.51*(layer%2)+rng.uniform(-.30,.30))/columns*NX
            y=(v+rng.uniform(-.035,.035))*hairline[round(x)%NX]
            seeds.append([x,max(3.,y)])
    roots=np.asarray(seeds); x,y=roots.T.copy()
    n=len(x); tracks_x=[];tracks_y=[]
    span=length*rng.uniform(.70,1.35,n)
    lift_i=lift*rng.uniform(.20,.48,n)
    width=rng.uniform(.00175,.0047,n)
    if cast=='mother':width*=.84
    phase=rng.uniform(0,2*np.pi,n)
    layer_end=hairline[np.rint(x).astype(int)%NX]
    curl=.28 if cast=='joel' else .13 if cast=='toto' else .035
    previous=None
    for i,t in enumerate(np.linspace(0,1,STEPS)):
        tracks_x.append(x.copy());tracks_y.append(y.copy())
        theta=x/NX*2*np.pi-np.pi
        side=np.sin(theta-part)
        # Sweep away from the part and behind the ear. The lower part of the
        # mother's tied hair funnels back toward her chignon.
        comb_x=1.2*np.tanh(2.6*side)+bias+curl*np.sin(2*np.pi*t+phase)
        comb_y=.56+.5*(1-np.maximum(0,np.cos(theta)))+.28*(y/(layer_end+1))
        if cast=='mother':comb_y-=.8*np.maximum(0,np.cos(theta))
        if cast=='father':comb_y-=.36*np.maximum(0,np.cos(theta))
        comb=unit(np.stack([comb_x,comb_y],axis=1))
        tensor=sample(flow,x,y);strength=np.linalg.norm(tensor,axis=1,keepdims=True)
        angle=.5*np.arctan2(tensor[:,1],tensor[:,0])
        direction=np.stack([np.cos(angle),np.sin(angle)],axis=1)
        reference=comb if previous is None else unit(.56*comb+.44*previous)
        direction*=np.where((direction*reference).sum(1,keepdims=True)<0,-1,1)
        direction=unit(.46*comb+.64*np.minimum(strength,1)*direction)
        previous=direction if previous is None else unit(.54*previous+.46*direction)
        # Convert chart-space flow to a fixed travel distance on the 3D scalp.
        next_xyz=sample(xyz,x+previous[:,0],y+previous[:,1])
        speed=np.maximum(.00045,np.linalg.norm(next_xyz-sample(xyz,x,y),axis=1))
        step=np.clip(span/((STEPS-1)*speed),.7,6)
        x+=previous[:,0]*step;y=np.clip(y+previous[:,1]*step,2,NY-3)
    x=np.stack(tracks_x,axis=1);y=np.stack(tracks_y,axis=1)
    limit=hairline[np.rint(x).astype(int)%NX]
    # Let the last few millimetres of a fringe fall over the forehead, without
    # sampling skin or drawing tufts across the eyes.
    permitted=np.maximum(0,limit-y)
    valid=(np.mean(permitted>0,axis=1)>.79)&(np.max(y-limit,axis=1)<7)
    x,y=x[valid],y[valid];limit=limit[valid]
    width,lift_i,phase=width[valid,None],lift_i[valid,None],phase[valid,None]
    base=sample(xyz,x,y);ns=unit(sample(normal,x,y));tangent=unit(np.gradient(base,axis=1))
    across=unit(np.cross(ns,tangent))
    f=np.linspace(0,1,STEPS)[None,:]
    # Asymmetric taper and a shallow curled cross-section. Both lateral edges
    # approach the underlying hair; only the narrow broken tip lifts clear.
    shape=.035+np.sin(np.pi*(.10+.90*f))**.62*(1-.25*f)
    wave=np.sin(np.pi*f)**1.12
    w=width*shape
    u=np.linspace(-1,1,ACROSS)[None,None,:]
    # Invert the local scalp basis so a lock receives pigment from the exact
    # patch beneath its lifted cross section. This retains the real part and
    # varied grain of the source even as the camera moves behind the actor.
    dx=sample(xyz,x+.5,y)-sample(xyz,x-.5,y)
    dy=sample(xyz,x,y+.5)-sample(xyz,x,y-.5)
    metric=np.stack([dx,dy],axis=-1)
    rhs=np.einsum('...ij,...i->...j',metric,across*w[:,:,None])
    gram=np.swapaxes(metric,-1,-2)@metric + np.eye(2)*1e-9
    step=np.linalg.solve(gram,rhs[...,None])[...,0].clip(-15,15)
    # Sink the ribbon boundaries into the actual curved scalp. A flat ribbon
    # floated at a tangent leaves a visible gap at the temples and crown.
    surface=sample(xyz,x[:,:,None]+u*step[:,:,0,None],y[:,:,None]+u*step[:,:,1,None])
    outer=unit(sample(normal,x[:,:,None]+u*step[:,:,0,None],y[:,:,None]+u*step[:,:,1,None]))
    ridge=np.maximum(0,1-u*u)**1.25
    volume=(lift_i*wave)[:,:,None]*ridge-.00058-.00060*(1-wave)[:,:,None]
    volume+=.00064*(f**2)[:,:,None]*ridge
    vertices=surface+outer*volume[...,None]
    geom=unit(np.cross(np.gradient(vertices,axis=1),np.gradient(vertices,axis=2)))
    orient=np.where((geom*outer).sum(axis=-1,keepdims=True)<0,-1,1)
    geom=unit(.26*geom*orient+.74*outer)
    image,cols,rows,tile_width,tile_height=fibre_atlas(rgb,x,y,step[:,:,0],step[:,:,1],limit)
    glb=GLB();glb.binary=bytearray(buf[start:]);glb.views=doc['bufferViews'];glb.accessors=doc['accessors']
    head=next(i for i,n in enumerate(doc['nodes']) if n.get('name')=='Head')
    head_origin=node_matrices(doc,buf,start)(head)[:3,3]
    veclen=len(vertices);idx=np.arange(veclen*STEPS*ACROSS).reshape(veclen,STEPS,ACROSS)
    a,b,c,d=idx[:,:-1,:-1],idx[:,1:,:-1],idx[:,1:,1:],idx[:,:-1,1:]
    inds=np.stack([a,b,c,a,c,d],axis=-1).ravel()
    tile=np.arange(veclen)[:,None,None]
    map_u=np.broadcast_to(((tile%cols)*tile_width+.5+(tile_width-1)*(u+1)/2)/(tile_width*cols),idx.shape)
    map_v=np.broadcast_to(((tile//cols)*tile_height+.5+(tile_height-1)*f[:,:,None])/(tile_height*rows),idx.shape)
    pos=vertices.reshape(-1,3)
    attr={'POSITION':glb.accessor(pos-head_origin,'<f4','VEC3',True),
          'NORMAL':glb.accessor(geom.reshape(-1,3),'<f4','VEC3'),
          'TEXCOORD_0':glb.accessor(np.stack([map_u,map_v],axis=-1).reshape(-1,2),'<f4','VEC2')}
    im=len(doc['images']);tex=len(doc['textures']);mat=len(doc['materials'])
    doc['images'].append({'name':'Tapered lock fibres','mimeType':'image/png','bufferView':glb.view(image)})
    doc['textures'].append({'source':im,'sampler':0})
    doc['materials'].append({'name':'Layered locks','doubleSided':False,'alphaMode':'MASK','alphaCutoff':.26,
          'pbrMetallicRoughness':{'baseColorTexture':{'index':tex},'metallicFactor':0,'roughnessFactor':.64}})
    flex=(span[valid,None,None,None]*f[:,:,None,None]**2)
    loft=ns[:,:,None,:]
    # A fourth morph eases these geometric ridges back below the cheaper scalp
    # between near and far LODs, preserving a continuous rendered silhouette.
    settle=-(volume+.003)[:,:,:,None]*loft
    def along_scalp(direction):
        axis=np.array(direction)
        return axis-(loft*axis).sum(axis=-1,keepdims=True)*loft
    # Sway follows the combed surface. Only the free tip can lift, so idle
    # springs cannot separate an entire fringe from the silhouette.
    targets=[flex*(.055*loft+along_scalp([0,.12,0])),
             flex*(.012*loft+along_scalp([.13,0,0])),
             flex*(.012*loft+along_scalp([0,0,.13])),settle]
    prim={'attributes':attr,'indices':glb.accessor(inds,'<u2','SCALAR'),'material':mat,
          'targets':[{'POSITION':glb.sparse_delta(np.broadcast_to(d,vertices.shape).reshape(-1,3))} for d in targets]}
    mesh=len(doc['meshes']);doc['meshes'].append({'name':'Layered locks','primitives':[prim],
             'extras':{'targetNames':['Float','Sway','Trail','Settle']},'weights':[0,0,0,0]})
    doc['nodes'][head].setdefault('children',[]).append(len(doc['nodes']))
    doc['nodes'].append({'name':'Layered locks','mesh':mesh})
    fit_fibres(glb,doc,cast,head_origin,vertices,geom,targets,sample(rgb,x,np.minimum(y,limit-2)))
    glb.binary.extend(b'\0'*(-len(glb.binary)%4))
    doc['buffers'][0]['byteLength']=len(glb.binary)
    desc=json.dumps(doc,separators=(',',':')).encode();desc+=b' '*(-len(desc)%4)
    result=struct.pack('<4sII',b'glTF',2,28+len(desc)+len(glb.binary))+struct.pack('<I4s',len(desc),b'JSON')+desc
    result+=struct.pack('<I4s',len(glb.binary),b'BIN\0')+glb.binary
    tmp=path.with_suffix('.groom.tmp');tmp.write_bytes(result);tmp.replace(path)
    return veclen


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('names',nargs='*')
    args=parser.parse_args()
    for name in args.names or CAST:
        print(name,build(name,args.directory/(name+'.glb')),flush=True)
