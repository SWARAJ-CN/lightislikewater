import {MathUtils, Quaternion, Vector3} from 'three';
import {armForOar, holdOar} from './oarGrip.js';
import {fitLeg} from './groundFeet.js';

const up=new Vector3(0,1,0);
const bend=new Vector3(1,0,0);

export function touchRig(model, feet) {
  const fingers=model.getObjectByName('Articulatedfingers') || model.getObjectByName('Articulated_fingers');
  if(!fingers) return null;
  const hips=model.getObjectByName('Hips'), spine=model.getObjectByName('Spine');
  const arms=['Left','Right'].map(side=>{
    const arm=armForOar(model,side);
    arm.curl=fingers.morphTargetDictionary?.[side+'Curl'];
    const index=fingers.skeleton.bones.indexOf(arm.hand);
    const {position,skinIndex}=fingers.geometry.attributes;
    let lowest=Infinity;
    for(let i=0;i<position.count;i++) {
      if(skinIndex.getX(i)===index && position.getY(i)<lowest) {arm.tip=i;lowest=position.getY(i);}
    }
    return arm;
  });
  const mouth=model.getObjectByName('OralAperture');
  const head=model.getObjectByName('Head');
  // The upper wet lip is the v=0 edge of the authored oral-cavity UV grid.
  let lip=0,best=Infinity;
  if(mouth) {
    const uv=mouth.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      const score=Math.abs(uv.getX(i)-.5)+uv.getY(i);
      if(score<best){best=score;lip=i;}
    }
  }
  const bones=[hips,spine,...feet.legs.flatMap(l=>l.joints),...arms.flatMap(a=>[a.upper,a.lower,a.hand])];
  return {hips,spine,feet,fingers,arms,bones,mouth,head,lip,sampled:bones.map(()=>new Quaternion()),active:false,
    hipsAt:new Vector3(),stance:feet.legs.map(()=>new Vector3()), rotation:new Quaternion(), direction:new Vector3(),
    carryPoint:new Vector3(),tip:new Vector3(),local:new Vector3(),wrist:new Vector3(),target:new Vector3(),shoulder:new Vector3()};
}

export function restoreTouch(rig) {
  if(!rig?.active) return;
  rig.hips.position.copy(rig.hipsAt);
  rig.bones.forEach((bone,i)=>bone.quaternion.copy(rig.sampled[i]));
  for(const arm of rig.arms) {
    if(arm.savedCurl!==undefined) {
      rig.fingers.morphTargetInfluences[arm.curl]=arm.savedCurl;
      arm.savedCurl=undefined;
    }
  }
  rig.active=false;
}

function fingertip(rig,arm) {
  arm.hand.updateWorldMatrix(true,false);
  rig.fingers.parent.updateWorldMatrix(true,false);
  rig.fingers.updateMatrixWorld();
  return rig.fingers.localToWorld(rig.fingers.getVertexPosition(arm.tip,rig.tip));
}

function reach(rig,arm,actor,point,weight,fingerDirection) {
  const {direction,local,target,wrist,shoulder,rotation}=rig;
  arm.upper.getWorldPosition(shoulder);
  arm.hand.getWorldPosition(wrist);
  target.copy(fingertip(rig,arm)).lerp(point,weight);
  local.copy(rig.tip);
  arm.hand.worldToLocal(local);
  direction.subVectors(target,shoulder).normalize();
  if(fingerDirection)direction.lerp(fingerDirection,weight).normalize();
  const length=local.length();
  wrist.copy(target).addScaledVector(direction,-length);
  holdOar(arm,actor,wrist);
  arm.hand.getWorldQuaternion(rotation);
  local.applyQuaternion(rotation).normalize();
  rotation.premultiply(arm.rotation.setFromUnitVectors(local,direction));
  arm.hand.quaternion.copy(arm.lower.getWorldQuaternion(arm.parentRotation).invert()).multiply(rotation);
  return fingertip(rig,arm).distanceTo(point);
}

