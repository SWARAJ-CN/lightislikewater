"""Fit the cranial vault, cheek planes and mandibular arch in bind space."""
import json
import struct

import numpy as np
from scipy.ndimage import gaussian_filter1d

from .face import FITS
from .profile_sculpt import accessor_array, node_matrices, read_glb
from .surfaces import between, CAST, load_views


# Ear canal in the side sheet, jaw angle lift, lower jaw taper, cheek fullness.
# The boys keep fuller buccal fat pads and gentler jaw angles than the adults.
FEATURES = {
    'toto': (778, .084, .066, .025),
    'joel': (785, .075, .070, .037),
    'mother': (771, .070, .047, .017),
    'father': (757, .055, .033, .013)
}


class HeadVolume:
    def __init__(self, cast):
        front, side, _ = load_views(cast)
        mx, _, _, eyes, _, _, chin = FITS[cast]
        ear, self.lift, self.taper, self.cheek = FEATURES[cast]
        scale = CAST[cast].height / front.height
        self.x = (mx - front.center) * scale
        self.chin = CAST[cast].height - (chin-front.top)*scale
        self.size = (chin-front.top)*scale
        self.eye_line = (chin-eyes)/(chin-front.top)
        origin = np.mean([np.mean(row[0]) for row in side.rows[int(.82*1024):int(.85*1024)]])
        self.ear_z = (origin-ear) * CAST[cast].height / side.height
        # A smooth envelope separates the forehead, temples and occiput,
        # including the different hair volumes of each actor.
        rows = np.array([[span[0][0],span[-1][1]] for span in front.rows])
        self.half_width = np.quantile(rows[:round((chin-front.top)/front.height*1024),1] -
                                      rows[:round((chin-front.top)/front.height*1024),0], .9)*.5*scale
        self.profile_front = gaussian_filter1d(np.array([row[0][0] for row in side.rows],dtype=float),2)
        self.profile_front = (origin-self.profile_front)*CAST[cast].height/side.height
        self.standing_height = CAST[cast].height

    def __call__(self, points):
        d = np.zeros_like(points)
        # t=0 at the chin, 1 at the top of the character's hair.
        t = (points[:,1]-self.chin)/self.size
        active = (t>-.27)&(t<1.02)
        if not active.any():
            return d
        p = points[active]
        t = t[active]
        x = (p[:,0]-self.x)/self.half_width
        z = (p[:,2]-self.ear_z)/self.size
        across = np.abs(x)
        side = between(across,.12,.78)
        # Recede behind the corner of the mouth up to the hinge below the ear.
        # The inferior border rises toward the ramus instead of sweeping a
        # single horizontal chin section around the back of the neck.
        hinge = between(z,-.27,-.01)*(1-between(z,.23,.51))
        mandible = np.exp(-((t-.065)/.166)**2)*hinge
        lower_face = np.exp(-((t-.14)/.153)**2)*between(z,-.08,.18)
        dy = .65 * self.lift * mandible * (.12+.88*side)
        dx = -.34 * self.taper * lower_face * side
        # Cheek apex below and lateral to the orbit falls away into a softer
        # submalar plane, preserving the mouth corners and eyelid seal.
        cheek = np.exp(-((t-self.eye_line+.135)/.125)**2 - ((z-.27)/.16)**2)
        dx += .40*self.cheek*cheek*side
        dz = .012*cheek*side
        # Seat the throat under the jaw and broaden the neck just behind the
        # angle. Blend to zero before the garment or scarf.
        throat = np.exp(-((t+.065)/.107)**2)*between(z,.025,.18)*(1-between(z,.30,.48))
        dx += .040*throat*side
        dz += .033*throat
        # The frontal photo includes both ears and hair. Its transverse span
        # should occur behind the temples, rather than at every depth of the
        # section. Leave the coiffure's lengths and the mother's bun intact.
        temple = np.exp(-((t-.64)/.19)**2)*between(z,.015,.26)
        dx -= .046*temple*side
        occiput = np.exp(-((t-.59)/.23)**2)*(1-between(z,-.30,-.09))
        dz -= .019*occiput
        # Roll the lateral and anterior quadrants into a rounded crown, retaining
        # the actor's highest point and the shape of their part.
        dome = between(t,.59,.91)*(1-between(t,.94,1.01))
        dy -= dome*(.040*x*x+.024*between(z,.13,.47))
        dx -= .021*dome*side
        # Lips, lids, nose and central chin have already been registered against
        # close-up references. Retain that sagittal outline exactly.
        front = np.interp((1-p[:,1]/self.standing_height)*1023,
                          np.arange(1024),self.profile_front)
        face = (1-between(across,.15,.31))*between((p[:,2]-front)/self.size,-.16,-.055)
        protect = (1-face*(1-between(t,.50,.67))) * between(t,-.27,-.17)
        d[active] = (np.stack([np.sign(x)*dx,dy,dz],axis=1)*
                     self.size*protect[:,None])
        return d


