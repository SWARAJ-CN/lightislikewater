import {Vector3} from 'three';
import {blocked, clearPath} from './collision.js';

const radius = .235;
// Distances are measured from the centre of the walking capsule. Leave just
// enough space to turn at the lip, including between adjacent sofa cushions.
const maxFurnitureGap = radius + .245;
const maxAlignmentStep = .40;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const floorPoint = mark => {
  const point = mark.getWorldPosition(new Vector3());
  point.y = 0;
  return point;
};
const onFloor = point => Math.abs(point.x) <= 8.75 && Math.abs(point.z) <= 4.98;

function clearance(point,box) {
  const dx=point.x-box.x, dz=point.z-box.z, c=Math.cos(box.angle||0), s=Math.sin(box.angle||0);
  return Math.hypot(Math.max(0,Math.abs(c*dx-s*dz)-box.w/2),
    Math.max(0,Math.abs(s*dx+c*dz)-box.d/2));
}

export function reachableRest(p,site,colliders,floorY=0) {
  const gap = clearance(p,site.collider);
  if (gap > maxFurnitureGap || gap < .12) return null;
  const edge = site.edge.getWorldPosition(new Vector3());
  const height = edge.y-floorY;
  if (height < .12 || height > (site.kind==='sleep' ? 1.03 : .84)) return null;

  const barriers = colliders.filter(box=>box.support!==site.support);
  if (!clearPath(p,edge,barriers,radius)) return null;
  let nearest = null;
  for (const mark of [site.approach,...site.alternateApproaches]) {
    const approach = floorPoint(mark);
    const step = distance(p,approach);
    if (step > maxAlignmentStep || (nearest && step >= nearest.length)) continue;
    if (!onFloor(approach) || !clearPath(p,approach,colliders,radius) ||
        !clearPath(approach,edge,barriers,radius)) continue;
    const seat = mark===site.approach ? site : Object.assign(Object.create(site),{approach:mark});
    nearest = {site:seat,key:site.key,label:site.label,distance:distance(p,edge),route:[approach],length:step};
  }
  return nearest;
}

export function restExit(sim,colliders,occupants) {
  const {site}=sim.rest, anchor=floorPoint(site.edge), approach=floorPoint(site.approach);
  const occupied=colliders.concat(occupants.map(p=>({x:p.x,z:p.z,w:.32,d:.32})));
  const barriers=occupied.filter(box=>box.support!==site.support);
  const saved=new Vector3(sim.p.x,0,sim.p.z);
  // Stand facing the open side of the seat. Only search nearby if somebody
  // walked into the usual landing spot or the furniture drifted during rest.
  const direction=Math.atan2(approach.x-anchor.x,approach.z-anchor.z);
  for(const radiusOffset of [0,.26,.48,.70,.90]) {
    for(const turn of (radiusOffset ? [0,.78,-.78,1.57,-1.57,2.35,-2.35,Math.PI] : [0])) {
      const start=new Vector3(approach.x+radiusOffset*Math.sin(direction+turn),0,
        approach.z+radiusOffset*Math.cos(direction+turn));
      if(!onFloor(start) || blocked(start.x,start.z,occupied,radius) ||
          !clearPath(anchor,start,barriers,.18)) continue;
      const back = distance(start,saved) <= maxAlignmentStep && onFloor(saved) &&
        clearPath(start,saved,occupied,radius);
      return {point:back ? saved : start,route:back && distance(start,saved)>.04 ? [start,saved] : [start]};
    }
  }
  return null;
}
