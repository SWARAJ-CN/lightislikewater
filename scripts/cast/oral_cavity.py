"""Open each actor's lip seam and stitch the oral lining into the speech morphs."""
import numpy as np
from scipy import ndimage
from scipy.interpolate import PchipInterpolator

from .geometry import jpeg
from .portrait_fit import Fit
from .profile_sculpt import accessor_array, node_mesh_index, read_glb
from .surfaces import between
from .texture_views import texture_view, write_views


def unit(vectors):
    return vectors/np.maximum(np.linalg.norm(vectors,axis=-1,keepdims=True),1e-12)


def seam_curve(fit):
    # The fitted corners and inner vermilion constrain the search. Follow the
    # shadow of contact itself rather than the coloured outer border of a lip.
    line = fit.lm[[61,80,81,82,13,312,311,310,291]]
    x = np.linspace(line[0,0],line[-1,0],129)
    y = PchipInterpolator(line[:,0],line[:,1])(x)
    offsets = np.linspace(-3.5,3.5,29)[:,None]
    ys = y+offsets
    rgb = fit.lateral.face@np.array([.3,.58,.12])
    value = ndimage.map_coordinates(rgb,[ys,np.broadcast_to(x,ys.shape)],order=1)+.36*offsets**2
    seam = ndimage.gaussian_filter1d(ys[value.argmin(0),np.arange(len(x))],3)
    return x,seam


def split_at_seam(pos,faces,fit):
    xs,ys = seam_curve(fit)
    x,y = fit.image_xy(pos)
    side = y-np.interp(x,xs,ys)
    depth = np.min(pos[faces,2],axis=1)
    crossing = ((side[faces].min(1)<0)&(side[faces].max(1)>=0)&(depth>fit.ear_depth+.043)&
                (x[faces].max(1)>xs[0]-9)&(x[faces].min(1)<xs[-1]+9))
    new_faces = list(map(tuple,faces[~crossing]))
    edges = {}

    def intersection(a,b,lower):
        key = tuple(sorted((a,b)))
        if key not in edges:
            i,j = key
            factor = side[i]/(side[i]-side[j])
            edges[key] = (len(edges),factor)
        return len(pos)+2*edges[key][0]+int(lower)

    for face in faces[crossing]:
        for lower in (False,True):
            inside = (side[face]>=0) == lower
            polygon = []
            for i in range(3):
                j = (i+1)%3
                if inside[i]:
                    polygon.append(face[i])
                if inside[i] != inside[j]:
                    polygon.append(intersection(face[i],face[j],lower))
            for j in range(1,len(polygon)-1):
                new_faces.append((polygon[0],polygon[j],polygon[j+1]))
    pairs = np.array(list(edges))
    factors = np.array([factor for _,factor in edges.values()])
    return xs,ys,np.asarray(new_faces),pairs,factors


def inner_color():
    # Incisal scallops and individually rounded embrasures prevent a white
    # ruler across the opening. Light falls off inside both commissures.
    u,v = np.meshgrid(np.linspace(-1,1,160),np.linspace(0,1,64))
    rgb = np.zeros((*u.shape,3))+[47,19,21]
    fade = np.clip(1-np.abs(u)**1.7,0,1)
    tooth = np.abs(np.sin((u+.004)*np.pi*3.4))**16
    edge = .248-.074*np.abs(u)**1.5-.036*tooth
    teeth = between(v,.060,.109)*(1-between(v,edge-.014,edge+.014))*fade**1.4
    tongue = between(v,.58,.89)*(1-between(v,.91,.99))*fade**1.6
    for shade,weight in [([158,144,124],teeth),([112,57,56],tongue)]:
        rgb = rgb*(1-weight[:,:,None])+np.array(shade)*weight[:,:,None]
    return jpeg(rgb,95)


