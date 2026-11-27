export function blocked(x, z, obstacles, r = .24) {
  return obstacles.some(b => {
    const dx=x-b.x,dz=z-b.z,c=Math.cos(b.angle||0),s=Math.sin(b.angle||0);
    const ex=Math.max(0,Math.abs(dx*c-dz*s)-b.w/2),ez=Math.max(0,Math.abs(dx*s+dz*c)-b.d/2);
    return (ex===0 && ez===0) || ex*ex+ez*ez<r*r;
  });
}
// Search outwards on the same side first, for landing and old embedded saves.
export function clearPath(from,to,obstacles,r) {
  const dx=to.x-from.x,dz=to.z-from.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.08));
  for(let i=1;i<=n;i++) if(blocked(from.x+dx*i/n,from.z+dz*i/n,obstacles,r)) return false;
  return true;
}
export function freeSpot(origin,obstacles,r=.25,yaw=0,pathObstacles=null) {
  for(let ring=0;ring<=28;ring++) for(let i=0;i<(ring?24:1);i++) {
    const a=yaw+i*Math.PI/12,x=origin.x+Math.cos(a)*ring*.13,z=origin.z+Math.sin(a)*ring*.13;
    if(Math.abs(x)<8.8 && Math.abs(z)<5.05 && !blocked(x,z,obstacles,r) &&
        (!pathObstacles || clearPath(origin,{x,z},pathObstacles,r))) return {x,z};
  }
  return null;
}
export function slide(pos, dx, dz, obstacles, r = .24) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / .15));
  for (let i = 0; i < steps; i++) {
    if (!blocked(pos.x + dx / steps, pos.z, obstacles, r)) pos.x += dx / steps;
    if (!blocked(pos.x, pos.z + dz / steps, obstacles, r)) pos.z += dz / steps;
  }
}
