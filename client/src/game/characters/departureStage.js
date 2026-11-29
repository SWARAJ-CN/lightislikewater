import {MathUtils, Vector3} from 'three';
import {height,advanceGait} from '../mechanics/locomotion.js';

const paths={
  Father:[[0,-2.14,4.53],[.97,-2.14,4.53],[1.73,-1.86,3.99],[2.86,-1.86,3.99],
    [3.54,-2.41,4.46],[4.30,-2.90,5.16],[4.78,-2.92,5.69],[6.52,-2.94,7.79],
    [7.28,-2.94,8.55],[7.57,-2.94,8.55],[8.87,-2.98,9.76]],
  Mother:[[0,-1.30,4.29],[1.87,-1.30,4.29],[2.66,-1.85,4.65],[3.46,-2.34,5.32],
    [4.63,-2.32,6.63],[6.02,-2.31,8.18],[6.65,-2.31,8.63],[6.87,-2.31,8.63],[8.12,-2.31,9.75]],
  Toto:[[0,-2.00,3.11],[3.91,-2.00,3.11],[4.71,-2.15,3.87],[5.90,-2.88,4.70]],
  Joel:[[0,-1.16,3.01],[4.15,-1.16,3.01],[5.01,-1.42,3.88],[6.16,-2.12,4.73]]
};
const sessions=new WeakMap();
const roles=Object.keys(paths);
const smooth=(time,start,end)=>MathUtils.smoothstep(time,start,end);

// Timed Hermite interpolation. A hold or reversal plants the feet, while a
// corner along the approach to the lift carries the incoming walking speed.
function tangent(keys,i,axis) {
  if(i===0 || i===keys.length-1)return 0;
  const a=keys[i-1],b=keys[i],c=keys[i+1];
  const before=(b[axis]-a[axis])/(b[0]-a[0]),after=(c[axis]-b[axis])/(c[0]-b[0]);
  return before*after>0 ? 2*before*after/(before+after) : 0;
}
function position(keys,time,out) {
  let i=0;
  while(i<keys.length-2 && time>keys[i+1][0])i++;
  const a=keys[i],b=keys[i+1],duration=b[0]-a[0];
  const u=MathUtils.clamp((time-a[0])/duration,0,1),v=1-u;
  const value=axis=>v*v*(1+2*u)*a[axis]+u*u*(3-2*u)*b[axis]+
    duration*(u*v*v*tangent(keys,i,axis)-u*u*v*tangent(keys,i+1,axis));
  return out.set(value(1),0,value(2));
}
function bearing(a,b) {return Math.atan2(b.x-a.x,b.z-a.z);}
function angleMix(from,to,mix) {
  return from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*mix;
}
function hand(actor,state,point,weight,side) {
  if(weight<=.001) {delete actor.userData.departureHand;return;}
  const grip=state.contacts.get(actor) || {point:new Vector3(),side,weight,touched:false,upright:true};
  grip.point.copy(point);grip.side=side;grip.weight=weight;
  grip.grasp=0;
  state.contacts.set(actor,grip);actor.userData.departureHand=grip;
  return grip;
}
function wave(actor,role,state,weight,seconds,side) {
  const h=height[role],sign=side===0 ? 1 : -1;
  const swing=Math.sin(seconds*8);
  const target=state.point.set(sign*(.22+.019*swing)*h,1.01*h,.15*h);
  actor.localToWorld(target);
  const raised=hand(actor,state,target,.98*weight,side);
  if(raised){
    raised.fingerDirection ??= new Vector3();
    raised.fingerDirection.set(sign*(.16+.34*swing),1,.05).normalize().applyQuaternion(actor.quaternion);
  }
}
function opacity(actor,strength,state) {
  actor.userData.departureOpacity=strength;
  if(strength>=1 && !state.materials.has(actor))return;
  let originals=state.materials.get(actor);
  if(!originals){
    originals=new Map();
    actor.traverse(node=>{
      if(!node.isMesh)return;
      for(const mat of Array.isArray(node.material)?node.material:[node.material]){
        if(!originals.has(mat))originals.set(mat,{opacity:mat.opacity,transparent:mat.transparent,depthWrite:mat.depthWrite});
      }
    });
    state.materials.set(actor,originals);
  }
  for(const [mat,base] of originals) {
    const transparent=strength<1 || base.transparent;
    if(mat.transparent!==transparent){mat.transparent=transparent;mat.needsUpdate=true;}
    mat.depthWrite=strength<1 ? false : base.depthWrite;
    mat.opacity=base.opacity*strength;
  }
  actor.visible=strength>.002;
}

