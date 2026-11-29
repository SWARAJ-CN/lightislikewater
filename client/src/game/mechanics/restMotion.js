import {MathUtils, Vector3} from 'three';
import {advanceGait, height, turn} from './locomotion.js';

const edge = new Vector3(), anchor = new Vector3(), approach = new Vector3();
const planar = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const ease = MathUtils.smoothstep;

// Positions in the motion clips use the surface below the pelvis as their
// origin. The same clock moves the root onto the surface and samples the rig.
export function seatTransfer(phase) {
  return ease(phase,.14,.74);
}

function restMarkers(rest,floor) {
  const {site} = rest;
  site.anchor.getWorldPosition(anchor);
  (site.edge || site.anchor).getWorldPosition(edge);
  site.approach.getWorldPosition(approach);
  if(rest.leaving && rest.exitPath?.length && rest.stage==='transfer') {
    const released = rest.exitPhase ? 1-rest.time/rest.exitPhase : 1;
    approach.lerp(rest.exitPath[0],ease(released,0,.65));
  }
  const gap = planar(edge,approach);
  const reach = Math.min(1,(rest.role==='Joel' ? .32 : .36)/Math.max(.001,gap));
  rest.stand.lerpVectors(edge,approach,reach);
  rest.stand.y=floor;
}

export function startRest(sim,site,actor,moving,route,role='Toto') {
  const path = (route?.length ? route : [site.approach.getWorldPosition(new Vector3())]).map(p=>p.clone());
  // A child already between the aisle marker and the cushion can turn at the
  // lip. Visiting the marker first would take a step away from the seat.
  (site.edge || site.anchor).getWorldPosition(edge);
  const aisle = path[path.length-1];
  const dx = aisle.x-edge.x, dz = aisle.z-edge.z;
  const px = sim.p.x-edge.x, pz = sim.p.z-edge.z;
  const depth = dx*px+dz*pz, span2 = dx*dx+dz*dz;
  if (path.length===1 && depth>=0 && depth<=span2 && Math.abs(dx*pz-dz*px)<.14*Math.sqrt(span2)) {
    path.pop();
  }
  sim.rest = {site,role,path,waypoint:0,stage:'approach',time:0,leaving:false,swap:false,
    waitForRelease:moving,position:actor.position.clone(),stand:new Vector3(),
    yaw:actor.rotation.y,clip:actor.userData.clip || 'Idle'};
  sim.motor.velocity.set(0,0);
  sim.interact=0;
  sim.trail.length=0;
}

export function beginRestExit(sim,exit) {
  const rest = sim.rest;
  rest.exitPath=exit.route.map(p=>p.clone());
  rest.exitPhase=rest.time;
  rest.leaving=true;
  if(rest.stage!=='transfer') {
    rest.stage='depart';
    rest.waypoint=0;
  }
  sim.p.set(exit.point.x,0,exit.point.z);
}

function stepToward(rest,actor,point,floor,dt) {
  const distance = planar(actor.position,point);
  const travel = Math.min(distance,height[rest.role]*1.1*dt);
  const heading = Math.atan2(point.x-actor.position.x,point.z-actor.position.z);
  if(distance>.006) {
    turn(actor,heading,dt,7);
    const fraction=travel/distance;
    actor.position.x+=(point.x-actor.position.x)*fraction;
    actor.position.z+=(point.z-actor.position.z)*fraction;
  }
  actor.position.y=floor;
  return advanceGait(actor,rest.role,travel,dt);
}

