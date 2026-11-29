"""Lay fine, sprung wisps along fitted lock edges, in the head bone's space."""
import numpy as np
from .head_detail import unit


def fit_fibres(glb, doc, cast, origin, locks, normals, motions, pigments):
    # The larger locks carry the mass. Individual fibres part at different
    # points along them and lift clear only in the final few millimetres.
    rng = np.random.default_rng(3471 + sum(map(ord, cast)))
    count = len(locks)
    ids = np.concatenate([np.arange(count), rng.choice(count, count//2, replace=False)])
    n, stations, lanes = len(ids), locks.shape[1], locks.shape[2]
    t = np.linspace(0, 1, 9)[None, :]
    along = (stations-1) * t * rng.uniform(.77, 1, (n,1))
    i0 = along.astype(int)
    i1 = np.minimum(i0+1, stations-1)
    phase = rng.uniform(0, 2*np.pi, (n,1))
    side = rng.choice([-1,1], (n,1))
    cross = np.clip(.5 + side * (.24+.13*np.sin(t*3+phase)+.09*t), .04,.96)*(lanes-1)
    j0 = cross.astype(int)
    j1 = np.minimum(j0+1, lanes-1)
    def interp(field):
        field = np.broadcast_to(field, locks.shape)
        a = field[ids[:,None],i0,j0]
        b = field[ids[:,None],i0,j1]
        c = field[ids[:,None],i1,j0]
        d = field[ids[:,None],i1,j1]
        mix = (cross-j0)[...,None]
        root = a+(b-a)*mix
        tip = c+(d-c)*mix
        return root+(tip-root)*(along-i0)[...,None]

    center = interp(locks)
    outward = unit(interp(normals))
    tangent = unit(np.gradient(center,axis=1))
    across = unit(np.cross(outward,tangent))
    free = np.maximum((t-.56)/.44,0)**2
    # Roots lie inside the lock. Tips vary in length, lift and curl.
    center += outward * (-.00035 + .00043*t + rng.uniform(.0007,.0022,(n,1))*free)[...,None]
    center += tangent * (rng.uniform(.0007,.0035,(n,1))*free)[...,None]
    center += across * (rng.uniform(-.0014,.0014,(n,1))*free)[...,None]
    width = rng.uniform(.00016,.00043,(n,1)) * (.24+.76*np.sin(np.pi*(.10+.90*t))**.7)
    positions = np.stack([center-across*width[...,None], center, center+across*width[...,None]],axis=2)
    shading = unit(np.stack([outward-.16*across,outward,outward+.16*across],axis=2))
    color = np.clip(interp(pigments[:,:,None,:])/255,0,1)
    linear = np.where(color<=.04045,color/12.92,((color+.055)/1.055)**2.4)
    linear *= rng.uniform(.82,1.17,(n,1,1))
    rgba = np.full((*positions.shape[:3],4),255,dtype='B')
    rgba[...,:3] = np.rint(255*np.clip(linear[:,:,None,:],0,1))
    uv = np.stack(np.meshgrid([0,.5,1], t[0]),axis=-1)
    idx = np.arange(n*9*3).reshape(n,9,3)
    a,b,c,d = idx[:,:-1,:-1],idx[:,1:,:-1],idx[:,1:,1:],idx[:,:-1,1:]
    faces = np.stack([a,b,c,a,c,d],axis=-1).ravel()
    prim = next(m for m in doc['meshes'] if m['name']=='Combed hair')['primitives'][0]
    # Replace the accessor descriptions in place; the final compactor drops
    # the superseded buffer views along with their unused original curve data.
    def replace(index, appended):
        assert appended == len(glb.accessors)-1
        glb.accessors[index] = glb.accessors.pop()
    attr = prim['attributes']
    replace(attr['POSITION'],glb.accessor((positions-origin).reshape(-1,3),'<f4','VEC3',True))
    replace(attr['NORMAL'],glb.accessor(shading.reshape(-1,3),'<f4','VEC3'))
    replace(attr['COLOR_0'],glb.accessor(rgba.reshape(-1,4),'u1','VEC4',normalized=True))
    replace(attr['TEXCOORD_0'],glb.accessor(np.tile(uv.reshape(-1,2),(n,1)),'<f4','VEC2'))
    replace(prim['indices'],glb.accessor(faces,'<u2','SCALAR'))
    for slot, field in zip(prim['targets'],motions[:3]):
        delta = np.repeat(interp(field)[:,:,None,:],3,axis=2)
        replace(slot['POSITION'],glb.sparse_delta(delta.reshape(-1,3)))
