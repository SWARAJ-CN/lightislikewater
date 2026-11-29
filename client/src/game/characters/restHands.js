import {MathUtils,Matrix4,Quaternion,Vector3} from 'three';
import {palmSurfaceY} from '../mechanics/mattress.js';
import {holdOar} from './oarGrip.js';

// The pads and their bone-local offsets come from the actual rig. Mattress
// marks move with the bed and the solver can reuse the pre-sampled quilt.
export function restPalms(model, arms) {
  const fingers=model.getObjectByName('Articulated_fingers');
  const torso=model.getObjectByName('Chest');
  if(!fingers || !torso) return null;
  model.updateMatrixWorld(true);
  const {position,skinIndex}=fingers.geometry.attributes;
  const pads=arms.map(arm=>{
    const joint=fingers.skeleton.bones.indexOf(arm.hand);
    const wrist=arm.hand.getWorldPosition(new Vector3()), samples=[];
    for(let i=0;i<position.count;i+=19) {
      if(skinIndex.getX(i)!==joint) continue;
      const point=fingers.localToWorld(fingers.getVertexPosition(i,new Vector3()));
      // The heel of the palm bears the child's weight. Fingers stretch
      // along the mattress, with the wrist just above the supporting pad.
      const depth=wrist.y-point.y;
      if(depth>.004) {
        samples.push({offset:arm.hand.worldToLocal(point),vertex:i});
      }
    }
    return samples;
  });
  const bones=[torso,...arms.flatMap(a=>[a.upper.parent,a.upper,a.lower,a.hand])];
  return {arms,pads,bones,torso,fingers,meshToPatch:new Matrix4(),pose:bones.map(()=>new Quaternion()),applied:false,
    target:new Vector3(),offset:new Vector3(),sample:new Vector3(),wrist:new Vector3(),start:new Vector3(),end:new Vector3(),
    to:new Vector3(),from:new Vector3(),normal:new Quaternion(),rotation:new Quaternion(),blend:new Quaternion(),parent:new Quaternion()};
}

export function restoreRestPalms(rig) {
  if(!rig?.applied) return;
  rig.bones.forEach((b,i)=>b.quaternion.copy(rig.pose[i]));
  rig.applied=false;
}

function leanIntoSupport(rig,joint,arm,target,reach,limit) {
  const {start,end,from,to,rotation,parent,blend}=rig;
  joint.getWorldPosition(start);
  arm.upper.getWorldPosition(end);
  const gap=end.distanceTo(target)-reach;
  if(gap<.0005)return;
  from.subVectors(end,start);
  const radius=from.length();
  if(radius<.001)return;
  from.divideScalar(radius);
  to.subVectors(target,start).normalize();
  rotation.setFromUnitVectors(from,to);
  const angle=2*Math.acos(MathUtils.clamp(Math.abs(rotation.w),0,1));
  blend.identity().slerp(rotation,Math.min(1,limit/Math.max(.001,angle),(gap+.002)/(radius*Math.max(.001,angle)*.75)));
  joint.parent.getWorldQuaternion(parent);
  rotation.copy(parent).invert().multiply(blend).multiply(parent);
  joint.quaternion.premultiply(rotation);
  joint.updateWorldMatrix(false,true);
}

const ramp=(phase,a,b)=>MathUtils.smoothstep(phase,a,b);

export function supportBedPalm(rig,actor) {
  const phase=actor.userData.restPhase, marks=actor.userData.restPalms;
  if(!rig || actor.userData.clip!=='Sleep' || !marks || phase==null) return;
  let side,mark,w;
  if(phase<.57) {side=1; mark=0; w=ramp(phase,.397,.468)*(1-ramp(phase,.503,.565));}
  else if(phase<.735) {side=0; mark=1; w=ramp(phase,.565,.618)*(1-ramp(phase,.664,.733));}
  else {side=1; mark=2; w=ramp(phase,.734,.82);}
  if(w<=0 || !rig.pads[side].length)return;
  rig.bones.forEach((b,i)=>rig.pose[i].copy(b.quaternion));rig.applied=true;
  const arm=rig.arms[side],{target,sample,offset,normal,wrist}=rig;
  arm.hand.getWorldQuaternion(normal);
  offset.set(0,Infinity,0);
  for(const pad of rig.pads[side]) {
    sample.copy(pad.offset).applyQuaternion(normal);
    if(sample.y<offset.y)offset.copy(sample);
  }
  const patch=marks[mark];
  patch.getWorldQuaternion(rig.rotation).invert().multiply(normal);
  patch.getWorldQuaternion(rig.parent).invert();
  offset.applyQuaternion(rig.parent);
  let height=-Infinity;
  for(const pad of rig.pads[side]) {
    sample.copy(pad.offset).applyQuaternion(rig.rotation);
    height=Math.max(height,palmSurfaceY(patch,sample.x-offset.x,sample.z-offset.z)-sample.y);
  }
  patch.localToWorld(target.set(-offset.x,height+.001,-offset.z));
  arm.hand.getWorldPosition(wrist);
  target.lerp(wrist,1-w);
  arm.upper.getWorldPosition(rig.start);arm.lower.getWorldPosition(rig.end);
  const reach=rig.start.distanceTo(rig.end)+rig.end.distanceTo(wrist)-.006;
  // Transfer weight by bringing the shoulder girdle over the planted hand.
  // Keeping the reach within bone length avoids stretching a child's arm.
  leanIntoSupport(rig,arm.upper.parent,arm,target,reach,.62*w);
  leanIntoSupport(rig,rig.torso,arm,target,reach,.53*w);
  holdOar(arm,actor,target);
  arm.hand.quaternion.copy(arm.lower.getWorldQuaternion(rig.parent).invert()).multiply(normal);
  arm.hand.updateWorldMatrix(true,false);

  // Flex at the wrist and finger curls change the loaded pads by a few
  // millimetres. Refine contact on samples from the deformed hand surface.
  rig.fingers.updateWorldMatrix(true,false);
  rig.meshToPatch.copy(patch.matrixWorld).invert().multiply(rig.fingers.matrixWorld);
  let clearance=Infinity;
  for(let i=0;i<rig.pads[side].length;i+=3) {
    rig.fingers.getVertexPosition(rig.pads[side][i].vertex,sample);
    sample.applyMatrix4(rig.meshToPatch);
    clearance=Math.min(clearance,sample.y-palmSurfaceY(patch,sample.x,sample.z));
  }
  const correction=MathUtils.clamp(.001-clearance,-.018,.018)*w;
  if(Math.abs(correction)>.0005) {
    arm.hand.getWorldPosition(target);
    patch.getWorldQuaternion(rig.rotation);
    target.add(sample.set(0,correction,0).applyQuaternion(rig.rotation));
    holdOar(arm,actor,target);
    arm.hand.quaternion.copy(arm.lower.getWorldQuaternion(rig.parent).invert()).multiply(normal);
  }
}