def refine_head(cast, path):
    """Apply one smooth volume field to the skin, eye/lip surfaces and sprung groom."""
    buf, doc, start = read_glb(path)
    extras = doc['asset'].setdefault('extras',{})
    if extras.get('cranialVolumeFit') == 1:
        return
    warp = HeadVolume(cast)
    deform_surfaces(doc, buf, start, warp)
    extras['cranialVolumeFit'] = 1
    header = json.dumps(doc,separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    binary = buf[start:]
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(header)+len(binary))+
                     struct.pack('<I4s',len(header),b'JSON')+header+
                     struct.pack('<I4s',len(binary),b'BIN\0')+binary)


def deform_surfaces(doc, buf, start, warp, skip=()):
    world = node_matrices(doc,buf,start)

    def write(index, offset, data):
        data = np.asarray(data,dtype='<f4')
        buf[offset:offset+data.nbytes] = data.tobytes()
        acc = doc['accessors'][index]
        if 'min' in acc:
            lo,hi = data.min(axis=0), data.max(axis=0)
            if 'sparse' in acc:
                lo,hi = np.minimum(lo,0), np.maximum(hi,0)
            acc.update(min=lo.tolist(),max=hi.tolist())

    for index,node in enumerate(doc['nodes']):
        if 'mesh' not in node or node.get('name') in ('Fitted leather shoes', *skip):
            continue
        transform = np.eye(4) if 'skin' in node else world(index)
        linear = transform[:3,:3]
        inverse = np.linalg.inv(linear)
        origin = transform[:3,3]
        for prim in doc['meshes'][node['mesh']]['primitives']:
            attr = prim['attributes']
            xyz, pos_offset = accessor_array(buf,doc,start,attr['POSITION'])
            normals, norm_offset = accessor_array(buf,doc,start,attr['NORMAL'])
            p = xyz@linear.T+origin
            delta = warp(p)
            moved = np.any(delta!=0,axis=1)
            if not moved.any():
                continue
            write(attr['POSITION'],pos_offset,xyz+delta@inverse.T)
            # Inverse-transpose transport keeps UV seams smooth and highlights
            # continuous under the same deformation applied to the geometry.
            q = p[moved]
            eps = .00012
            grad = np.stack([(warp(q+axis)-warp(q-axis))/(2*eps)
                             for axis in np.eye(3)*eps],axis=-1)
            n = normals[moved]@inverse
            n = np.linalg.solve(np.swapaxes(np.eye(3)+grad,-1,-2),n[:,:,None])[:,:,0]@linear
            normals[moved] = n/np.maximum(1e-10,np.linalg.norm(n,axis=1,keepdims=True))
            write(attr['NORMAL'],norm_offset,normals)
            # Transport each animated endpoint along with its rest point. Roots
            # with zero delta remain exactly fixed through every groom morph.
            for target in prim.get('targets',[]):
                idx = target['POSITION']
                acc = doc['accessors'][idx]
                if 'sparse' in acc:
                    sparse = acc['sparse']
                    def offset(part):
                        return start+doc['bufferViews'][part['bufferView']]['byteOffset']+part.get('byteOffset',0)
                    indices = sparse['indices']
                    dtype = {5121:'u1',5123:'<u2',5125:'<u4'}[indices['componentType']]
                    ids = np.frombuffer(buf,dtype,sparse['count'],offset(indices))
                    off = offset(sparse['values'])
                    motion = np.frombuffer(buf,'<f4',3*sparse['count'],off).reshape(-1,3)
                elif 'bufferView' in acc:
                    ids = slice(None)
                    motion,off = accessor_array(buf,doc,start,idx)
                else:
                    continue
                endpoint = p[ids]+motion@linear.T
                write(idx,off,motion+(warp(endpoint)-delta[ids])@inverse.T)