function transfer(rest,actor,floor,dt) {
  const sleep=rest.site.kind==='sleep';
  rest.time=MathUtils.clamp(rest.time+(rest.leaving ? -dt : dt)/(sleep ? 3.15 : 1.05),0,1);
  const phase=rest.time;
  const sitting=sleep ? Math.min(1,phase/.32) : phase;
  const seated=seatTransfer(sitting);
  // Lift the hips above the front lip before bearing weight on the cushion.
  actor.position.lerpVectors(rest.stand,edge,ease(sitting,.30,.78));
  actor.position.y=MathUtils.lerp(floor,edge.y,seated);
  // Two small pushes with the hands move the pelvis back along the mattress.
  // The legs clear the footboard before the first push. The sternum and neck
  // lower together only after the second push, once the pillow is in reach.
  const scoot=sleep ? .51*ease(phase,.40,.58)+.49*ease(phase,.59,.77) : 0;
  actor.position.lerp(anchor,scoot);
  actor.position.y+=Math.sin(Math.PI*seated)*(.054+.23*Math.max(0,edge.y-floor-.4));
  if(sleep && scoot>0 && rest.site.mattress) {
    const strip=rest.site.mattress, along=scoot*(strip.length-1);
    const i=Math.min(Math.floor(along),strip.length-2);
    const low=strip[i].getWorldPosition(approach).y;
    const high=strip[i+1].getWorldPosition(approach).y;
    actor.position.y=MathUtils.lerp(low,high,ease(along-i,0,1));
  }
  if(sleep) actor.position.y+=.012*(Math.sin(Math.PI*ease(phase,.40,.58))+Math.sin(Math.PI*ease(phase,.59,.77)));
  const startYaw=rest.site.edgeYaw ?? rest.site.yaw;
  const turnToBed=Math.atan2(Math.sin(rest.site.yaw-startYaw),Math.cos(rest.site.yaw-startYaw));
  actor.rotation.y=startYaw+scoot*turnToBed;
  const data=actor.userData;
  data.clip=sleep ? 'Sleep' : 'Sit';
  data.restPhase=phase;
  data.restPalms=sleep ? rest.site.palms : null;
  data.restStand=rest.stand;
  data.restFloor=floor;
  const heel=rest.site.heels?.[rest.role];
  data.restHeelY=heel ? heel.getWorldPosition(approach).y : undefined;
  data.restPillowRise=rest.site.pillow ? rest.site.pillow.getWorldPosition(approach).y-anchor.y : 0;
  data.restPlant=1-ease(sitting,.30,.76);
  data.turnRate=0;
  if(rest.leaving && phase===0) {rest.stage='depart';rest.waypoint=0;}
}

export function poseRest(sim,actor,floor,dt) {
  const rest=sim.rest;
  // The simulation places the active root at its saved, walkable location
  // each tick. Resume from the last visible pose, including when paused.
  actor.position.copy(rest.position);
  actor.rotation.y=rest.yaw;
  actor.userData.clip=rest.clip;
  if(!dt) return null;
  restMarkers(rest,floor);
  let contact=null;
  if(rest.stage==='approach' || rest.stage==='depart') {
    const exiting=rest.stage==='depart';
    const route=exiting ? rest.exitPath : rest.path;
    if(!exiting && route.length) route[route.length-1].copy(approach);
    const mark=route[rest.waypoint] || rest.stand;
    contact=stepToward(rest,actor,mark,floor,dt);
    actor.userData.restPhase=undefined;
    actor.userData.restPalms=null;
    actor.userData.restStand=null;
    if(planar(actor.position,mark)<.008) {
      if(rest.waypoint<route.length) rest.waypoint++;
      if(exiting && rest.waypoint>=route.length) {
        actor.position.set(sim.p.x,floor,sim.p.z);
        actor.userData.clip='Idle';
        sim.facing=actor.rotation.y;
        sim.swapOnLanding=rest.swap;
        sim.rest=null;
      } else if(!exiting && mark===rest.stand) rest.stage='align';
    }
  } else if(rest.stage==='align') {
    actor.position.copy(rest.stand);
    const heading=rest.site.edgeYaw ?? rest.site.yaw;
    turn(actor,heading,dt,5.4);
    actor.userData.clip='Idle';
    if(Math.cos(actor.rotation.y-heading)>.999) rest.stage='transfer';
  } else transfer(rest,actor,floor,dt);
  rest.position.copy(actor.position);
  rest.yaw=actor.rotation.y;
  rest.clip=actor.userData.clip;
  return contact;
}
