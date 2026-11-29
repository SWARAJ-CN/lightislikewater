import {MathUtils, Vector3} from 'three';
import {landmarks} from '../../../../shared/game-data/chapters.js';
import {incidentalLines} from '../../../../shared/game-data/scenes.js';
import {clearPath, blocked} from './collision.js';
import {doorFootprint} from './footprint.js';
import {touchPoint} from './handContact.js';
import {householdChoices} from './householdActions.js';

const point = new Vector3();
const storyGrips = new WeakMap();
const labels = {
  photo: 'Look at the family photograph', shell: 'Listen to the garden shell',
  star: 'Sight through the sextant', compass: 'Read the pocket compass'
};

// These points follow the same moving hinges, covers and dials that the player sees.
export function storyContact(id,apt,from,level) {
  let grips=storyGrips.get(apt);
  if(!grips) {
    const {bed,compass,star,shell,passage}=apt.collectibles;
    grips={
      doorLeft:touchPoint(apt.door,-.181,1.17,1.92), doorRight:touchPoint(apt.door,.181,1.17,1.92),
      switch:touchPoint(apt.rocker,0,0,.025), bed:touchPoint(bed,0,.069,.176),
      compass:touchPoint(compass,0,.025,-.129), star:touchPoint(star.userData.frame,.065,.012,-.02),
      shell:touchPoint(shell,0,.024,.038), passage:touchPoint(passage,0,-.06,.079),
      book:apt.objects.contact('atlas-pages'), lantern:apt.objects.contact('sitting-room-lamp'),
      dresser:touchPoint(apt.blotter)
    };
    storyGrips.set(apt,grips);
  }
  switch(id) {
    case 'door': return apt.door.worldToLocal(point.copy(from)).x<0 ? grips.doorLeft : grips.doorRight;
    case 'kitchen': return level===2 ? grips.dresser : null;
    default: return grips[id] || null;
  }
}

function storyObjects(sim, apt, save, colliders) {
  const options = [];
  function offer(id, label, position, range = 1.5, support, ownCollider) {
    const contact=storyContact(id,apt,sim.p);
    if(contact) position=contact(point);
    const distance = Math.hypot(sim.p.x-position.x, sim.p.z-position.z);
    if (distance > range) return;
    const barriers = colliders.filter(box => box !== ownCollider && (!support || box.support !== support));
    if (clearPath(sim.p, position, barriers, .035)) options.push({id, key:'story:'+id, label, distance, kind:'story',contact});
  }
  offer('photo', labels.photo, landmarks.photo);
  offer('window', 'Look out over Madrid',landmarks.window);
  offer('kitchen', 'Listen by the kitchen dresser',landmarks.kitchen);
  offer('switch', 'Use the brass switch', landmarks.switch);
  const doorCollider = colliders.find(box => box.isDoor);
  apt.door.localToWorld(point.set(0,1.17,1.75));
  offer('door', sim.open ? 'Close the bedroom door' : 'Open the bedroom door', point, 1.5, null, doorCollider);
  for (const [id, item] of Object.entries(apt.collectibles)) {
    if (!item.visible || (id==='shell' && save.treasures.includes('Garden shell')) ||
        (id==='compass' && save.treasures.includes('Pocket compass'))) continue;
    const label = id === 'bed' ? (sim.boxOpen ? 'Close the memory box' : 'Open the memory box')
      : id === 'passage' ? 'Try the pantry latch' : labels[id];
    item.getWorldPosition(point);
    // The latch is mounted on the face of the moving panel.
    if (id==='passage') point.z+=.22;
    offer(id,label,point,1.65,item.parent,item.userData.collider);
  }
  return options;
}

// Seats and people remain easy to select in furnished corners. Every other
// reachable item can be selected explicitly without advancing the current quest.
export function roomChoices(sim, apt, save, colliders, activeQuest) {
  const household = householdChoices(sim, apt, save, colliders).map(option => ({
    ...option, kind:'household', key:'home:'+option.key
  }));
  if (sim.rest || sim.familyTalk.active || save.sailing || sim.jumpState!=='grounded' || apt.physics.carried) return household;
  // Footpaths go around small props. A hand can reach across a compass or
  // a sketchbook to the rest of the tabletop. Walls and furniture still occlude it.
  const reachBarriers=colliders.filter(box=>!box.smallProp);
  const items = apt.objects.nearby(sim.p, reachBarriers, save).map(option => ({...option,kind:'furnishing',key:'prop:'+option.id}));
  const story = storyObjects(sim,apt,save,reachBarriers).filter(option => option.id!==activeQuest);
  return household.concat([...items,...story].sort((a,b)=>a.distance-b.distance || a.key.localeCompare(b.key)));
}

export function selectedChoice(sim, options) {
  const selected = options.find(option=>option.key===sim.selectedObject);
  if (!selected) sim.selectedObject=null;
  return selected || options[0];
}

export function useStoryObject(id, sim, apt, save) {
  switch (id) {
    case 'door':
      if (sim.open && blocked(sim.p.x,sim.p.z,[doorFootprint(apt.door,0)],.3)) {
        return {hint:'Step clear of the doorway to close it.'};
      }
      sim.open=!sim.open;
      return {hint:sim.open ? 'The bedroom door swings open.' : 'The bedroom door clicks shut.',
        sound:sim.open ? 'door-open' : 'door-close', event:sim.open ? 'door_open' : 'door_close'};
    case 'switch':
      if (!save.free && (save.level===0 || save.level===1 && save.step===0)) return {hint:'The brass switch hums softly.',sound:'switch'};
      return {light:save.light>0 ? 0 : 1,sound:'switch'};
    case 'bed':
      sim.boxOpen=!sim.boxOpen;
      return {line:sim.boxOpen ? incidentalLines.bed : '',sound:sim.boxOpen ? 'door-open' : 'door-close'};
    case 'compass':
      sim.compassTime=1.45;
      return {hint:'The red needle swings back to north.',sound:'ui'};
    case 'star':
      sim.sextantTime=1.5;
      return {hint:'The two mirrors bring the horizon into view.',sound:'ui'};
    case 'shell':
      return {hint:'A hush like the sea comes from the shell.',sound:'shell'};
    case 'passage':
      sim.latchTime=.45;
      return {hint:'The brass ring rattles against the panel.',sound:'ui'};
    case 'photo':
    case 'window':
    case 'kitchen':
      return {line:incidentalLines[id],sound:'ui'};
  }
}

export function animateKeepsakes(sim, apt, dt) {
  const {bed,compass,star,passage}=apt.collectibles;
  const lid=bed.userData.lid;
  lid.rotation.x=MathUtils.damp(lid.rotation.x,sim.boxOpen ? -1.45 : 0,7,dt);
  sim.compassTime=Math.max(0,sim.compassTime-dt);
  compass.userData.needle.rotation.y=Math.sin((1.45-sim.compassTime)*15)*sim.compassTime*.52;
  sim.sextantTime=Math.max(0,sim.sextantTime-dt);
  star.userData.frame.rotation.y=Math.sin(Math.PI*sim.sextantTime/1.5)*.6;
  sim.latchTime=Math.max(0,sim.latchTime-dt);
  passage.rotation.x=Math.sin((.45-sim.latchTime)*32)*sim.latchTime*.52;
}
