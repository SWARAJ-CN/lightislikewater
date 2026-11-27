import {hullCurve} from './hull.js';

// Narrow hull sections follow the timber outline while allowing the pointed ends
// to approach a wall more closely than a single rectangle would.
export const hullSections=Array.from({length:10},(_,i)=>{
  const a=hullCurve.getPoint(i/10),b=hullCurve.getPoint((i+1)/10),m=hullCurve.getPoint((i+.5)/10);
  return {z:(a.z+b.z)/2,w:2*(Math.max(a.x,b.x,m.x)+.029),d:b.z-a.z+.015};
});
export function boatFootprint(x,z,angle) {
  const sin=Math.sin(angle),cos=Math.cos(angle);
  return hullSections.map(part=>({x:x+sin*part.z,z:z+cos*part.z,w:part.w,d:part.d,angle}));
}
export function doorFootprint(door,angle=door.rotation.y) {
  return {x:door.position.x+1.1*Math.sin(angle),z:door.position.z+1.1*Math.cos(angle),w:.22,d:2.22,angle};
}
export function intersectBoxes(a,b) {
  const dx=a.x-b.x,dz=a.z-b.z;
  if(Math.abs(dx)>a.w/2+a.d/2+b.w/2+b.d/2 || Math.abs(dz)>a.w/2+a.d/2+b.w/2+b.d/2) return false;
  const aa=a.angle||0,ba=b.angle||0;
  const c=Math.abs(Math.cos(aa-ba)),s=Math.abs(Math.sin(aa-ba));
  for(const [angle,w,d,ow,od] of [[aa,a.w,a.d,b.w,b.d],[ba,b.w,b.d,a.w,a.d]]) {
    const cos=Math.cos(angle),sin=Math.sin(angle);
    if(2*Math.abs(cos*dx-sin*dz)>=w+c*ow+s*od || 2*Math.abs(sin*dx+cos*dz)>=d+s*ow+c*od) return false;
  }
  return true;
}
export const hullBlocked=(x,z,angle,obstacles)=>boatFootprint(x,z,angle).some(part=>obstacles.some(b=>intersectBoxes(part,b)));
export function moveHull(pos,heading,target,distance,obstacles) {
  const turn=Math.atan2(Math.sin(target-heading),Math.cos(target-heading));
  const steps=Math.max(1,Math.ceil((Math.abs(distance)+Math.abs(turn)*1.4)/.055));
  for(let i=0;i<steps;i++) {
    const next=heading+turn/steps;
    if(!hullBlocked(pos.x,pos.z,next,obstacles)) heading=next;
    else if(Math.abs(turn)>1e-6) {
      // A tip touching a wall acts as a pivot. Let the centre yield by at most
      // the arc swept by that tip, provided the whole hull can move there.
      const give=1.43*Math.abs(turn/steps);
      for(let i=0;i<8;i++) {
        const x=pos.x+give*Math.cos(i*Math.PI/4),z=pos.z+give*Math.sin(i*Math.PI/4);
        if(hullBlocked(x,z,heading,obstacles) || hullBlocked(x,z,next,obstacles)) continue;
        pos.x=x;pos.z=z;heading=next;break;
      }
    }
    const dx=Math.sin(heading)*distance/steps,dz=Math.cos(heading)*distance/steps;
    if(!hullBlocked(pos.x+dx,pos.z,heading,obstacles)) pos.x+=dx;
    if(!hullBlocked(pos.x,pos.z+dz,heading,obstacles)) pos.z+=dz;
  }
  return heading;
}
