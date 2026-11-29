"""Write portable glTF 2.0 with embedded material maps, a skin and animation tracks."""
import json
import struct
from pathlib import Path
import numpy as np
from .head_detail import add_head_detail
from .hands import fit_hands, add_digits
from .motion import BodyMotion
from .eyes import build_eyes
from .expression import Expression, SHAPES, oral_texture
from .eyelids import build_lids, lid_texture

class GLB:
    def __init__(self):
        self.binary=bytearray();self.views=[];self.accessors=[]

    def view(self,blob):
        self.binary.extend(b'\0'*(-len(self.binary)%4))
        self.views.append({'buffer':0,'byteOffset':len(self.binary),'byteLength':len(blob)})
        self.binary.extend(blob)
        return len(self.views)-1

    def accessor(self,data,dtype,kind,limits=False,normalized=False):
        array=np.asarray(data,dtype=dtype)
        types={'<f4':5126,'<u4':5125,'<u2':5123,'u1':5121}
        acc={'bufferView':self.view(array.tobytes()),'componentType':types[dtype],'count':len(array),'type':kind}
        if limits:
            acc.update(min=np.atleast_1d(array.min(axis=0)).tolist(),max=np.atleast_1d(array.max(axis=0)).tolist())
        if normalized:acc['normalized']=True
        self.accessors.append(acc)
        return len(self.accessors)-1

    def sparse_delta(self,values):
        values=np.array(values,dtype='<f4')
        keep=np.flatnonzero(np.max(abs(values),axis=1)>1e-6)
        acc={'componentType':5126,'count':len(values),'type':'VEC3',
             'min':np.minimum(0,values.min(axis=0)).tolist(),'max':np.maximum(0,values.max(axis=0)).tolist()}
        if len(keep):
            acc['sparse']={'count':len(keep),'indices':{'bufferView':self.view(keep.astype('<u2').tobytes()),'componentType':5123},
                         'values':{'bufferView':self.view(values[keep].tobytes())}}
        self.accessors.append(acc)
        return len(self.accessors)-1

    def save(self,path,model):
        notice={'attribution':'Facial relief incorporates modified canonical face landmark coordinates from the MediaPipe Authors.',
                'source':'https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj',
                'license':Path(__file__).with_name('LICENSE-face-landmarks.txt').read_text()}
        model.update(asset={'version':'2.0','generator':'Light Is Like Water / calibrated cast builder','extras':notice},
                     buffers=[{'byteLength':len(self.binary)}],bufferViews=self.views,accessors=self.accessors)
        header=json.dumps(model,separators=(',',':')).encode()
        header+=b' '*(-len(header)%4)
        self.binary.extend(b'\0'*(-len(self.binary)%4))
        blob=(struct.pack('<4sII',b'glTF',2,28+len(header)+len(self.binary))+
              struct.pack('<I4s',len(header),b'JSON')+header+
              struct.pack('<I4s',len(self.binary),b'BIN\0')+self.binary)
        path.write_bytes(blob)


