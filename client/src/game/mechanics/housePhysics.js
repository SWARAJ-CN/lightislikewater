import {World,Body,Box,Sphere,Vec3,Quaternion,Material,ContactMaterial} from 'cannon-es';
import {hullSections,boatFootprint} from './footprint.js';
import {blocked} from './collision.js';

const axisY=new Vec3(0,1,0);
const extent=(w,h,d)=>new Box(new Vec3(w/2,h/2,d/2));
const contains=(box,x,z,r=0)=>Math.abs(x-box.x)<box.w/2+r && Math.abs(z-box.z)<box.d/2+r;

export function createHousePhysics(items, walls, door, panel) {
  const world=new World({gravity:new Vec3(0,-9.81,0),allowSleep:true});
  world.defaultContactMaterial.friction=.55;
  world.defaultContactMaterial.restitution=.13;
  function bodyAt(x,y,z,w,h,d,mass=0) {
    const body=new Body({mass,shape:extent(w,h,d),position:new Vec3(x,y,z),
      linearDamping:.10,angularDamping:.23,sleepSpeedLimit:.085,sleepTimeLimit:.6});
    world.addBody(body);
    return body;
  }
  const floorMaterial=new Material('parquet'), feet=new Material('chair feet');
  bodyAt(0,-.22,0,18.4,.44,10.9).material=floorMaterial;
  world.addContactMaterial(new ContactMaterial(feet,floorMaterial,{friction:0,restitution:.02}));
  const movingSupports=[], chairs=[];
  for(const surface of walls) {
    const {x,z,w,d,h,support}=surface;
    if(support?.userData.pushable) {
      const body=bodyAt(x,h/2,z,w-.04,h,d-.04,5.5);
      body.material=feet;
      body.fixedRotation=true; body.updateMassProperties();
      body.linearDamping=.60;
      chairs.push({body,group:support,surface,h,mass:body.mass});
      continue;
    }
    const body=bodyAt(x,h/2,z,w,h,d);
    if(support) movingSupports.push({body,group:support,h});
  }
  const entry=bodyAt(-3.8,1.36,0,.13,2.72,2.2);
  const pantry=bodyAt(panel.position.x,1.42,panel.position.z,2.82,2.84,.13);
  const boatBody=new Body({type:Body.KINEMATIC,position:new Vec3(0,-20,0)});
  for(const part of hullSections) boatBody.addShape(extent(part.w,.40,part.d),new Vec3(0,.21,part.z));
  world.addBody(boatBody);
  const walkers=[0,1,2,3].map(()=>{
    const body=new Body({type:Body.KINEMATIC,position:new Vec3(0,-20,0)});
    for(const y of [.22,.59,.96]) body.addShape(new Sphere(.21),new Vec3(0,y,0));
    world.addBody(body);
    return body;
  });
  const barriers=walls.filter(b=>b.h>2.7);
  let moored=[];
  let carried=null;
  for(const p of items) {
    const {x,y,z}=p.group.position;
    p.body=bodyAt(x,y,z,p.w,p.h,p.d,p.mass);
    p.body.addEventListener('collide',e=>{
      if(Math.abs(e.contact.getImpactVelocityAlongNormal())>1.2 && world.time-(p.lastImpact ?? -1)>.18) {
        p.lastImpact=world.time;
        physics.onImpact?.(p.name);
      }
    });
  }
  function obstructed(x,z,r=.02) {
    if(blocked(x,z,moored,r)) return true;
    if(barriers.some(b=>contains(b,x,z,r))) return true;
    if(Math.abs(x-pantry.position.x)<1.41+r && Math.abs(z-pantry.position.z)<.065+r) return true;
    const dx=x-entry.position.x,dz=z-entry.position.z,angle=door.rotation.y;
    return Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle))<.065+r && Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle))<1.10+r;
  }
  function nearest(pos) {
    let result=null, closest=1.26;
    for(const p of items) {
      const q=p.body.position, dx=q.x-pos.x,dz=q.z-pos.z,range=Math.hypot(dx,dz);
      if(range>=closest || Math.abs(q.y-(pos.y+.80))>1.12) continue;
      let clear=true;
      for(let s=1;s<=8 && clear;s++) clear=!obstructed(pos.x+dx*s/8,pos.z+dz*s/8);
      if(clear) {result=p;closest=range;}
    }
    return result;
  }
  function lift(p) {
    if (!p || carried) return false;
    carried=p;
    p.body.type=Body.KINEMATIC;
    p.body.collisionResponse=false;
    p.body.velocity.setZero();p.body.angularVelocity.setZero();p.body.wakeUp();
    return true;
  }
  function release(vx=0,vz=0) {
    if(!carried) return;
    const body=carried.body;
    body.type=Body.DYNAMIC;body.collisionResponse=true;
    body.velocity.set(vx*.36,.08,vz*.36);body.angularVelocity.set(vz*.24,0,-vx*.24);
    body.wakeUp();carried=null;
  }
  let surfaceHeight=0;
  const buoyant=[...items,...chairs];
  world.addEventListener('preStep',()=>{
    for(const p of buoyant) {
      if(p===carried) continue;
      const b=p.body,q=b.position;
      const level=typeof surfaceHeight==='function' ? surfaceHeight(q.x,q.z) : surfaceHeight;
      const depth=Math.min(p.h*1.25,Math.max(0,level-q.y+p.h/2));
      if(level<=.04 || depth<=0) continue;
      b.wakeUp();
      b.force.y+=p.mass*(9.81*depth/(p.h*.64)-b.velocity.y*4);
      b.force.x-=b.velocity.x*p.mass*2;
      b.force.z-=b.velocity.z*p.mass*2;
    }
  });
  const upright=new Quaternion();
  function step(dt,{pos,facing,handHeight,vx=0,vz=0,pushX=vx,pushZ=vz,tide=0,boat=null,people=[]}) {
    if(dt<=0) return;
    surfaceHeight=tide;
    if(boat) {
      boatBody.position.copy(boat.position);boatBody.quaternion.copy(boat.quaternion);
      moored=boatFootprint(boat.position.x,boat.position.z,boat.rotation.y);
    } else {boatBody.position.y=-20;moored=[];}
    boatBody.aabbNeedsUpdate=true;
    for(const [i,body] of walkers.entries()) {
      const p=people[i];
      body.position.set(p?.x ?? 0,p?.y ?? -20,p?.z ?? 0);
      body.aabbNeedsUpdate=true;
    }
    for(const {body,group,h} of movingSupports) {
      body.position.y=group.position.y+h/2;
      body.aabbNeedsUpdate=true;
    }
    entry.position.set(door.position.x+1.1*Math.sin(door.rotation.y),1.36,door.position.z+1.1*Math.cos(door.rotation.y));
    entry.quaternion.setFromAxisAngle(axisY,door.rotation.y);
    pantry.position.x=panel.position.x;
    pantry.aabbNeedsUpdate=entry.aabbNeedsUpdate=true;
    for (const p of items) {
      const b=p.body, q=b.position;
      if(p===carried) {
        const reach=.30, dx=Math.sin(facing),dz=Math.cos(facing);
        let x=pos.x,z=pos.z;
        for(let i=1;i<=5;i++) {
          const length=reach*i/5;
          if(obstructed(pos.x+dx*length,pos.z+dz*length,Math.max(p.w,p.d)/2)) break;
          x=pos.x+dx*length;z=pos.z+dz*length;
        }
        let y=handHeight;
        for(const s of walls) if(s.support && contains(s,x,z,Math.max(p.w,p.d)*.5)) y=Math.max(y,s.h+s.support.position.y+p.h/2+.025);
        const blend=1-Math.exp(-dt*15);
        q.set(q.x+(x-q.x)*blend,q.y+(y-q.y)*blend,q.z+(z-q.z)*blend);
        upright.setFromAxisAngle(axisY,facing);
        b.quaternion.slerp(upright,blend,b.quaternion);
        b.aabbNeedsUpdate=true;
      } else {
        const dx=q.x-pos.x,dz=q.z-pos.z,gap=Math.hypot(dx,dz);
        if(gap>.001 && gap<.30+Math.max(p.w,p.d)*.56 && q.y<handHeight && pushX*dx+pushZ*dz>0) {
          b.wakeUp();
          const speed=Math.min(2.1,Math.hypot(pushX,pushZ)*.8);
          b.velocity.x=dx/gap*speed;b.velocity.z=dz/gap*speed;
          b.angularVelocity.x=dz/gap*speed;b.angularVelocity.z=-dx/gap*speed;
        }
      }
    }
    for(const {body,surface,h} of chairs) {
      if(body.position.y<=h/2+.015) {
        // Sliding feet lose speed to dry friction when the player lets go.
        const speed=Math.hypot(body.velocity.x,body.velocity.z);
        const drag=speed>0 ? Math.max(0,1-3.6*dt/speed) : 0;
        body.velocity.x*=drag;body.velocity.z*=drag;
      }
      const dx=body.position.x-pos.x,dz=body.position.z-pos.z;
      const pressure=Math.hypot(pushX,pushZ);
      if(pressure<.06 || pushX*dx+pushZ*dz<=0 || !contains(surface,pos.x,pos.z,.33) || body.position.y-h/2>handHeight) continue;
      body.wakeUp();
      const speed=Math.min(1.05,pressure);
      body.velocity.x=pushX/pressure*speed;
      body.velocity.z=pushZ/pressure*speed;
    }
    world.step(1/60,Math.min(dt,.10),6);
    for(const {body,group,surface,h} of chairs) {
      surface.x=body.position.x;surface.z=body.position.z;
      group.position.set(surface.x,Math.max(0,body.position.y-h/2),surface.z);
    }
    for(const p of items) {
      p.group.position.copy(p.body.position);p.group.quaternion.copy(p.body.quaternion);
    }
  }
  const physics={items,nearest,lift,release,step,get carried(){return carried;}};
  return physics;
}