function cameraShot(camera,clock,state) {
  const {time:t,beat}=clock, portrait=camera.aspect<.86;
  let lens=portrait?62:48;
  const at=state.point,eye=camera.position;
  if(clock.phase!=='exit' && beat===0) {
    const drift=smooth(t,0,Math.max(1,clock.duration));
    eye.set(-.90-.13*drift,1.57,portrait ? .63 : 1.63+.15*drift);
    at.set(-1.89,1.23,4.43);
  } else if(clock.phase!=='exit') {
    // Reverse onto the boys. Keep the camera between Father's shoulder
    // and the door jamb so the audience sees both faces as they reply.
    eye.set(-1.72+(beat===2?.055:0),1.47,4.48);
    at.set(beat===1?-1.83:-1.28,beat===1?1.11:1.036,3.12);
    lens=portrait?68:46;
  } else {
    const pan=smooth(t,0,3.85),follow=smooth(t,3.85,8.5);
    const wide=portrait?.49:0;
    eye.set(MathUtils.lerp(-.78,-2.60,pan)-.05*follow,1.64+.12*pan-.07*follow,
      MathUtils.lerp(1.53-wide,2.84-wide,pan)+1.24*follow);
    at.set(MathUtils.lerp(-2.30,-2.65,pan),1.22+.21*follow,MathUtils.lerp(4.70,7.08,pan)+2.44*follow);
    lens=(portrait?63:48)-5*follow;
  }
  if(Math.abs(camera.fov-lens)>.01){camera.fov=lens;camera.updateProjectionMatrix();}
  camera.lookAt(at);
}

