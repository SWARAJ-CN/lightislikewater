import {MathUtils, Raycaster, Vector3} from 'three';

function gripAt(item, dx, dz) {
  const {group,w,h,d}=item;
  const radius=Math.max(w,d);
  const local=new Vector3(dx*radius,-h*.04,dz*radius);
  const origin=group.localToWorld(local.clone());
  const dir=new Vector3(-dx,0,-dz).transformDirection(group.matrixWorld);
  const hit=new Raycaster(origin,dir,0,radius*1.4).intersectObject(group,true)[0];
  return hit ? group.worldToLocal(hit.point) : local.set(dx*w*.48,0,dz*d*.48);
}

export function propHandholds(item) {
  const {group}=item;
  group.updateWorldMatrix(true,true);
  return [gripAt(item,1,0),gripAt(item,-1,0)];
}

// Keep the selected point attached while an object rocks or floats towards a hand.
const probe=new Vector3();
export function pickupGrip(item,from) {
  if(!item.pickupGrips) {
    item.group.updateWorldMatrix(true,true);
    item.pickupGrips=Array.from({length:8},(_,i)=>{
      const angle=i*Math.PI/4;
      const local=gripAt(item,Math.sin(angle),Math.cos(angle));
      const resolve=out=>item.group.localToWorld(out.copy(local));
      resolve.node=item.group;
      return resolve;
    });
  }
  let best,nearest=Infinity;
  for(const grip of item.pickupGrips) {
    const p=grip(probe);
    const distance=(p.x-from.x)**2+(p.z-from.z)**2;
    if(distance<nearest) {nearest=distance;best=grip;}
  }
  return best;
}

// Test the center, edges and corners against the visible tabletop. This
// leaves space for the crockery, books and lamps already sitting on it.
function topUnder(item, x, z, yaw, supports) {
  const cosine=Math.cos(yaw), sine=Math.sin(yaw);
  const rx=(Math.abs(cosine)*item.w+Math.abs(sine)*item.d)/2;
  const rz=(Math.abs(sine)*item.w+Math.abs(cosine)*item.d)/2;
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(const surface of supports) {
    const {group,body,h}=surface;
    if(!group.userData.placementSurface) continue;
    const box=body.shapes[0].halfExtents;
    if(Math.abs(x-body.position.x)+rx>box.x-.003 || Math.abs(z-body.position.z)+rz>box.z-.003) continue;
    group.updateWorldMatrix(true,true);
    const top=group.position.y+h;
    let highest=top,valid=true;
    for(const a of [-.49,0,.49]) for(const b of [-.49,0,.49]) {
      ray.ray.origin.set(x+cosine*a*item.w+sine*b*item.d,top+.7,z-sine*a*item.w+cosine*b*item.d);
      const hit=ray.intersectObject(group,true)[0];
      if(!hit || Math.abs(hit.point.y-top)>.022) {valid=false;break;}
      highest=Math.max(highest,hit.point.y);
    }
    if(valid) return {surface,y:highest+.001};
  }
  return null;
}

export function placementPoint(p,t,out) {
  const u=MathUtils.smoothstep(t,.08,.70);
  const raised=Math.max(p.start.y,p.end.y+.055);
  const lift=MathUtils.smoothstep(t,0,.22),lower=MathUtils.smoothstep(t,.48,1);
  const top=MathUtils.lerp(p.start.y,raised,lift);
  out.set(MathUtils.lerp(p.start.x,p.end.x,u),MathUtils.lerp(top,p.end.y,lower),MathUtils.lerp(p.start.z,p.end.z,u));
  return out;
}

function tryPlacement(item,pos,facing,scale,supports,free,yaw,onTable) {
  const middle=(onTable ? .50 : .34)*scale+item.d*.36;
  // A book can be close to the front lip of a cluttered table. Try shorter
  // reaches as well as reaching around either side of a lamp.
  const offsets=onTable ? [0,-.085,.060,-.16] : [0,.067,-.047];
  for(const turn of [0,-.25,.25,-.49,.49,-.67,.67]) for(const offset of offsets) {
    const angle=facing+turn,distance=middle+offset;
    const x=pos.x+Math.sin(angle)*distance,z=pos.z+Math.cos(angle)*distance;
    const top=onTable ? topUnder(item,x,z,yaw,supports) : null;
    if(onTable && !top) continue;
    const y=(top?.y ?? 0)+item.h/2+.001;
    if(y-pos.y<-.01 || y-pos.y>1.59*scale) continue;
    const p={item,surface:top?.surface || null,start:new Vector3().copy(item.body.position),
      end:new Vector3(x,y,z),yaw,startRotation:item.body.quaternion.clone(),age:0,weight:1,contact:false,released:false};
    const sample=new Vector3();
    let valid=true;
    for(let i=1;i<=12 && valid;i++) valid=free(p,placementPoint(p,i/12,sample),i/12);
    if(valid) return p;
  }
  return null;
}

export function planPlacement(item,pos,facing,role,supports,free) {
  const scale=role==='Joel' ? 1.22/1.38 : 1;
  const table=tryPlacement(item,pos,facing,scale,supports,free,facing,true);
  if(table) return table;
  // Square the load with the near edge when the carried diagonal would
  // hang over that edge or collide with the lamp beside the empty spot.
  const aligned=Math.round(facing/(Math.PI/2))*(Math.PI/2);
  if(Math.abs(facing-aligned)>.02) {
    const squared=tryPlacement(item,pos,facing,scale,supports,free,aligned,true);
    if(squared) return squared;
  }
  return tryPlacement(item,pos,facing,scale,supports,free,facing,false);
}
