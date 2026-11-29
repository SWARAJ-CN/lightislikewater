import {MathUtils, Quaternion, Vector3} from 'three';

const up = new Vector3(0, 1, 0);
const yawDifference = (a, b) => Math.atan2(Math.sin(a-b), Math.cos(a-b));

export function groundFeet(model) {
  const shoe=model.getObjectByName('Fitted_leather_shoes')?.children.find(m=>m.material.name==='Stacked sole and welt');
  const legs = ['Left', 'Right'].map(side => {
    const joints = ['Thigh', 'Shin', 'Foot'].map(name => model.getObjectByName(side + name));
    const bindAnkle=joints[2].getWorldPosition(new Vector3());
    // Convex support samples on the scanned sole cover standing and upturned
    // heels without scanning thousands of skinned shoe vertices every frame.
    const sampleIds=new Set(), vertices=shoe?.geometry.attributes.position;
    if(vertices) for(let axis=0;axis<18;axis++) {
      const a=axis*Math.PI/9, dy=Math.cos(a), dz=Math.sin(a);
      let index=-1, smallest=Infinity;
      for(let i=0;i<vertices.count;i++) {
        if(vertices.getX(i)*bindAnkle.x<=0) continue;
        const d=dy*vertices.getY(i)+dz*vertices.getZ(i);
        if(d<smallest) {index=i;smallest=d;}
      }
      if(index>=0) sampleIds.add(index);
    }
    return {joints,bindAnkle,soleSamples:[...sampleIds], raw: joints.map(() => new Quaternion()), ankle: new Vector3(),
      planted: new Vector3(), contact: false, yaw: 0, liftTime: 0, sole: new Quaternion()};
  });
  return {legs,shoe, adjusted:false, lastRoot:new Vector3(), swinging:null,
    hip:new Vector3(), knee:new Vector3(), target:new Vector3(), axis:new Vector3(), bend:new Vector3(),
    from:new Vector3(), to:new Vector3(), rotation:new Quaternion()};
}

// The mixer can leave a joint untouched on identical samples or at a paused frame.
// Restore the sampled animation before asking for the next pose.
export function restoreLegPose(feet) {
  if (!feet.adjusted) return;
  for (const leg of feet.legs) leg.joints.forEach((joint, i) => joint.quaternion.copy(leg.raw[i]));
  feet.adjusted = false;
}

function aimJoint(joint, child, target, scratch) {
  const from = scratch.from.copy(child.position).normalize();
  const to = joint.worldToLocal(scratch.to.copy(target)).normalize();
  joint.quaternion.multiply(scratch.rotation.setFromUnitVectors(from, to));
}

export function fitLeg(leg, target, actor, weight, feet, kneeUp=false) {
  const [thigh, shin, foot] = leg.joints;
  const hip = thigh.getWorldPosition(feet.hip);
  const knee = shin.getWorldPosition(feet.knee);
  const a = hip.distanceTo(knee), b = knee.distanceTo(leg.ankle);
  const axis = feet.axis.subVectors(target, hip);
  const reach = MathUtils.clamp(axis.length(), Math.abs(a-b)+.0001, a+b-.0001);
  axis.normalize();
  const bend = feet.bend.subVectors(knee, hip);
  bend.addScaledVector(axis, -bend.dot(axis));
  const pole=kneeUp ? up : feet.to.set(0,0,1).applyQuaternion(actor.quaternion);
  if (bend.lengthSq() < .000025 || bend.dot(pole) < 0) {
    // A straight support leg has no stable bend plane of its own.
    bend.copy(pole);
    bend.addScaledVector(axis, -bend.dot(axis));
  }
  const along = (a*a - b*b + reach*reach) / (2*reach);
  bend.normalize().multiplyScalar(Math.sqrt(Math.max(0, a*a-along*along))).addScaledVector(axis,along).add(hip);
  aimJoint(thigh, shin, bend, feet);
  aimJoint(shin, foot, target, feet);
  // Keep the sampled heel/toe roll while turning the planted shoe with the ground.
  const yaw = MathUtils.clamp(yawDifference(leg.yaw, actor.rotation.y), -.60, .60)*weight;
  leg.sole.premultiply(feet.rotation.setFromAxisAngle(up, yaw));
  foot.quaternion.copy(shin.getWorldQuaternion(feet.rotation).invert()).multiply(leg.sole);
}

