"""Register the finished GLB's facial silhouette to its actor's profile photograph.

Use after export so the skin, eyelids, corneas, lips and hair receive the same
continuous deformation. Coordinates in the fit are fractions of standing height.
"""
import argparse
import json
import struct
from pathlib import Path

import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix

from .face import FITS
from .scarf import neckerchief
from .surfaces import CAST, between, load_views
from .profile_sculpt import accessor_array, node_matrices, read_glb

# Correspondences to FITS' forehead, pupil, nose tip, mouth seam and chin bottom.
SIDE = {
    'toto': (63, 92, 110, 131, 158),
    'joel': (66, 103, 124, 146, 179),
    'mother': (49, 83, 102, 121, 148),
    'father': (41, 80, 99, 116, 143),
}


def outline(points, triangles, y_samples):
    """Furthest point of the head at each exact height, between mesh vertices."""
    tri = triangles[points[triangles,1].min(axis=1) > y_samples.min()-.018]
    edges = np.unique(np.sort(np.concatenate([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]),axis=1),axis=0)
    p,q = points[edges[:,0]],points[edges[:,1]]
    result = np.full(len(y_samples), np.nan)
    for i,y in enumerate(y_samples):
        cut = ((p[:,1] <= y) != (q[:,1] <= y))
        if cut.any():
            a,b = p[cut],q[cut]
            result[i] = np.max(a[:,2]+(b[:,2]-a[:,2])*(y-a[:,1])/(b[:,1]-a[:,1]))
    valid = np.isfinite(result)
    return np.interp(np.arange(len(result)),np.flatnonzero(valid),result[valid])


def skin_surface(points, axes, depth, query):
    projected = points[:,axes]
    fitted = LinearNDInterpolator(projected,depth)(query)
    missing = ~np.isfinite(fitted)
    if missing.any():
        _,nearest = cKDTree(projected).query(query[missing])
        fitted[missing] = depth[nearest]
    return fitted


def surface_normals(points, triangles):
    a,b,c = points[triangles].transpose(1,0,2)
    normal = np.cross(b-a,c-a)
    accum = np.zeros_like(points)
    for column in triangles.T:
        np.add.at(accum,column,normal)
    return accum / np.maximum(np.linalg.norm(accum,axis=1,keepdims=True),1e-12)


def soften_planes(points,triangles,weight,height):
    """Relax the temple and underside of the jaw across duplicate UV-seam vertices."""
    welded,reverse=np.unique(points,axis=0,return_inverse=True)
    tri=reverse[triangles]
    edges=np.unique(np.sort(np.vstack([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]),axis=1),axis=0)
    a,b=np.vstack([edges,edges[:,::-1]]).T
    degree=np.bincount(a,minlength=len(welded)).clip(1)
    mean=csr_matrix((1/degree[a],(a,b)),shape=(len(welded),len(welded)))
    blend=np.zeros(len(welded))
    np.maximum.at(blend,reverse,weight)
    p=welded.copy()
    for _ in range(4):
        for factor in (.58,-.23):
            p+=factor*blend[:,None]*(mean@p-p)
    delta=p-welded
    limit=.0028/height
    p=welded+delta*np.minimum(1,limit/np.maximum(np.linalg.norm(delta,axis=1,keepdims=True),1e-9))
    normals=surface_normals(p,tri)
    for _ in range(3):
        normals=.38*normals+.62*(mean@normals)
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-9)
    return p[reverse],normals[reverse]


