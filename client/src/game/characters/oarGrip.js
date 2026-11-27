import {Quaternion,Vector3,MathUtils} from 'three';

export function armForOar(model,side) {
  const upper=model.getObjectByName(side+'UpperArm'),lower=model.getObjectByName(side+'Forearm'),hand=model.getObjectByName(side+'Hand');
  return {upper,lower,hand,outward:side==='Left' ? 1 : -1,
    restPoint:new Vector3(),shoulder:new Vector3(),elbow:new Vector3(),wrist:new Vector3(),line:new Vector3(),pole:new Vector3(),
    from:new Vector3(),to:new Vector3(),rotation:new Quaternion(),parentRotation:new Quaternion(),inverseParent:new Quaternion()};
}

function aim(bone,origin,end,target,arm) {
  const {from,to,rotation,parentRotation}=arm;
  from.subVectors(end,origin).normalize();
  to.subVectors(target,origin).normalize();
  rotation.setFromUnitVectors(from,to);
  bone.parent.getWorldQuaternion(parentRotation);
  rotation.premultiply(arm.inverseParent.copy(parentRotation).invert()).multiply(parentRotation);
  bone.quaternion.premultiply(rotation);
  bone.updateWorldMatrix(false,false);
}

// Solve in world space so rocking the boat and changing the rower preserve the grip.
export function holdOar(arm,actor,grip) {
  const {upper,lower,hand,shoulder,elbow,wrist,line,pole}=arm;
  upper.getWorldPosition(shoulder);lower.getWorldPosition(elbow);hand.getWorldPosition(wrist);
  const a=shoulder.distanceTo(elbow),b=elbow.distanceTo(wrist);
  line.subVectors(grip,shoulder);
  const reach=MathUtils.clamp(line.length(),Math.abs(a-b)+.0001,a+b-.0001);
  line.normalize();
  pole.set(arm.outward*.68,-.7,-.30).applyQuaternion(actor.quaternion);
  pole.addScaledVector(line,-pole.dot(line)).normalize();
  const projection=(a*a-b*b+reach*reach)/(2*reach);
  pole.multiplyScalar(Math.sqrt(Math.max(0,a*a-projection*projection))).addScaledVector(line,projection).add(shoulder);
  aim(upper,shoulder,elbow,pole,arm);
  lower.getWorldPosition(elbow);hand.getWorldPosition(wrist);
  aim(lower,elbow,wrist,grip,arm);
}