export function plantFeet(feet, actor, clip, height, dt) {
  const gait = clip === 'Walk' || clip === 'Run';
  const enabled = gait || clip === 'Idle' || clip === 'Interact';
  const reset = !enabled || feet.lastRoot.distanceToSquared(actor.position) > .20;
  feet.lastRoot.copy(actor.position);
  if (reset) {
    for (const leg of feet.legs) leg.contact = false;
    feet.swinging = null;
  }
  if (!enabled) return;

  let nextStep = null, largestError = 1;
  for (const leg of feet.legs) {
    leg.joints.forEach((joint, i) => leg.raw[i].copy(joint.quaternion));
    leg.joints[2].getWorldPosition(leg.ankle);
    leg.joints[2].getWorldQuaternion(leg.sole);
    if (!gait && leg.contact && !feet.swinging) {
      const slide = Math.hypot(leg.ankle.x-leg.planted.x, leg.ankle.z-leg.planted.z);
      const error = Math.max(slide / (.06*height), Math.abs(yawDifference(actor.rotation.y, leg.yaw)) / .46);
      if (error > largestError) { largestError = error; nextStep = leg; }
    }
  }
  if (gait) feet.swinging = null;
  else if (nextStep) { feet.swinging = nextStep; nextStep.liftTime = 0; }

  const stance = MathUtils.lerp(.60, .40, actor.userData.runBlend || 0);
  for (let i=0; i<feet.legs.length; i++) {
    const leg = feet.legs[i];
    const phase = ((actor.userData.phase || 0) + i*.5) % 1;
    if (gait && phase >= stance) { leg.contact = false; continue; }
    if (!leg.contact) {
      leg.planted.copy(leg.ankle);
      leg.yaw = actor.rotation.y;
      leg.contact = true;
    }
    let weight = gait ? 1-MathUtils.smoothstep(phase, stance*.78, stance) : 1;
    let lift = 0;
    if (feet.swinging === leg) {
      leg.liftTime = Math.min(1, leg.liftTime+dt/.23);
      weight = 1-MathUtils.smoothstep(leg.liftTime, 0, 1);
      lift = height*.030*Math.sin(Math.PI*leg.liftTime);
      if (leg.liftTime === 1) { feet.swinging = null; leg.contact = false; }
    }
    const target = feet.target.subVectors(leg.planted, leg.ankle);
    target.y = 0;
    target.clampLength(0, .10*height).multiplyScalar(weight);
    if (target.lengthSq() < .0000003 && lift < .001 && Math.abs(yawDifference(leg.yaw,actor.rotation.y)) < .015) continue;
    target.add(leg.ankle);
    target.y += lift;
    fitLeg(leg, target, actor, weight, feet);
    feet.adjusted = true;
  }
}

// Keep the toes grounded as the pelvis goes back. On a high seat a child's
// feet are free to hang. In bed the contact point shifts to the back of each
// heel, measured from its actual shoe and the mattress below it.
export function supportRestFeet(feet,actor) {
  const data=actor.userData;
  if(!data.restStand || data.restPhase===undefined) return;
  const bed=data.clip==='Sleep';
  const heel=bed ? MathUtils.smoothstep(data.restPhase,.85,.99) : 0;
  // SkinnedMesh updates its bind inverse in updateMatrixWorld(). World-space
  // shoe sampling must see the same transformed root as the renderer.
  actor.parent?.updateWorldMatrix(true,false);
  actor.updateMatrixWorld(true);
  for(const leg of feet.legs) {
    leg.joints.forEach((joint,i)=>leg.raw[i].copy(joint.quaternion));
    leg.joints[2].getWorldPosition(leg.ankle);
    leg.joints[2].getWorldQuaternion(leg.sole);
    let base=leg.ankle.y-leg.bindAnkle.y;
    if(leg.soleSamples.length) {
      base=Infinity;
      for(const i of leg.soleSamples) {
        feet.shoe.getVertexPosition(i,feet.from);
        base=Math.min(base,feet.shoe.localToWorld(feet.from).y);
      }
    }
    const target=feet.target.copy(leg.ankle);
    const plant=data.restPlant || 0;
    if(plant) {
      const stand=feet.to.set(leg.bindAnkle.x,0,leg.bindAnkle.z).applyQuaternion(actor.quaternion).add(data.restStand);
      target.x=MathUtils.lerp(target.x,stand.x,plant);
      target.z=MathUtils.lerp(target.z,stand.z,plant);
    }
    target.y+=Math.max(0,data.restFloor-base);
    if(plant && base>data.restFloor) target.y-=(base-data.restFloor)*plant;
    if(heel && Number.isFinite(data.restHeelY)) target.y+=MathUtils.clamp(data.restHeelY-base,-.12,.16)*heel;
    if(target.distanceToSquared(leg.ankle)<.000001) continue;
    leg.yaw=actor.rotation.y;
    fitLeg(leg,target,actor,1,feet,heel>.1);
    feet.adjusted=true;
  }
}
