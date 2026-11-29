import {MathUtils,Vector3} from 'three';

// Each grip belongs to its animated fixture. The hand stays on the turner
// during a flip and releases it before Mother leaves for the dresser.
export function restParentHand(actor,role,state,apt,player,dt) {
  const data=actor.userData;
  const besideChild=Math.hypot(player.x-actor.position.x,player.z-actor.position.z)<2.2;
  const cooking=role==='Mother' && state.waypoint===1 && apt.cooking.hasWork;
  const fixture=role==='Mother' ? state.waypoint===2 : state.waypoint===3;
  const atStation=state.rest>0 && (cooking || (fixture && !besideChild));
  if(!atStation) {
    data.contact=null;
    if(!besideChild && data.clip==='Interact') data.clip='Idle';
    return;
  }
  data.clip='Idle';
  const contact=data.contact ??= {point:new Vector3(),weight:0,side:null,touched:false,committed:false};
  contact.cooking=cooking;
  const grip=cooking ? apt.cooking.grip : apt.parentGrips[role];
  grip(contact.point);
  const dx=contact.point.x-actor.position.x,dz=contact.point.z-actor.position.z;
  const facing=Math.atan2(dx,dz)-actor.rotation.y;
  // A resident bumped away from the station simply looks towards it.
  const inReach=Math.hypot(dx,dz)<.80 && Math.cos(facing)>(cooking ? .40 : .86);
  const reach=inReach ? MathUtils.smoothstep(state.rest,0,.38) : 0;
  contact.weight=MathUtils.damp(contact.weight,reach,13,dt);
  if(dt>0 && inReach && role==='Mother' && !cooking && contact.touched && !contact.committed) {
    apt.objects.use('stacked-plates');
    contact.committed=true;
  }
}
