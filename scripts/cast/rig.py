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

    def leg_pose(self,side,phase,running,rise):
        # The ankle travels backward at ground speed in stance. Hip and knee
        # angles come from the two-link solution for this actor's proportions.
        h=self.body.a.height
        hip,knee,ankle=[self.points[self.names.index(side+n)]/h for n in ['Thigh','Shin','Foot']]
        upper=(knee-hip)[1:]
        lower=(ankle-knee)[1:]
        a,b=np.linalg.norm(upper),np.linalg.norm(lower)
        rest_a=np.arctan2(-upper[1],-upper[0])
        rest_b=np.arctan2(-lower[1],-lower[0])
        stance=.40 if running else .60
        stride=1.22 if running else .73
        travel=stride*stance
        if phase<stance:
            p=phase/stance
            z=travel*(.5-p)
            heel=between(p,.63,1)
            lift=.021*heel
            pitch=-.17*(1-between(p,0,.22))+.49*heel
        else:
            p=(phase-stance)/(1-stance)
            z=travel*(-.5+between(p,0,1))
            lift=(.127 if running else .072)*np.sin(np.pi*p)**1.35+.021*(1-p)
            pitch=.48*(1-p)-.17*p
        z+=ankle[2]-hip[2]
        down=hip[1]-ankle[1]+rise-lift
        dist=np.clip(np.hypot(z,down),abs(a-b)+.001,a+b-.0001)
        bend=np.arccos(np.clip((dist*dist-a*a-b*b)/(2*a*b),-1,1))
        thigh=-np.arctan2(z,down)-np.arctan2(b*np.sin(bend),a+b*np.cos(bend))
        thigh-=rest_a
        knee_angle=bend+rest_a-rest_b
        return thigh,knee_angle,pitch-thigh-knee_angle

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
        phase=2*np.pi*t
        s,c=np.sin(phase),np.cos(phase)
        rots={n:[0.,0.,0.] for n in self.names}
        offset=np.zeros(3)
        stride=clip in ('Walk','Run')
        running=clip=='Run'
        gesture=np.sin(np.pi*t)**2
        rots['Chest']=[-.014+.017*s,.021*s,.009*c]
        rots['Head']=[.012*c,.068*np.sin(phase+.5),-.016*s]
        if stride:
            rots['Chest']=[.18 if running else .042,-.11*s,.027*c]
            rots['Hips']=[.015,.10*s,-.035*c]
            rots['Head']=[-.08 if running else -.02,.024*s,-.014*c]
            offset[1]=(-.041 if running else -.033)+(.033 if running else .023)*(1-np.cos(2*phase))*.5
            offset[0]=(.012 if running else .018)*s
        if clip=='Boat':
            offset[1]=.145/self.body.a.height-(1-self.hip)
            rots['Chest']=[-.04+.16*c,0,0]
        if clip=='Jump':rots['Spine']=[.16*gesture,0,0]
        if clip=='Interact':
            rots['Chest']=[.11*gesture,-.17*gesture,0]
            rots['Head']=[.18*gesture,.14*gesture,0]
        for side,sign in [('Left',1),('Right',-1)]:
            swing=s*sign
            # Lower the authored A pose. The clavicle moves with the arm swing.
            upper,elbow,thigh,knee,foot=.035,-.22,0.,.048,-.035
            arm_roll=-sign*(.26 if self.body.a.skirt else .295)
            if stride:
                upper=(.65 if running else .34)*sign*c
                elbow=(-1.25 if running else -.28)-(.22 if running else .16)*max(0,-swing)
                thigh,knee,foot=self.leg_pose(side,(t+(0 if sign==1 else .5))%1,running,offset[1])
            elif clip=='Jump':
                thigh=-.77*gesture;knee=1.12*gesture;foot=-.37*gesture;upper=-.68*gesture;arm_roll*=1-.6*gesture
            elif clip=='Interact' and side=='Right':
                upper=-.98*gesture;elbow=-.16-.54*gesture;arm_roll=-sign*(.295-.08*gesture)
            elif clip=='Boat':
                thigh,knee,foot=self.seated_leg(side)
                upper=-.78+.38*c;elbow=-.60-.39*c;arm_roll=-sign*.23
            rots[side+'Clavicle']=[upper*.05,sign*.018*s,arm_roll*.065]
            rots[side+'UpperArm']=[upper,sign*.025,arm_roll]
            rots[side+'Forearm']=[elbow,0,-sign*.035]
            rots[side+'Hand']=[.05 if stride else .012,sign*.065,0]
            balance=-offset[0]/(self.ankle-self.hip) if stride else 0
            rots[side+'Thigh']=[thigh,sign*.022,-sign*.065+balance]
            rots[side+'Shin']=[knee,0,0]
            rots[side+'Foot']=[foot,0,sign*.060]
            rots[side+'Toe']=[-.13*max(0,-swing) if stride else 0,0,0]
            if clip=='Boat':
                rots[side+'Thigh']=[thigh,0,0]
                rots[side+'Foot']=[foot,0,0]
        return Rotation.from_euler('xyz',[rots[n] for n in self.names]).as_quat(),offset*self.body.a.height
