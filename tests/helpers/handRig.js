import {readFile} from 'node:fs/promises';
import {Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {groundFeet} from '../../client/src/game/characters/groundFeet.js';
import {poseTouch,restoreTouch,touchRig} from '../../client/src/game/characters/touchPose.js';

const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new Texture()}));
const models={};
for(const name of ['Toto','Joel']) {
  const bytes=await readFile(new URL('../../client/public/models/'+name.toLowerCase()+'.glb',import.meta.url));
  models[name]=(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
}

// A reduced scene for the simulation tests. The arm, hand skin, feet and
// shoulder hierarchy are the actual GLB used by the browser.
export function attachTestRig(actor,name) {
  const model=clone(models[name]);
  actor.add(model);
  const rig=touchRig(model,groundFeet(model));
  if(!rig)throw new Error(name+' has no hand mesh');
  return rig;
}
export function sampleTestHands(actor,name) {
  if(!actor.userData.contact && !actor.userData.heldProp && !actor.userData.placement && !actor.userData.snack && !actor.userData.testRig) return;
  const rig=actor.userData.testRig ??= attachTestRig(actor,name);
  restoreTouch(rig);
  poseTouch(rig,actor,actor.userData.contact,actor.userData.heldProp,actor.userData.placement,actor.userData.snack);
}
