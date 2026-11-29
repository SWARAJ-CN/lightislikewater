import {MathUtils} from 'three';
import {scenes} from '../../../../shared/game-data/scenes.js';
import {height, advanceGait} from '../mechanics/locomotion.js';
import {freeSpot} from '../mechanics/collision.js';

// One clock drives the recorded performance, the face, the shot and its caption.
import {take} from '../engine/take.js';
const family={Mother:[-.97,.10],Father:[1.04,-.12],Toto:[-.52,1.02],Joel:[.57,.93]};
const brothers={Toto:[-.59,.65],Joel:[.54,.40]};
const blocking=[[0,.20],[1.39,-4.04],[.30,-.8],[.20,2.25],[5.51,.2],[.0,-.56],[.08,1.52],[.0,.35],[0,.15]];
export function stageScene(actors,camera,tideHeight,dt,obstacles=[]) {
  const {scene,beat,time,duration}=take;
  if (!scenes[scene]) return;
  const [speaker,listener]=scenes[scene][beat], group=scene===0 || scene>=7;
  const marks=group ? family : brothers;
  const [cx,cz]=blocking[scene];
  const floor=Math.max(0,tideHeight-.65);
  const speakerMark=marks[speaker], partner=marks[listener];
  for (const [role,actor] of Object.entries(actors)) {
    if (!actor) continue;
    actor.visible=!!marks[role];
    if (!actor.visible) continue;
    const [x,z]=marks[role];
    // A short approach gives the family somewhere to arrive from in the opening shot.
    const walkIn=beat===0 && scene===0 && (role==='Father' || role==='Joel');
    const progress=MathUtils.smoothstep(time,0,role==='Father' ? 2.15 : 1.65);
    const travel=walkIn ? (1-progress)*.68 : 0;
    const markX=cx+x+(role==='Father' ? travel : -travel), markZ=cz+z-travel*.27;
    const clear=freeSpot({x:markX,z:markZ},obstacles,.25);
    if(!clear) continue;
    const step=Math.hypot(actor.position.x-clear.x,actor.position.z-clear.z);
    actor.position.set(clear.x,floor,clear.z);
    const target=role===speaker ? partner : speakerMark;
    actor.rotation.y=Math.atan2((target[0]-x)*.53,.62+(target[1]-z)*.24);
    if (walkIn && time>.02 && progress<.98 && step<.22) advanceGait(actor,role,step,dt);
    else actor.userData.clip=role===speaker && time<1.0 && beat%2===0 ? 'Interact' : 'Idle';
    actor.userData.lookYaw=Math.sign(target[0]-x)*.13;
    const other = role === speaker ? listener : speaker;
    const rise = (height[other]-height[role])*.92;
    actor.userData.lookPitch = MathUtils.clamp(Math.atan2(rise,Math.hypot(target[0]-x,target[1]-z)), -.32, .32);
  }
  const progress=Math.min(1,time/Math.max(.1,duration));
  const wide=beat===0 && group;
  const lens=wide ? 51 : 43;
  if (camera.fov!==lens) {camera.fov=lens;camera.updateProjectionMatrix();}
  if (wide) {
    camera.position.set(cx+.34-progress*.26,1.62+floor,cz+4.23-progress*.34);
    camera.lookAt(cx, floor+.99,cz+.45);
  } else {
    const [x,z]=speakerMark, side=Math.sign(partner[0]-x)||1;
    const distance=(camera.aspect<.85 ? 1.22 : .85)+(beat%2)*.10;
    const eye=height[speaker]*.92+floor;
    const mark=actors[speaker].position;
    camera.position.set(mark.x+side*(.34+.05*progress),eye+.055,mark.z+distance-.09*progress);
    camera.lookAt(mark.x+side*.09,eye-.075,mark.z);
  }
}
