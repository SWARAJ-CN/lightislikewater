import {MathUtils, Vector2, Vector3} from 'three';
import {slide} from './collision.js';

export const height = {Toto:1.38, Joel:1.22, Mother:1.65, Father:1.79};
const gravity = 9.81;

export function beginJump(state, role, speed) {
  if (state.jumpState !== 'grounded') return;
  const running = MathUtils.smoothstep(speed, .8, 3.25);
  state.preparation = MathUtils.lerp(.15, .095, running);
  state.recovery = MathUtils.lerp(.205, .125, running);
  state.launchSpeed = Math.sqrt(2 * gravity * height[role] * (.215 + .04 * running));
  state.jumpTime = 0;
  state.jumpPhase = 0;
  state.jumpState = 'preparing';
}

// The Jump clip plants and pushes to phase .18, then touches down at .78.
// Drive the pose and contact events from the same ballistic clock.
export function advanceJump(state, dt) {
  const previous = state.jumpState;
  if (previous === 'grounded') return null;
  state.jumpTime += dt;
  const flight = 2 * state.launchSpeed / gravity;
  const airTime = state.jumpTime - state.preparation;
  if (airTime < 0) {
    state.jumpPhase = .18 * state.jumpTime / state.preparation;
  } else if (airTime < flight) {
    state.jumpState = 'airborne';
    state.jumpPhase = .18 + .60 * airTime / flight;
    state.jump = airTime * (state.launchSpeed - .5 * gravity * airTime);
    if (previous === 'preparing') return 'takeoff';
  } else {
    state.jump = 0;
    const settle = Math.min(1, (airTime - flight) / state.recovery);
    state.jumpState = settle < 1 ? 'landing' : 'grounded';
    state.jumpPhase = .78 + .22 * settle;
    if (previous === 'airborne') return 'land';
  }
  return null;
}

export function motor() {
  return {velocity:new Vector2(), desired:new Vector2()};
}

export function moveCharacter(position, motor, x, z, speed, dt, obstacles, airborne = false, radius = .24) {
  const beforeX=position.x, beforeZ=position.z;
  const target=motor.desired.set(x,z).clampLength(0,1).multiplyScalar(speed);
  const braking=target.lengthSq()<motor.velocity.lengthSq() || target.dot(motor.velocity)<0;
  // Releasing the stick in the air preserves launch momentum. A new
  // direction can trim the jump but cannot reverse it like a planted foot.
  if (airborne && target.lengthSq()<.0001) target.copy(motor.velocity);
  const acceleration=airborne ? 1.8 : braking ? 12 : 8.5;
  const delta=target.sub(motor.velocity);
  const rampTime=Math.min(dt,delta.length()/acceleration);
  delta.clampLength(0,acceleration*dt);
  motor.velocity.add(delta);
  // Integrate the acceleration ramp, including a partial frame at cruising speed.
  slide(position,motor.velocity.x*dt-.5*delta.x*rampTime,motor.velocity.y*dt-.5*delta.y*rampTime,obstacles,radius);
  const dx=position.x-beforeX, dz=position.z-beforeZ;
  if (Math.abs(dx)<.00001) motor.velocity.x=0;
  if (Math.abs(dz)<.00001) motor.velocity.y=0;
  return Math.hypot(dx,dz);
}

export function turn(actor, angle, dt, rate=7) {
  const diff=angle-actor.rotation.y;
  const step=MathUtils.clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-rate*dt,rate*dt);
  actor.rotation.y+=step;
  actor.userData.turnRate=MathUtils.damp(actor.userData.turnRate || 0,step/Math.max(dt,.001),9,dt);
}

