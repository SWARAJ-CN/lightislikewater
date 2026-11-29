import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AnimationMixer, Group, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {advanceGait, height} from '../client/src/game/mechanics/locomotion.js';
import {groundFeet, plantFeet, restoreLegPose} from '../client/src/game/characters/groundFeet.js';

test('approaching at a slow walk shortens step and keeps cadence', () => {
  for (const role of Object.keys(height)) {
    const slow = new Group(), brisk = new Group();
    const dt = 1/60, contacts = [];
    for (let i=0; i<120; i++) {
      const foot = advanceGait(slow, role, .32*dt, dt);
      if (foot) contacts.push(foot);
      advanceGait(brisk, role, height[role]*dt, dt);
    }
    assert.ok(contacts.length >= 3 && contacts.every((foot,i) => !i || foot !== contacts[i-1]), role);
    assert.ok(slow.userData.strideScale < .4 && brisk.userData.strideScale > .99);
  }
});

test('each rig plants a shoe through a turn and lifts one foot at a time to pivot', async () => {
  const loader = new GLTFLoader().register(() => ({name:'geometry-only',loadTexture:async () => new Texture()}));
  for (const role of Object.keys(height)) {
    const bytes = await readFile(new URL('../client/public/models/'+role.toLowerCase()+'.glb', import.meta.url));
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), '');
    const actor = new Group(), mixer = new AnimationMixer(gltf.scene);
    actor.add(gltf.scene);
    const feet = groundFeet(gltf.scene);
    mixer.clipAction(gltf.animations.find(clip=>clip.name==='Walk')).play();
    actor.userData.phase = .27;
    mixer.setTime(gltf.animations.find(clip=>clip.name==='Walk').duration * .27);
    const ankle = gltf.scene.getObjectByName('LeftFoot');
    const plant = ankle.getWorldPosition(new Vector3());
    plantFeet(feet, actor, 'Walk', height[role], 1/60);
    actor.rotation.y = .36;
    const rawError = ankle.getWorldPosition(new Vector3()).distanceTo(plant);
    plantFeet(feet, actor, 'Walk', height[role], 1/60);
    assert.ok(rawError > .02 && ankle.getWorldPosition(new Vector3()).distanceTo(plant) < rawError*.22, role);
    restoreLegPose(feet);
    assert.ok(Math.abs(ankle.getWorldPosition(new Vector3()).distanceTo(plant)-rawError)<.0001);

    mixer.stopAllAction();
    mixer.clipAction(gltf.animations.find(clip=>clip.name==='Idle')).play();
    plantFeet(feet, actor, '', height[role], 1/60);
    const lifted = new Set();
    for (let i=0; i<85; i++) {
      restoreLegPose(feet);
      mixer.update(1/60);
      actor.rotation.y += i<52 ? .037 : 0;
      plantFeet(feet,actor,'Idle',height[role],1/60);
      const above = feet.legs.filter(leg=>leg.joints[2].getWorldPosition(new Vector3()).y-leg.ankle.y > .02);
      assert.ok(above.length<=1, role+' lifted both shoes');
      for (const leg of above) lifted.add(leg);
    }
    assert.equal(lifted.size, 2, role+' used both feet to turn');
    assert.equal(feet.swinging, null);
    restoreLegPose(feet);
    plantFeet(feet,actor,'Boat',height[role],1/60);
    assert.ok(feet.legs.every(leg=>!leg.contact));
  }
});
