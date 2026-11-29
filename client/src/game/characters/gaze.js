import {MathUtils} from 'three';
import {height} from '../mechanics/locomotion.js';

function eyeLevel(person, role) {
  const pose = person.userData.clip;
  const fraction = pose === 'Boat' || pose === 'Sit' ? .43 : pose === 'Sleep' ? .10 : .92;
  return person.position.y + height[role] * fraction;
}

export function lookAtFamily(person, role, target, targetRole) {
  lookAtPoint(person,role,target.position,eyeLevel(target,targetRole),target.visible);
}

export function lookAtPoint(person,role,point,pointHeight=point.y,visible=true,range=3) {
  const dx = point.x - person.position.x, dz = point.z - person.position.z;
  const distance = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz) - person.rotation.y;
  const relative = Math.atan2(Math.sin(angle), Math.cos(angle));
  const canSee = visible && person.userData.clip !== 'Run' && distance < range && distance > .05;
  const attention = canSee ? 1 - MathUtils.smoothstep(Math.abs(relative), 1.03, 1.79) : 0;
  const pitch = Math.atan2(pointHeight - eyeLevel(person, role), distance);
  person.userData.lookYaw = attention * MathUtils.clamp(relative, -.73, .73);
  person.userData.lookPitch = attention * MathUtils.clamp(pitch, -.40, .42);
}
