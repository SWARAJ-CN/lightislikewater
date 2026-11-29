import { Box3, MathUtils, Ray, Vector3 } from 'three';

// The physics footprints already follow moving furniture. Sweep a small volume
// around the camera through their local boxes to keep the near plane clear.
const padding=.14;
const faceClearance=.70;
const wideFov=59;
const wideTan=Math.tan(MathUtils.degToRad(wideFov/2));
export function createOrbit(distance) {
  return {zoom:distance, boom:distance, yawCorrection:0, direction:new Vector3(), position:new Vector3(),
    probe:new Vector3(), actual:new Vector3(),
    ray:new Ray(), bounds:new Box3(), hit:new Vector3()};
}
export function cameraClearance(orbit,focus,direction,distance,obstacles) {
  const {ray,bounds,hit}=orbit;
  let limit=distance;
  for (const box of obstacles) {
    const bottom=box.bottom ?? box.support?.position.y ?? 0;
    const top=box.top ?? bottom+box.h;
    if (!Number.isFinite(top) || focus.y-limit>top+padding || focus.y+limit<bottom-padding) continue;
    const w=box.w/2+padding, d=box.d/2+padding;
    const dx=focus.x-box.x, dz=focus.z-box.z;
    if (Math.abs(dx)>limit+w+d || Math.abs(dz)>limit+w+d) continue;
    const cos=Math.cos(box.angle || 0),sin=Math.sin(box.angle || 0);
    ray.origin.set(dx*cos-dz*sin,focus.y,dx*sin+dz*cos);
    ray.direction.set(direction.x*cos-direction.z*sin,direction.y,direction.x*sin+direction.z*cos);
    bounds.min.set(-w,bottom-padding,-d);
    bounds.max.set(w,top+padding,d);
    if (ray.intersectBox(bounds,hit)) limit=Math.min(limit,Math.max(.06,hit.distanceTo(ray.origin)-.015));
  }
  return limit;
}

function direction(out,yaw,pitch) {
  return out.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
}

// At a wall the requested ray can end inside the head. Find the nearest
// usable orbit angle, favouring the side the camera already occupies.
function resolveView(orbit,camera,focus,yaw,pitch,distance,obstacles) {
  const dir=direction(orbit.direction,yaw,pitch);
  let best=cameraClearance(orbit,focus,dir,distance,obstacles);
  if (best>=faceClearance) return best;
  const previousYaw=Math.atan2(camera.position.x-focus.x,camera.position.z-focus.z);
  const firstSide=Math.sin(previousYaw-yaw)<0 ? -1 : 1;
  function tryDirection(testYaw,testPitch) {
    const probe=direction(orbit.probe,testYaw,testPitch);
    const clear=cameraClearance(orbit,focus,probe,distance,obstacles);
    if (clear>best) { best=clear; dir.copy(probe); }
    return clear>=faceClearance+.09;
  }
  // Look over a low chair before moving sideways around it. A vertical wall
  // instead leads the lens around the character, clear of the near plane.
  if (tryDirection(yaw,Math.max(pitch,.68))) return best;
  for (let step=1;step<=8;step++) {
    const angle=firstSide*step*Math.PI/8;
    if (tryDirection(yaw+angle,pitch) || (step<8 && tryDirection(yaw-angle,pitch))) break;
  }
  return best;
}

export function followOrbit(orbit,camera,focus,yaw,pitch,entry,dt,obstacles) {
  // Back the lens away at portrait zoom and retain the original frame height.
  // At ordinary walking distances the game's 59-degree lens is unchanged.
  const portrait=1-MathUtils.smoothstep(orbit.zoom,1.18,2.65);
  const distance=orbit.zoom+.36*portrait;
  const clearance=resolveView(orbit,camera,focus,yaw,pitch,distance,obstacles);
  const minimum=Math.min(faceClearance,clearance);
  orbit.boom=MathUtils.clamp(MathUtils.damp(orbit.boom,clearance,7,dt),minimum,clearance);
  const dir=orbit.direction;
  const target=orbit.position.copy(focus).addScaledVector(dir,orbit.boom);
  target.y=Math.min(4.55,target.y+entry*.35);
  camera.position.lerp(target,1-Math.exp(-dt*12));

  // Interpolating around a corner can cut through the wall even if both
  // endpoints are clear. Verify the actual sightline after camera damping.
  const actual=orbit.actual.subVectors(camera.position,focus);
  const length=actual.length();
  if (length>.0001) {
    actual.divideScalar(length);
    const safe=cameraClearance(orbit,focus,actual,length,obstacles);
    if (safe<minimum-.001) camera.position.copy(focus).addScaledVector(dir,minimum);
    else if (safe<length) camera.position.copy(focus).addScaledVector(actual,safe);
  } else camera.position.copy(focus).addScaledVector(dir,minimum);
  const displayYaw=Math.atan2(camera.position.x-focus.x,camera.position.z-focus.z);
  const deflected=Math.abs(dir.x*Math.cos(yaw)-dir.z*Math.sin(yaw))>.001 || dir.x*Math.sin(yaw)+dir.z*Math.cos(yaw)<0;
  const offset=Math.atan2(Math.sin(displayYaw-yaw),Math.cos(displayYaw-yaw));
  orbit.yawCorrection=deflected || Math.abs(orbit.yawCorrection)>.01 ? offset : 0;
  const dolly=MathUtils.clamp(camera.position.distanceTo(focus)/orbit.zoom,1,distance/orbit.zoom);
  const fov=MathUtils.radToDeg(2*Math.atan(wideTan/dolly));
  if (Math.abs(camera.fov-fov)>.001) { camera.fov=fov;camera.updateProjectionMatrix(); }
  camera.lookAt(focus);
}