function poseCarry(rig, actor, item, placement) {
  const weight=placement?.weight ?? 1;
  const center=item.group.getWorldPosition(rig.carryPoint);
  const height=rig.arms[0].upper.getWorldPosition(rig.shoulder).y-actor.position.y;
  const low=1-MathUtils.smoothstep(center.y-actor.position.y,.016,height*.79);
  const forward=Math.hypot(center.x-actor.position.x,center.z-actor.position.z);
  const extend=MathUtils.smoothstep(forward,.27,.60);
  for(const [i,leg] of rig.feet.legs.entries()) {
    leg.joints[2].getWorldPosition(rig.stance[i]);
    leg.joints[2].getWorldQuaternion(leg.sole);leg.yaw=actor.rotation.y;
  }
  rig.hips.position.y-=height*.51*low*weight;
  rig.hips.position.z+=(.15*extend-.09*low)*weight;
  const lean=(.56*extend+.90*low)*weight;
  rig.hips.quaternion.multiply(rig.rotation.setFromAxisAngle(bend,lean*.46));
  rig.spine.quaternion.multiply(rig.rotation.setFromAxisAngle(bend,lean*.54));
  for(const [i,leg] of rig.feet.legs.entries()) {
    leg.joints[2].getWorldPosition(leg.ankle);
    fitLeg(leg,rig.stance[i],actor,1,rig.feet);
  }
  let gap=0;
  for(const [i,arm] of rig.arms.entries()) {
    const point=item.group.localToWorld(rig.carryPoint.copy(item.handholds[i]));
    gap=Math.max(gap,reach(rig,arm,actor,point,weight));
  }
  if(placement && !placement.released) placement.contact=gap<.022;
}

function poseSnack(rig,actor,snack) {
  const {food,side,mouth,center,point,grip}=snack, arm=rig.arms[side];
  const height=arm.upper.getWorldPosition(rig.shoulder).y-actor.position.y;
  const picked=MathUtils.smoothstep(snack.time,0,.44);
  const traveling=snack.phase==='pickup';
  const angle=snack.orientation.copy(snack.rotation).slerp(snack.eatingAngle,snack.lift);
  angle.premultiply(actor.quaternion);
  food.node.quaternion.copy(food.node.parent.getWorldQuaternion(snack.parentRotation).invert()).multiply(angle);
  center.set(arm.outward*.143*height,.78*height,.215*height);
  if(traveling) center.lerp(snack.start,1-picked);
  if(snack.putAway) {
    const pocket=MathUtils.smoothstep(snack.time,.29,.70);
    center.lerp(point.set(arm.outward*.128*height,.66*height,.074*height),pocket);
  }
  actor.localToWorld(center);
  rig.head.updateWorldMatrix(true,false);
  rig.mouth.parent.updateWorldMatrix(true,false);
  rig.mouth.updateMatrixWorld();
  rig.mouth.localToWorld(rig.mouth.getVertexPosition(rig.lip,mouth));
  const bite=snack.biteOffset.copy(snack.biteLocal).multiply(food.node.scale).applyQuaternion(angle);
  point.copy(mouth).sub(bite);
  center.lerp(point,snack.lift);
  grip.copy(snack.gripLocal).multiply(food.node.scale).applyQuaternion(angle);
  if(traveling) grip.lerp(point.copy(snack.fromGrip).applyQuaternion(actor.quaternion),1-picked);
  point.copy(center).add(grip);
  // Blend out of the pickup crouch while the food is leaving its support.
  if(traveling && picked<1) poseContact(rig,actor,{point,side,weight:1-picked});
  if(arm.curl!==undefined) {
    arm.savedCurl=rig.fingers.morphTargetInfluences[arm.curl];
    const wrap=traveling ? picked : snack.weight;
    rig.fingers.morphTargetInfluences[arm.curl]=MathUtils.lerp(arm.savedCurl,.63,wrap);
  }
  reach(rig,arm,actor,point,snack.weight);
  // Follow the solved fingertip even at full arm extension.
  center.copy(rig.tip).sub(grip);
  snack.atLips=snack.lift>.97 && point.copy(center).add(bite).distanceTo(mouth)<.014;
  food.node.position.copy(center);
  food.node.parent.worldToLocal(food.node.position);
  if(snack.phase==='peel') {
    const second=rig.arms[1-side];
    const open=snack.prepared ? MathUtils.smoothstep(snack.time,0,.39) : 0;
    const pull=snack.peelPoint.copy(snack.biteLocal);
    pull.x+=second.outward*food.radius*open*.92;
    pull.y-=food.radius*open*1.3;
    food.node.localToWorld(pull);
    const weight=snack.prepared ? 1-MathUtils.smoothstep(snack.time,.35,.50) : MathUtils.smoothstep(snack.time,0,.29);
    snack.peelTouch=reach(rig,second,actor,pull,weight)<.014 && weight>.98;
  }
}