def fit_oral_cavity(name,path):
    buf,doc,start = read_glb(path)
    meta = doc['asset'].setdefault('extras',{})
    if meta.get('oralCavityFit') == 1:
        return
    body = doc['meshes'][node_mesh_index(doc,name.title())]['primitives'][0]
    oral = doc['meshes'][node_mesh_index(doc,'OralAperture')]['primitives'][0]
    fit = Fit(name)
    changes = {}
    def read(index):
        return accessor_array(buf,doc,start,index)[0]
    def put(index,values):
        acc = doc['accessors'][index]
        if acc['type']=='SCALAR':
            values = values.reshape(-1)
        data = np.asarray(values,dtype={5126:'<f4',5123:'<u2',5121:'u1'}[acc['componentType']])
        changes[acc['bufferView']] = data.tobytes()
        acc['count'] = len(data)
        if 'min' in acc:
            acc.update(min=np.atleast_1d(data.min(0)).tolist(),max=np.atleast_1d(data.max(0)).tolist())
    def get_morph(index):
        acc = doc['accessors'][index]
        dense = read(index) if 'bufferView' in acc else np.zeros((acc['count'],3),dtype='f4')
        if 'sparse' in acc:
            sp = acc['sparse']
            def part(slot,dtype):
                vp = sp[slot]
                off = start+doc['bufferViews'][vp['bufferView']]['byteOffset']+vp.get('byteOffset',0)
                return np.frombuffer(buf,dtype,sp['count']*(3 if slot=='values' else 1),off)
            ids = part('indices',{5123:'<u2',5125:'<u4',5121:'u1'}[sp['indices']['componentType']])
            dense[ids] = part('values','<f4').reshape(-1,3)
        return dense
    def set_morph(index,data):
        acc = doc['accessors'][index]
        # Rewrite as a sparse delta, retaining any dense base read above.
        acc.pop('bufferView',None)
        acc.pop('byteOffset',None)
        ids = np.flatnonzero(np.any(data!=0,axis=1))
        acc.update(count=len(data), min=np.minimum(0,data.min(0)).tolist(),max=np.maximum(0,data.max(0)).tolist())
        if not len(ids):
            acc.pop('sparse',None)
            return
        if 'sparse' not in acc:
            def fresh():
                doc['bufferViews'].append({'buffer':0,'byteOffset':0,'byteLength':0})
                return len(doc['bufferViews'])-1
            acc['sparse'] = {'indices':{'bufferView':fresh(),'componentType':5123},'values':{'bufferView':fresh()}}
        sp = acc['sparse']
        sp['count'] = len(ids)
        sp['indices'].pop('byteOffset',None)
        sp['values'].pop('byteOffset',None)
        sp['indices']['componentType'] = 5125 if ids[-1]>65535 else 5123
        changes[sp['indices']['bufferView']] = ids.astype('<u4' if ids[-1]>65535 else '<u2').tobytes()
        changes[sp['values']['bufferView']] = np.asarray(data[ids],'<f4').tobytes()

    attr = {key:read(index) for key,index in body['attributes'].items()}
    pos = attr['POSITION']
    xs,ys,faces,pairs,fraction = split_at_seam(pos,read(body['indices']).reshape(-1,3),fit)
    def split(field):
        a,b = field[pairs[:,0]],field[pairs[:,1]]
        return a+(b-a)*fraction[:,None]
    add = {k:split(v) for k,v in attr.items() if k not in ('JOINTS_0','WEIGHTS_0')}
    add['NORMAL'] = unit(add['NORMAL'])
    # Every cut edge belongs fully to the head bone. Keep the actual binding,
    # including the unweighted slots, instead of interpolating joint numbers.
    for edge in pairs:
        weights = attr['WEIGHTS_0'][edge]
        joints = attr['JOINTS_0'][edge]
        if not np.all(weights[:,0]==255) or joints[0,0]!=joints[1,0]:
            raise ValueError('Lip seam crosses more than one bone')
    for k in ('JOINTS_0','WEIGHTS_0'):
        add[k] = attr[k][pairs[:,0]]
    for k,record in attr.items():
        put(body['attributes'][k],np.vstack([record,np.repeat(add[k],2,axis=0)]))
    put(body['indices'],faces)

    # The mouth's two boundaries are the very same vertices as the cut.
    # Keep the last sealed vertex outside each painted corner for a stitched
    # commissure, then progressively open the lips within that interval.
    edgepos = add['POSITION']
    order = np.argsort(edgepos[:,0])
    xx = fit.image_xy(edgepos[order])[0]
    left = max(0,np.searchsorted(xx,xs[0])-1)
    right = min(len(xx),np.searchsorted(xx,xs[-1])+1)
    cols = order[left:right]
    center,half = (xs[0]+xs[-1])*.5,(xs[-1]-xs[0])*.5
    def mouth_width(xx):
        u = (xx-center)/half
        return np.maximum(0,1-u*u)**.82
    x,y = fit.image_xy(pos)
    dy = (y-np.interp(x,xs,ys))*fit.scale
    arch = mouth_width(x)
    nearby = np.exp(-(dy/.0048)**2)*between(pos[:,2]-fit.ear_depth,.041,.064)
    # Joel's shorter lip has a long oblique triangle at the right corner.
    # Ease that commissure over a wider arc to retain its winding when the
    # jaw opens and the lips round together.
    corner = .57 if name=='joel' else .23
    nearby *= between(arch,0,corner)
    full = min(.0124,max(.0080,2*half*fit.scale*.222))
    def jaw(d,arch,lower,gain):
        target = np.stack([d[:,0],full*arch*np.where(lower,-.83,.17),
                           -full*arch*np.where(lower,.20,.06)],axis=1)
        return d+gain[:,None]*(target-d)

    # Different rows of the bowl carry the upper wet lip, recessed teeth,
    # palate shadow, tongue and lower wet lip. Both rims are watertight.
    rows = np.array([0.,.07,.13,.23,.32,.49,.68,.84,.94,1.])
    inset = np.array([0.,.0014,.0038,.0043,.0082,.011,.009,.0052,.0016,0.])
    edge_arch = mouth_width(fit.image_xy(edgepos)[0])
    recession = inset[None,:]*edge_arch[cols,None]**.65
    base = np.repeat(edgepos[cols,None,:],len(rows),axis=1)
    base[:,:,2] -= recession
    grid = np.arange(base.shape[0]*len(rows)).reshape(-1,len(rows))
    a,b,c,d = grid[:-1,:-1],grid[1:,:-1],grid[1:,1:],grid[:-1,1:]
    # At the two sealed corners a radial column collapses to one point.
    # Use a fan there, so the buffer contains only faces of nonzero area.
    shell_faces = np.stack([a,d,b,b,d,c],axis=-1).reshape(-1,3)
    rest_faces = base.reshape(-1,3)[shell_faces]
    area = np.cross(rest_faces[:,1]-rest_faces[:,0],rest_faces[:,2]-rest_faces[:,0])
    put(oral['indices'],shell_faces[np.linalg.norm(area,axis=1)>1e-15])
    put(oral['attributes']['POSITION'],base.reshape(-1,3))
    u = np.clip((fit.image_xy(edgepos[cols])[0]-xs[0])/(xs[-1]-xs[0]),0,1)
    uv = np.stack(np.broadcast_arrays(u[:,None],rows[None,:]),axis=-1)
    put(oral['attributes']['TEXCOORD_0'],uv.reshape(-1,2))
    for k in ('JOINTS_0','WEIGHTS_0'):
        put(oral['attributes'][k],np.repeat(add[k][cols],len(rows),axis=0))

    for i,(skin_shape,inner_shape) in enumerate(zip(body['targets'],oral['targets'])):
        delta = get_morph(skin_shape['POSITION'])
        boundary = split(delta)
        if i==0:
            upper = jaw(boundary,edge_arch,False,between(edge_arch,0,corner))
            lower = jaw(boundary,edge_arch,True,between(edge_arch,0,corner))
            delta = jaw(delta,arch,dy>0,nearby)
        else:
            upper,lower = boundary,boundary
        appended = np.stack([upper,lower],axis=1).reshape(-1,3)
        set_morph(skin_shape['POSITION'],np.vstack([delta,appended]).astype('f4'))
        inside = upper[cols,None,:]+(lower-upper)[cols,None,:]*rows[None,:,None]
        set_morph(inner_shape['POSITION'],inside.reshape(-1,3).astype('f4'))
        if i==0:
            opened = base+inside
            n = np.cross(np.gradient(opened,axis=1),np.gradient(opened,axis=0))
            # The sealed terminal corners share the neighbouring column normal.
            n[0],n[-1] = n[1],n[-2]
            put(oral['attributes']['NORMAL'],unit(n).reshape(-1,3))
    material = doc['materials'][oral['material']]['pbrMetallicRoughness']
    changes[texture_view(doc,material['baseColorTexture'])] = inner_color()
    meta['oralCavityFit'] = 1
    write_views(path,buf,doc,start,changes)