def export_actor(path,body,rig,vertices,normals,uv,triangles,joints,weights,textures):
    glb=GLB(); acc=glb.accessor
    vertices,normals,digits=fit_hands(body,rig,vertices,normals,triangles,joints,weights)
    packed=np.round(weights*255).astype(int)
    packed[:,0]+=255-packed.sum(axis=1)
    attrs={'POSITION':acc(vertices*body.a.height,'<f4','VEC3',True),
           'NORMAL':acc(normals,'<f4','VEC3'),'TEXCOORD_0':acc(uv,'<f4','VEC2'),
           'JOINTS_0':acc(joints,'u1','VEC4'),'WEIGHTS_0':acc(packed,'u1','VEC4',normalized=True)}
    indices=acc(triangles.ravel(),'<u2' if len(vertices)<65536 else '<u4','SCALAR')
    inverse=[]
    nodes=[]
    for i,(name,parent,point) in enumerate(zip(rig.names,rig.parents,rig.points)):
        local=point if parent<0 else point-rig.points[parent]
        nodes.append({'name':name,'translation':local.tolist()})
        if parent>=0:nodes[parent].setdefault('children',[]).append(i)
        m=np.eye(4);m[:3,3]=-point;inverse.append(m.T.flatten())
    skin={'name':path.stem+' skeleton','inverseBindMatrices':acc(inverse,'<f4','MAT4'),'joints':list(range(len(nodes))),'skeleton':0}
    body_node=len(nodes)
    nodes.append({'name':path.stem.title(),'mesh':0,'skin':0})
    lid_node=len(nodes)
    nodes.append({'name':'Eyelids','mesh':1,'skin':0})
    pos,delta,norm,tex,face=build_lids(body)
    lid_weights=np.zeros((len(pos),4),dtype='B');lid_weights[:,0]=255
    lid_joints=np.zeros_like(lid_weights);lid_joints[:,0]=rig.names.index('Head')
    lid_attrs={'POSITION':acc(pos*body.a.height,'<f4','VEC3',True),
        'NORMAL':acc(norm,'<f4','VEC3'),'TEXCOORD_0':acc(tex,'<f4','VEC2'),
        'WEIGHTS_0':acc(lid_weights,'u1','VEC4',normalized=True),'JOINTS_0':acc(lid_joints,'u1','VEC4')}
    lids={'name':'Eyelid closure','weights':[0],'extras':{'targetNames':['Blink']},
          'primitives':[{'attributes':lid_attrs,'material':1,'indices':acc(face.ravel(),'<u2','SCALAR'),
          'targets':[{'POSITION':acc(delta*body.a.height,'<f4','VEC3',True)}]}]}
    expression=Expression(body)
    targets=[{'POSITION':glb.sparse_delta(d)} for d in expression.shapes(vertices)]
    face_mesh={'name':path.stem.title(),'weights':[0]*len(SHAPES),'extras':{'targetNames':SHAPES},
               'primitives':[{'attributes':attrs,'indices':indices,'material':0,'targets':targets}]}
    mouth_node=len(nodes)
    nodes.append({'name':'OralAperture','mesh':2,'skin':0})
    mouth,oral_uv,oral_faces,deltas=expression.aperture()
    head_weights=np.zeros((len(mouth),4),dtype='B');head_weights[:,0]=255
    head_joints=np.zeros_like(head_weights);head_joints[:,0]=rig.names.index('Head')
    oral={'name':'Oral aperture','weights':[0]*len(SHAPES),'extras':{'targetNames':SHAPES},'primitives':[{
        'attributes':{'POSITION':acc(mouth,'<f4','VEC3',True),'NORMAL':acc(np.tile([0,0,1],(len(mouth),1)),'<f4','VEC3'),
                      'TEXCOORD_0':acc(oral_uv,'<f4','VEC2'),'JOINTS_0':acc(head_joints,'u1','VEC4'),
                      'WEIGHTS_0':acc(head_weights,'u1','VEC4',normalized=True)},'material':2,'indices':acc(oral_faces,'<u2','SCALAR'),
        'targets':[{'POSITION':glb.sparse_delta(d)} for d in deltas]}]}
    eyes_node=len(nodes)
    nodes.append({'name':'Eyes','mesh':3,'skin':0})
    eyes,norm,tex,idx,eye_map=build_eyes(body)
    eye_weights=np.zeros((len(eyes),4),dtype='B');eye_weights[:,0]=255
    eye_joints=np.zeros_like(eye_weights);eye_joints[:,0]=rig.names.index('Head')
    cornea={'name':'Corneas','primitives':[{'attributes':{
        'POSITION':acc(eyes,'<f4','VEC3',True),'NORMAL':acc(norm,'<f4','VEC3'),
        'TEXCOORD_0':acc(tex,'<f4','VEC2'),'JOINTS_0':acc(eye_joints,'u1','VEC4'),
        'WEIGHTS_0':acc(eye_weights,'u1','VEC4',normalized=True)},'material':3,'indices':acc(idx,'<u2','SCALAR')}]}
    animations=[]
    # The photographed shoes can have slightly different tread heights.
    rig.sole_heights={side:vertices[(vertices[:,0]*sign>0),1].min()*body.a.height
                      for side,sign in [('Left',1),('Right',-1)]}
    rig.motion=BodyMotion(rig,vertices*body.a.height,triangles)
    for name,duration in [('Idle',3.75),('Walk',.86),('Run',.64),('Jump',.79),('Interact',1.04),('Boat',1.79)]:
        fractions=np.linspace(0,1,65 if name in ('Walk','Run','Jump') else 33)
        times=acc(fractions*duration,'<f4','SCALAR',True)
        samples=[rig.poses(name,t) for t in fractions]
        rotations=np.array([sample[0] for sample in samples])
        translations=np.array([sample[1]+rig.points[0] for sample in samples])
        samplers=[];channels=[]
        def track(target,prop,values,kind):
            # Constant tracks still establish the relaxed bind-pose adjustment.
            samplers.append({'input':times,'output':acc(values,'<f4',kind),'interpolation':'LINEAR'})
            channels.append({'sampler':len(samplers)-1,'target':{'node':target,'path':prop}})
        for j in range(len(rig.names)):track(j,'rotation',rotations[:,j],'VEC4')
        track(0,'translation',translations,'VEC3')
        animations.append({'name':name,'samplers':samplers,'channels':channels})
    images=[{'name':name,'bufferView':glb.view(blob),'mimeType':'image/jpeg'} for name,blob in zip(['Base color','Surface normal','Material roughness'],textures)]
    images.append({'name':'Eyelid skin','bufferView':glb.view(lid_texture(body)),'mimeType':'image/jpeg'})
    images.append({'name':'Inner mouth','bufferView':glb.view(oral_texture()),'mimeType':'image/jpeg'})
    images.append({'name':'Eye detail','bufferView':glb.view(eye_map),'mimeType':'image/jpeg'})
    material={'name':'Skin, hair, woven cloth and leather','pbrMetallicRoughness':{
        'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1,'metallicRoughnessTexture':{'index':2}},
        'normalTexture':{'index':1,'scale':.6}}
    model={'nodes':nodes,'skins':[skin],'images':images,'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
        'textures':[{'source':j,'sampler':0} for j in range(6)],'materials':[material,{'name':'Eyelid skin','pbrMetallicRoughness':{'baseColorTexture':{'index':3},'metallicFactor':0,'roughnessFactor':.71}},{'name':'Inner lips, enamel and tongue','doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':4},'metallicFactor':0,'roughnessFactor':.60}},{'name':'Corneal film','doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':5},'metallicFactor':0,'roughnessFactor':.26},'extensions':{'KHR_materials_clearcoat':{'clearcoatFactor':.65,'clearcoatRoughnessFactor':.16}}}],
        'extensionsUsed':['KHR_materials_clearcoat'],
        'meshes':[face_mesh,lids,oral,cornea],
        'animations':animations,'scenes':[{'nodes':[0,body_node,lid_node,mouth_node,eyes_node]}],'scene':0}
    add_head_detail(model,glb,body,rig)
    add_digits(glb,model,body.a.height,digits)
    glb.save(path,model)
