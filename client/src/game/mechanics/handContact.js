import {MathUtils, Vector3} from 'three';
import {blocked, clearPath} from './collision.js';

export function touchPoint(node, x=0, y=0, z=0) {
  const local = new Vector3(x,y,z);
  const resolve = out => node.localToWorld(out.copy(local));
  resolve.node = node;
  return resolve;
}

// Find the short step a child can actually take before reaching. A cupboard
// or table can support the target, but it still blocks the child's feet.
export function handApproach(from, target, colliders, role, ground=0) {
  const scale = role==='Joel' ? 1.22/1.38 : 1;
  const height = target.y-ground;
  if (height < -.025 || height > 1.59*scale) return null;
  const angle = Math.atan2(from.x-target.x,from.z-target.z);
  const distance = Math.hypot(from.x-target.x,from.z-target.z);
  const high = MathUtils.smoothstep(height,1.13*scale,1.57*scale);
  const limit = (.80-.27*high)*scale;
  if (distance > limit+.84) return null;
  const endpoint = new Vector3();
  if (distance >= .14 && distance <= Math.min(.38*scale,limit) && !blocked(from.x,from.z,colliders,.231)) return endpoint.copy(from);
  let best = null, score = Infinity;
  for (const offset of [0,.35,-.35,.70,-.70,1.05,-1.05,1.52,-1.52]) {
    const dx=Math.sin(angle+offset), dz=Math.cos(angle+offset);
    for (let radius=.32*scale;radius<=limit+.0001;radius+=.035) {
      endpoint.set(target.x+dx*radius,from.y,target.z+dz*radius);
      const travel=Math.hypot(endpoint.x-from.x,endpoint.z-from.z);
      if(travel>.84 || travel+radius*2.6>=score || Math.abs(endpoint.x)>8.75 || Math.abs(endpoint.z)>4.98) continue;
      if(blocked(endpoint.x,endpoint.z,colliders,.242) || !clearPath(from,endpoint,colliders,.24)) continue;
      best=endpoint.clone();score=travel+radius*2.6;
    }
  }
  // The current stance can already be against a counter. Preserve that spot
  // when its reachable rim offers no room for another footstep.
  return best || (distance<=limit && distance>=.10 && !blocked(from.x,from.z,colliders,.231) ? from.clone() : null);
}

export function reachableHand(from,resolve,colliders,role,ground,id) {
  const point=resolve(new Vector3());
  const approach=handApproach(from,point,colliders,role,ground);
  if (!approach) return null;
  const reachHeight=Math.min(point.y,ground+(role==='Toto' ? 1.13 : 1));
  const barriers=colliders.filter(box=>{
    if(box.smallProp || box.isDoor && id==='door' || box.isPanel && ['passage','recipe-books'].includes(id)) return false;
    if(!box.support) return true;
    if(box.h+box.support.position.y<=reachHeight+.025) return false;
    for(let part=resolve.node;part;part=part.parent) if(part===box.support) return false;
    return true;
  });
  return clearPath(approach,point,barriers,.008) ? approach : null;
}

export function beginHandContact(sim, actor, resolve, approach, effect, hold=.48) {
  if (!resolve || !approach || sim.contact) return false;
  const point=resolve(new Vector3());
  const touch={resolve,point,approach,actor,time:0,weight:0,arrived:false,
    touched:false,committed:false,effect,hold,side:null};
  sim.contact=touch;
  actor.userData.contact=touch;
  return true;
}

export function clearHandContact(sim) {
  if(sim.contact) sim.contact.actor.userData.contact=null;
  sim.contact=null;
}

// The rig reports the distance of its posed contact pad. Movement, sound and
// inventory changes are committed together on the first frame it touches.
export function advanceHandContact(sim, actor, dt, colliders, cancel) {
  const c=sim.contact;
  if (!c) return;
  if (cancel || actor!==c.actor) {clearHandContact(sim);return;}
  c.resolve(c.point);
  const dx=c.approach.x-sim.p.x,dz=c.approach.z-sim.p.z,d=Math.hypot(dx,dz);
  if (!c.arrived && d>.018) {
    const step=Math.min(dt*.96,d);
    const nx=sim.p.x+dx*step/d,nz=sim.p.z+dz*step/d;
    if (blocked(nx,nz,colliders,.237)) {clearHandContact(sim);return 'blocked';}
    sim.p.x=nx;sim.p.z=nz;sim.facing=Math.atan2(dx,dz);
    return;
  }
  c.arrived=true;
  sim.facing=Math.atan2(c.point.x-sim.p.x,c.point.z-sim.p.z);
  const angle=Math.atan2(Math.sin(sim.facing-actor.rotation.y),Math.cos(sim.facing-actor.rotation.y));
  if (Math.abs(angle)>.40 && c.time===0) return;
  c.time+=dt;
  if (!c.committed && c.touched) {
    c.committed=true;
    c.releaseAt=c.time+c.hold;
    c.effect();
  }
  const release=c.releaseAt ?? 1.2;
  c.weight=MathUtils.smoothstep(c.time,0,.30)*(1-MathUtils.smoothstep(c.time,release,release+.28));
  if (c.time>=release+.28) {
    clearHandContact(sim);
    return c.committed ? 'done' : 'missed';
  }
}
