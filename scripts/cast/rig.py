"""Joint layout, normalized four-influence bindings and coordinated motion clips."""
import numpy as np
from scipy.spatial.transform import Rotation
from .surfaces import between

class Rig:
    def __init__(self,body):
        self.body=body
        self.names=[]; self.parents=[]; self.points=[]
        a=body.a
        self.hip=.50 if a.skirt else a.crotch-.059
        self.knee=.739 if a.skirt else .746 if a.height>1.5 else a.crotch+.19
        self.ankle=.931
        self.elbow=a.shoulder+(a.wrist-a.shoulder)*.515
        def joint(name,parent,p,v,dx=0,dz=0):
            cx,rx,cz,rz=body.section(p,v)
            self.parents.append(-1 if parent is None else self.names.index(parent))
            self.names.append(name);self.points.append([cx+dx,1-v,cz+dz])
        joint('Hips',None,0,self.hip)
        joint('Spine','Hips',0,.394)
        joint('Chest','Spine',0,a.shoulder+.075)
        joint('Neck','Chest',0,a.chin+.025)
        joint('Head','Neck',0,a.chin-.008)
        for side,p,sign in [('Right',1,-1),('Left',2,1)]:
            joint(side+'Clavicle','Chest',0,a.shoulder+.006,dx=.033*sign)
            joint(side+'UpperArm',side+'Clavicle',p,a.shoulder+.011)
            joint(side+'Forearm',side+'UpperArm',p,self.elbow)
            joint(side+'Hand',side+'Forearm',p,a.wrist)
            joint(side+'Thigh','Hips',p+2,self.hip)
            joint(side+'Shin',side+'Thigh',p+2,self.knee)
            joint(side+'Foot',side+'Shin',p+2,self.ankle)
            joint(side+'Toe',side+'Foot',p+2,.987,dz=.027)
        self.points=np.array(self.points)*a.height

    def bind(self,verts):
        v=1-verts[:,1]
        field=np.stack([self.body.field(p,*verts.T) for p in range(5)],axis=1)
        membership=np.exp(-np.maximum(0,field-field.min(axis=1,keepdims=True))/.0055)
        membership/=membership.sum(axis=1,keepdims=True)
        weights=np.zeros((len(v),len(self.names)))
        def chain(names,stops,w):
            remainder=np.ones_like(v)
            for i,(loc,fade) in enumerate(stops):
                fadeout=between(v,loc-fade,loc+fade)
                weights[:,self.names.index(names[i])]+=w*remainder*(1-fadeout)
                remainder*=fadeout
            weights[:,self.names.index(names[-1])]+=w*remainder
        a=self.body.a
        torso=membership[:,0]
        skirt_fraction=between(v,.51,.71)*.68 if a.skirt else 0
        if a.skirt:
            left=between(verts[:,0],-.05,.05)
            for name,w in [('LeftThigh',left),('RightThigh',1-left)]:
                weights[:,self.names.index(name)]+=torso*skirt_fraction*w
        chain(['Head','Neck','Chest','Spine','Hips'],[(a.chin+.006,.011),(a.shoulder-.027,.02),(.337,.05),(.437,.05)],torso*(1-skirt_fraction))
        for p,side in [(1,'Right'),(2,'Left')]:
            chain([side+s for s in ['Clavicle','UpperArm','Forearm','Hand']],[(a.shoulder+.009,.025),(self.elbow,.027),(a.wrist,.013)],membership[:,p])
            chain(['Hips']+[side+s for s in ['Thigh','Shin','Foot','Toe']],[(self.hip,.043),(self.knee,.037),(self.ankle,.013),(.985,.013)],membership[:,p+2])
        indices=np.argsort(weights,axis=1)[:,-4:][:,::-1]
        values=np.take_along_axis(weights,indices,axis=1)
        return indices,values/values.sum(axis=1,keepdims=True)

    def seated_leg(self, side):
        # Keep the sole flat on the boards. Each child's thigh, shin and shoe
        # have different lengths, so a shared knee bend cannot plant both feet.
        hip, knee, ankle = [self.points[self.names.index(side + joint)]
                            for joint in ('Thigh', 'Shin', 'Foot')]
        upper, lower = (knee - hip)[1:], (ankle - knee)[1:]
        a, b = np.linalg.norm(upper), np.linalg.norm(lower)
        # Boat-local seat anchor .190 m + seated hip offset .145 m.
        # The boards are at .159 m; ankle.y is the bind-pose sole-to-ankle height.
        down = .335 - (.160 + ankle[1] - self.sole_heights[side])
        forward = .265 - hip[2]
        bend = np.arccos(np.clip((forward**2 + down**2 - a*a - b*b) / (2*a*b), -1, 1))
        upper_rest = np.arctan2(-upper[1], -upper[0])
        lower_rest = np.arctan2(-lower[1], -lower[0])
        thigh = -np.arctan2(forward, down) - np.arctan2(b*np.sin(bend), a+b*np.cos(bend)) - upper_rest
        shin = bend + upper_rest - lower_rest
        return thigh, shin, -thigh-shin

    def poses(self,clip,t):
        if clip in ('Walk','Run','Jump'):
            return self.motion.sample(clip,t)
        phase=2*np.pi*t
        s,c=np.sin(phase),np.cos(phase)
        rots={n:[0.,0.,0.] for n in self.names}
        offset=np.zeros(3)
        gesture=np.sin(np.pi*t)**2
        rots['Chest']=[-.014+.017*s,.021*s,.009*c]
        rots['Head']=[.012*c,.068*np.sin(phase+.5),-.016*s]
        if clip=='Boat':
            offset[1]=.145/self.body.a.height-(1-self.hip)
            rots['Chest']=[-.04+.16*c,0,0]
        if clip=='Interact':
            rots['Chest']=[.11*gesture,-.17*gesture,0]
            rots['Head']=[.18*gesture,.14*gesture,0]
        for side,sign in [('Left',1),('Right',-1)]:
            # Lower the authored A pose. The clavicle moves with the arm swing.
            upper,elbow,thigh,knee,foot=.035,-.22,0.,.048,-.035
            arm_roll=-sign*(.26 if self.body.a.skirt else .295)
            if clip=='Interact' and side=='Right':
                upper=-.98*gesture;elbow=-.16-.54*gesture;arm_roll=-sign*(.295-.08*gesture)
            elif clip=='Boat':
                thigh,knee,foot=self.seated_leg(side)
                upper=-.78+.38*c;elbow=-.60-.39*c;arm_roll=-sign*.23
            rots[side+'Clavicle']=[upper*.05,sign*.018*s,arm_roll*.065]
            rots[side+'UpperArm']=[upper,sign*.025,arm_roll]
            rots[side+'Forearm']=[elbow,0,-sign*.035]
            rots[side+'Hand']=[.012,sign*.065,0]
            rots[side+'Thigh']=[thigh,sign*.022,-sign*.065]
            rots[side+'Shin']=[knee,0,0]
            rots[side+'Foot']=[foot,0,sign*.060]
            rots[side+'Toe']=[0,0,0]
            if clip=='Boat':
                rots[side+'Thigh']=[thigh,0,0]
                rots[side+'Foot']=[foot,0,0]
        return Rotation.from_euler('xyz',[rots[n] for n in self.names]).as_quat(),offset*self.body.a.height
