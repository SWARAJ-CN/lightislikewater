import {parentsAtHome} from '../../../../shared/game-data/chapters.js';
import {beginRestExit} from './restMotion.js';
import {clearPath} from './collision.js';

import {reachableRest, restExit} from './restAccess.js';
export {restExit} from './restAccess.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function parentWithinReach(sim, role, level, colliders, range = 1.45) {
  if (level !== 0 && level !== 7) return false;
  const parent = sim.household[role].point;
  return distance(sim.p, parent) <= range && clearPath(sim.p, parent, colliders, .055);
}

export function householdChoices(sim, apt, save, colliders) {
  if (sim.rest) return sim.rest.leaving ? [] : [sim.rest.site.kind === 'sleep'
    ? {key:'wake', label:'Wake up', distance:0} : {key:'stand', label:'Stand up', distance:0}];
  if (save.sailing || sim.jumpState !== 'grounded' || apt.physics.carried) return [];
  if (sim.familyTalk.active) return [{key:'end-talk',label:'End conversation',distance:0}];
  const choices = [];
  for (const role of ['Mother', 'Father']) {
    if (!parentsAtHome(save) || !parentWithinReach(sim, role, save.level, colliders)) continue;
    const key='talk:'+role;
    choices.push({key,role,label:role === 'Mother' ? 'Talk to Mother' : 'Talk to Father',
      distance:distance(sim.p,sim.household[role].point)});
  }
  const floorY = Math.max(0,(sim.height || 0)-.65);
  let nearestSeat = null;
  for (const site of apt.restSites) {
    const choice = reachableRest(sim.p,site,colliders,floorY);
    if (choice && (!nearestSeat || choice.distance < nearestSeat.distance)) nearestSeat = choice;
  }
  if (nearestSeat) choices.push(nearestSeat);
  return choices.sort((a,b)=>a.distance-b.distance);
}

export function nearbyHousehold(sim, apt, save, colliders) {
  return householdChoices(sim,apt,save,colliders)[0] || null;
}

export {startRest, poseRest} from './restMotion.js';

export function leaveRest(sim, actor, colliders, occupants) {
  if (sim.rest.leaving) return true;
  const exit = restExit(sim, colliders, occupants);
  if (!exit) return false;
  // A cancellation on the approach can retrace its floor path immediately.
  if (sim.rest.stage === 'approach' || sim.rest.stage === 'align') {
    const walked = sim.rest.path.slice(0,sim.rest.waypoint).reverse();
    const route = [...walked, exit.point];
    let previous = sim.rest.position;
    if (route.every(next => {
      const clear=clearPath(previous,next,colliders,.23);
      previous=next;
      return clear;
    })) exit.route = route;
  }
  beginRestExit(sim, exit);
  return true;
}