export function stageDeparture(actors,camera,apt,clock,dt,onCue) {
  let state=sessions.get(apt);
  if(!state){
    state={point:new Vector3(),next:new Vector3(),previous:new Vector3(),materials:new Map(),contacts:new Map(),lastExit:-1};
    sessions.set(apt,state);
  }
  const exit=clock.phase==='exit', t=exit ? clock.time : 0;
  const parents=['Father','Mother'];
  const {grip}=apt.entryway;
  const open=smooth(t,.96,2.26),lever=smooth(t,.68,.93)*(1-smooth(t,1.37,1.66));
  const lift=smooth(t,5.92,6.92)*(1-smooth(t,9.83,10.84));
  apt.entryway.pose(open,lever,lift);
  const elapsed=t-state.lastExit;
  const continuous=exit && dt>0 && state.lastExit>=0 && elapsed>0 && elapsed<.27;
  for(const role of roles){
    const actor=actors[role];if(!actor)continue;
    const keys=paths[role];
    actor.visible=true;
    position(keys,t,actor.position);
    let distance=0;
    if(continuous)distance=position(keys,state.lastExit,state.previous).distanceTo(actor.position);
    if(continuous && distance>.000001){
      const foot=advanceGait(actor,role,distance,elapsed);
      if(foot)onCue?.(foot,role,actor);
    } else if(!exit || elapsed!==0) actor.userData.clip='Idle';
  }
  const {Father:dad,Mother:mum,Toto:toto,Joel:joel}=actors;
  const boys=clock.beat===2 && !exit ? joel : toto;
  for(const role of roles){
    const actor=actors[role];if(!actor)continue;
    const adult=parents.includes(role);
    const other=adult ? boys : clock.beat===2 && !exit ? mum : dad;
    if(!other)continue;
    let yaw=bearing(actor.position,other.position);
    const eye=state.next.copy(other.position);eye.y+=height[adult ? (boys===joel?'Joel':'Toto') : (other===mum?'Mother':'Father')]*.92;
    if(exit && adult){
      const point=actor.position;
      const start=role==='Father' ? .10 : 1.49;
      const final=role==='Father' ? 8.87 : 8.12;
      const aim=state.point;
      if(role==='Mother' && t<1.87)position(paths.Mother,2.28,aim);
      else position(paths[role],Math.min(final,Math.max(t+.22,role==='Father'?3.40:2.30)),aim);
      let walkingYaw=aim.distanceToSquared(point)>.00001 ? bearing(point,aim) : 0;
      if(role==='Father' && t<2.85)walkingYaw=angleMix(bearing(point,grip(aim)),walkingYaw,smooth(t,1.85,2.85));
      yaw=angleMix(yaw,walkingYaw,smooth(t,start,start+.55)*(1-smooth(t,final-.06,final+.60)));
      if(t>start && t<final) {
        eye.set(point.x+Math.sin(yaw)*1.8,height[role]*.9,point.z+Math.cos(yaw)*1.8);
        if(role==='Father' && t<1.97)grip(eye);
      }
    } else if(exit && !adult) {
      const lead=role==='Toto' ? dad : mum;
      if(lead){
        yaw=bearing(actor.position,lead.position);
        eye.copy(lead.position);eye.y=height[role==='Toto'?'Father':'Mother']*.92;
      }
    }
    actor.rotation.y=yaw;
    const gap=Math.hypot(eye.x-actor.position.x,eye.z-actor.position.z);
    actor.userData.lookYaw=MathUtils.clamp(angleMix(0,bearing(actor.position,eye)-yaw,1),-.54,.54);
    actor.userData.lookPitch=MathUtils.clamp(Math.atan2(eye.y-height[role]*.92,gap),-.38,.38);
    if(exit && role==='Father' && t<2.46) {
      const weight=smooth(t,.26,.80)*(1-smooth(t,1.53,1.84));
      const grasp=hand(actor,state,grip(state.point),weight,1);
      if(grasp)grasp.grasp=smooth(t,.52,.89)*(1-smooth(t,1.48,1.78));
    } else if(!adult) {
      const age=clock.time;
      const speaking=clock.beat===(role==='Toto'?1:2);
      const weight=exit ? smooth(t,5.95,6.35)*(1-smooth(t,8.98,9.58)) :
        speaking ? smooth(age,.08,.52)*(1-smooth(age,Math.max(.55,clock.duration-.62),Math.max(.92,clock.duration))) : 0;
      wave(actor,role,state,weight,age,role==='Toto'?1:0);
    } else if(exit && role==='Mother'){
      wave(actor,role,state,smooth(t,8.47,8.81)*(1-smooth(t,9.40,9.75)),t,0);
    } else delete actor.userData.departureHand;
    if(adult) opacity(actor,exit ? 1-smooth(t,role==='Mother'?9.00:9.12,10.06) : 1,state);
  }
  if(continuous){
    for(const [moment,cue] of [[.96,'door-open'],[5.92,'lift-chime'],[9.83,'door-close']]){
      if(state.lastExit<moment && t>=moment)onCue?.(cue);
    }
  }
  state.lastExit=exit?t:-1;
  cameraShot(camera,clock,state);
}

export function resetDeparture(apt,actors) {
  const state=sessions.get(apt);
  if(!state)return;
  for(const actor of Object.values(actors)) {
    if(!actor)continue;
    if(state.materials.has(actor))opacity(actor,1,state);
    delete actor.userData.departureOpacity;delete actor.userData.departureHand;
  }
  apt.entryway.reset();
  sessions.delete(apt);
}