// The same stride lengths and heel-contact phases are used by the authored IK clips.
export function advanceGait(actor, role, distance, dt) {
  const a=actor.userData;
  const pace=distance/Math.max(dt,.001);
  const oldPace=a.pace || 0;
  a.pace=MathUtils.damp(oldPace,pace,14,dt);
  a.lean=MathUtils.damp(a.lean || 0,MathUtils.clamp((a.pace-oldPace)/Math.max(dt,.001)*.018,-.1,.10),9,dt);
  // The mixer samples both clips at one heel-strike phase. Match the length
  // of each cycle to their blend so neither foot slips during acceleration.
  a.runBlend=MathUtils.smoothstep(a.pace/height[role],1.17,1.84);
  // At a cupboard or on the last step up to a brother, shorten the stride
  // instead of stretching a whole walking cycle over several seconds.
  a.strideScale=MathUtils.clamp(a.pace/(height[role]*.70),.13,1);
  a.clip=pace<.045 ? 'Idle' : a.runBlend>=.5 ? 'Run' : 'Walk';
  const previous=a.phase || 0;
  const phase=previous+distance/(height[role]*MathUtils.lerp(.73,1.22,a.runBlend)*a.strideScale);
  a.phase=phase%1;
  if (Math.floor(phase*2)===Math.floor(previous*2)) return null;
  return a.phase<.5 ? 'left' : 'right';
}

export function followTrail(sim,dt,colliders) {
  const p=sim.p, buddy=sim.buddy, trail=sim.trail;
  if (!trail.length || trail.at(-1).distanceTo(p)>.19) trail.push(p.clone());
  while (trail.length>1 && buddy.distanceTo(trail[0])<.34) trail.shift();
  const target=trail[0] || p, gap=p.distanceTo(buddy);
  const distance=buddy.distanceTo(target);
  const speed=Math.min(3.55,Math.max(0,(gap-.78)*2.55), distance/dt);
  const moving=speed>.06 && distance>.025;
  return moveCharacter(buddy,sim.followMotor,moving ? (target.x-buddy.x)/distance : 0,
    moving ? (target.z-buddy.z)/distance : 0,speed,dt,colliders,false,.18);
}

const routes={
  Mother:[[7.70,1.80,Math.PI/2],[6.9,2.57,0],[5.4,2.2,-2.3],[6.9,.55,1.55]],
  Father:[[1.42,-.36,.049],[1.25,-2.02,-1.4],[1.6,-4.22,Math.PI],[1.65,-1.24,2.5],[2.66,.33,1.6]]
};
export function household(role) {
  const [x,z]=routes[role][0];
  return {point:new Vector3(x,0,z), motor:motor(), waypoint:1, rest:role==='Mother' ? 9.4 : 24};
}
export function updateParent(actor,role,state,player,dt,obstacles,floor) {
  let contact=null;
  const route=routes[role], [x,z]=route[state.waypoint];
  const dx=x-state.point.x,dz=z-state.point.z,dist=Math.hypot(dx,dz);
  if (state.rest<=0 && dist<.16) {
    state.rest=role==='Mother' ? (state.waypoint===0 ? 9.4 : 2.3) : 2.85;
    if(role==='Father' && state.waypoint===0) state.rest=24;
    state.waypoint=(state.waypoint+1)%route.length;
    state.motor.velocity.set(0,0);
  }
  state.watching=role==='Father' && state.rest>0 && state.waypoint===1;
  if (state.rest>0) {
    state.rest-=dt;
    const station=route[(state.waypoint+route.length-1)%route.length];
    const near=state.point.distanceTo(player)<2.2 && !(role==='Mother' && state.waypoint===1);
    turn(actor,near && !state.watching ? Math.atan2(player.x-state.point.x,player.z-state.point.z) : station[2],dt,2.9);
    actor.userData.clip=state.rest>.8 ? 'Interact' : 'Idle';
  } else {
    const distance=moveCharacter(state.point,state.motor,dx/Math.max(.01,dist),dz/Math.max(.01,dist),
      Math.min(role==='Mother' ? .80 : .93,dist*2.8),dt,obstacles,false,.20);
    turn(actor,Math.atan2(dx,dz),dt,3.1);
    contact=advanceGait(actor,role,distance,dt);
  }
  if (dt>0) makeSpace(state.point,player,obstacles,.43);
  actor.position.set(state.point.x,floor,state.point.z);
  return contact;
}

// A circular personal space allows shoulders to pass without intersecting.
export function makeSpace(position, other, obstacles, radius) {
  const dx=position.x-other.x,dz=position.z-other.z,d=Math.hypot(dx,dz);
  if (d>=radius) return;
  const correction=radius-d;
  slide(position,d>.001 ? dx/d*correction : correction,d>.001 ? dz/d*correction : 0,obstacles,.19);
}