def register(path, name, write=False):
    buf,doc,start = read_glb(path)
    if doc['asset'].get('extras',{}).get('costumeProfileFit') == 1:
        return None
    def read(i):
        return accessor_array(buf,doc,start,i)[0]
    def store(i,value):
        acc=doc['accessors'][i]
        _,off=accessor_array(buf,doc,start,i)
        data=np.asarray(value,dtype='<f4')
        buf[off:off+data.nbytes]=data.tobytes()
        if 'min' in acc:
            acc.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())

    front,side,_ = load_views(name)
    height = CAST[name].height
    mx,_,forehead,eye,nose,mouth,chin = FITS[name]
    src = np.array([front.top,forehead,eye,nose,mouth,chin,chin+22])
    dst = np.array([side.top,*SIDE[name],SIDE[name][-1]+22])
    levels = np.arange(forehead-12,chin+23,.45)
    measured_y = np.interp(levels,src,dst)
    origin=np.mean([np.mean(row[0]) for row in side.rows[int(.82*len(side.rows)):int(.85*len(side.rows))]])
    lateral_contour = np.array([row[0][0] for row in side.rows])
    target=(origin-np.interp((measured_y-side.top)/side.height,np.linspace(0,1,len(side.rows)),
                              gaussian_filter1d(lateral_contour.astype(float),1.15)))/side.height
    body = next(m['primitives'][0] for m in doc['meshes'] if m['name']==name.title())
    skin=read(body['attributes']['POSITION']).astype(float)/height
    triangles=read(body['indices']).reshape(-1,3)
    rows=1-(levels-front.top)/front.height
    before=outline(skin,triangles,rows)
    # The photographic outline makes a sharp turn underneath the jaw. Round
    # that turn over a few millimetres so a coarse mesh doesn't form a shelf.
    raw=target-before
    mandible=between(levels,mouth+2,chin-6)
    offsets=(1-mandible)*gaussian_filter1d(raw,2.1)+mandible*.84*gaussian_filter1d(raw,5.5)
    taper=between(levels,forehead-10,eye-12)*(1-between(levels,chin+9,chin+20))
    offsets=np.clip(offsets,-.024,.028)*taper
    # Each plane needs a different width: the tip occupies only the midline,
    # while a projecting chin sweeps back into the mandibular body on both sides.
    widths=[.048,.037,.015,.031,.052,.050]
    cloth_shift = neckerchief(name,front,side,CAST[name])
    def shift(p):
        y=front.top+(1-p[:,1])*front.height
        x=p[:,0]-(mx-front.center)/front.height
        width=np.interp(y,[forehead,eye,nose,mouth,chin,chin+18],widths)
        lateral=np.exp(-np.minimum(abs(x/width),5)**2)
        return np.interp(y,levels,offsets,left=0,right=0)*lateral*between(p[:,2],.000,.027) + cloth_shift(p)
    posed=skin.copy()
    posed[:,2]+=shift(skin)
    # The base isosurface has a narrow join where its face patch meets the
    # temple and a thin row of triangles at the steep submental turn.
    # Keep relaxation away from the inner eye, lips and sagittal nose.
    py=front.top+(1-posed[:,1])*front.height
    lx=np.abs(posed[:,0]-(mx-front.center)/front.height)
    cheek=between(lx,.020,.035)*(1-between(lx,.060,.074))
    cheek*=between(py,forehead+4,eye-6)*(1-between(py,mouth-1,mouth+14))
    under_jaw=between(py,chin-15,chin-4)*(1-between(py,chin+10,chin+21))
    relax=np.maximum(cheek,under_jaw)*between(posed[:,2],-.003,.028)
    posed,plane_normals=soften_planes(posed,triangles,relax,height)
    actual=outline(posed,triangles,rows)
    # Visible side of the cranium, before the separately sculpted pinna.
    head=posed[posed[:,1]>1-(chin-front.top+8)/front.height]
    world=node_matrices(doc,buf,start)
    for node_index,node in enumerate(doc['nodes']):
        if 'mesh' not in node: continue
        prim=doc['meshes'][node['mesh']]['primitives'][0]
        attr=prim['attributes']
        local=read(attr['POSITION']).astype(float)
        transform=np.eye(4) if 'skin' in node else world(node_index)
        linear=transform[:3,:3]
        points=(local@linear.T+transform[:3,3])/height
        new=points.copy()
        new[:,2]+=shift(points)
        normals=read(attr['NORMAL']).astype(float)
        if node['name']=='Ear cartilage':
            # The source photo contains the ear; seat its sculpted counterpart
            # in the actual temple surface, with a continuous rim and lobule.
            # The ear chart has 22 radial rings, with 65 samples per ring.
            for sign in (-1,1):
                chosen=points[:,0]*sign>0
                scalp=head[head[:,0]*sign>.012]
                base=skin_surface(scalp,(1,2),sign*scalp[:,0],points[chosen][:,[1,2]])
                t=np.linspace(0,2*np.pi,65)[None,:]
                radius=np.linspace(.01,1,22)[:,None]
                u,v=radius*np.cos(t),radius*np.sin(t)
                helix=np.exp(-((radius-.77)/.115)**2)
                antihelix=np.exp(-((u+.21-.24*v)/.16)**2-((v-.02)/.62)**4)
                tragus=np.exp(-((u-.46)/.20)**2-((v+.07)/.25)**2)
                relief=(.001+.0036*helix+.0018*antihelix+.0018*tragus-.0018*between(radius,.83,1))
                new[chosen,0]=sign*(base+relief.ravel())
            tri=read(prim['indices']).reshape(-1,3)
            geometric=surface_normals(new,tri)
            # Radial seam vertices at 0 and 2pi should share a normal.
            geometric=geometric.reshape(-1,22,65,3)
            seam=geometric[:,:,0]+geometric[:,:,-1]
            seam/=np.maximum(np.linalg.norm(seam,axis=-1,keepdims=True),1e-12)
            geometric[:,:,0]=geometric[:,:,-1]=seam
            normals=geometric.reshape(-1,3)@linear
        else:
            # Transform the existing smooth normals by this field's Jacobian.
            step=.00018
            basis=np.eye(3)*step
            gradient=np.stack([(shift(points+d)-shift(points-d))/(2*step) for d in basis],axis=-1)
            normal_world=normals@np.linalg.inv(linear)
            normal_world-=gradient*normal_world[:,2:3]/np.maximum(1+gradient[:,2:3],.25)
            normals=normal_world@linear
            if prim is body:
                new=posed
                normals=normals*(1-relax[:,None])+plane_normals*relax[:,None]
        normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
        store(attr['NORMAL'],normals)
        store(attr['POSITION'],(new*height-transform[:3,3])@np.linalg.inv(linear).T)
        for target_attr in prim.get('targets',[]):
            i=target_attr['POSITION']
            acc=doc['accessors'][i]
            if 'sparse' in acc:
                sparse=acc['sparse']
                def sparse_offset(part):
                    view=doc['bufferViews'][part['bufferView']]
                    return start+view['byteOffset']+part.get('byteOffset',0)
                indices=sparse['indices']
                dtype={5121:'u1',5123:'<u2',5125:'<u4'}[indices['componentType']]
                selected=np.frombuffer(buf,dtype,count=sparse['count'],offset=sparse_offset(indices))
                off=sparse_offset(sparse['values'])
                delta=np.frombuffer(buf,'<f4',3*sparse['count'],off).reshape(-1,3)
            elif 'bufferView' in acc:
                selected=slice(None)
                delta,off=accessor_array(buf,doc,start,i)
            else:
                continue
            rest=points[selected]
            moving=rest+delta@linear.T/height
            relative=delta.copy()
            depth=shift(moving)-shift(rest)
            relative+=depth[:,None]*height*np.linalg.inv(linear)[:,2]
            relative=relative.astype('<f4')
            buf[off:off+relative.nbytes]=relative.tobytes()
            acc['min']=np.minimum(0,relative.min(axis=0)).tolist()
            acc['max']=np.maximum(0,relative.max(axis=0)).tolist()
    face=(levels>=eye)&(levels<=chin)
    metrics=np.array([np.mean(abs(before[face]-target[face])),np.mean(abs(actual[face]-target[face]))])*height*1000
    if write:
        doc['asset'].setdefault('extras',{})['costumeProfileFit']=1
        header=json.dumps(doc,separators=(',',':')).encode()
        header+=b' '*(-len(header)%4)
        binary=buf[start:]
        path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(binary))+
                         struct.pack('<I4s',len(header),b'JSON')+header+
                         struct.pack('<I4s',len(binary),b'BIN\0')+binary)
    return metrics


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path,help='Directory containing the four unregistered GLBs')
    parser.add_argument('--apply',action='store_true',help='Write updated meshes; default measures only')
    args=parser.parse_args()
    for name in CAST:
        result=register(args.directory/(name+'.glb'),name,args.apply)
        print(name, 'already fitted' if result is None else 'mean profile error %.2f → %.2f mm'%tuple(result))