export function poseTouch(rig,actor,contact,carried,placement,snack) {
  const load=carried || placement?.item;
  if (!rig || (!contact?.weight && !load && !snack)) return;
  rig.active=true;
  rig.hipsAt.copy(rig.hips.position);
  rig.bones.forEach((bone,i)=>rig.sampled[i].copy(bone.quaternion));
  if (load) {
    poseCarry(rig,actor,load,placement);
    return;
  }
  if(snack && rig.mouth && rig.head) {poseSnack(rig,actor,snack);return;}
  if(contact?.weight) poseContact(rig,actor,contact);
}

function poseContact(rig,actor,contact) {
  const point=contact.point,w=contact.weight;
  // At the entrance and during a wave the arm does most of the work.
  // Keep the torso back from the moving door while the fingers follow it.
  const posture=w*(contact.upright ? .21 : 1);
  for(const [i,leg] of rig.feet.legs.entries()) {
    leg.joints[2].getWorldPosition(rig.stance[i]);
    leg.joints[2].getWorldQuaternion(leg.sole);
    leg.yaw=actor.rotation.y;
  }
  const height=rig.arms[0].upper.getWorldPosition(rig.shoulder).y-actor.position.y;
  const dy=point.y-actor.position.y;
  const low=1-MathUtils.smoothstep(dy,-.02,height*.85);
  const forward=Math.hypot(point.x-actor.position.x,point.z-actor.position.z);
  const stretch=MathUtils.smoothstep(forward,.29,.64);
  const lean=(.06+.65*stretch+.57*low)*posture;
  rig.hips.position.y-=Math.min(height*.47,low*height*.53)*posture;
  const high=MathUtils.smoothstep(dy,height*.94,height*1.40);
  rig.hips.position.z+=(.045+.17*stretch+.045*high-.11*low)*posture;
  rig.hips.position.y+=high*.037*posture;
  rig.hips.quaternion.multiply(rig.rotation.setFromAxisAngle(bend,lean*.55));
  rig.spine.quaternion.multiply(rig.rotation.setFromAxisAngle(bend,lean*.45));
  for(const [i,leg] of rig.feet.legs.entries()) {
    leg.joints[2].getWorldPosition(leg.ankle);
    fitLeg(leg,rig.stance[i],actor,1,rig.feet);
  }
  if(contact.side===null) {
    const a=rig.arms[0].upper.getWorldPosition(rig.shoulder).distanceToSquared(point);
    const b=rig.arms[1].upper.getWorldPosition(rig.shoulder).distanceToSquared(point);
    contact.side=a+.001<b ? 0 : 1;
  }
  const arm=rig.arms[contact.side];
  // Rotate the shoulder girdle around the planted feet for a longer reach.
  rig.spine.quaternion.multiply(rig.rotation.setFromAxisAngle(up,-arm.outward*(.16+.47*stretch)*w));
  if(contact.grasp && arm.curl!==undefined) {
    arm.savedCurl=rig.fingers.morphTargetInfluences[arm.curl];
    rig.fingers.morphTargetInfluences[arm.curl]=MathUtils.lerp(arm.savedCurl,.56,contact.grasp*w);
  }
  const gap=reach(rig,arm,actor,point,w,contact.fingerDirection);
  if(w>.98 && gap<.023) contact.touched=true;
}
