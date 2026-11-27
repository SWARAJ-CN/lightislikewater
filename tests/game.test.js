import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { chapters, landmarks } from '../shared/game-data/chapters.js';
import { fresh, cleanSave, mergeSave, cleanSettings, bindings } from '../shared/game-data/progress.js';
import { slide, blocked } from '../client/src/game/mechanics/collision.js';
import { checkTask, targetPoint, correctBearing } from '../client/src/game/mechanics/interactions.js';
import { buildApartment } from '../client/src/game/environments/apartment.js';
import { makeTide, dust } from '../client/src/game/effects/tide.js';
import {advanceRowing,rowingState,poseOar,rowerSeat,passengerSeat,seatHeight} from '../client/src/game/mechanics/rowing.js';
import {boatFootprint,doorFootprint,hullBlocked,moveHull} from '../client/src/game/mechanics/footprint.js';
import {armForOar,holdOar} from '../client/src/game/characters/oarGrip.js';
import { makeBoat, school } from '../client/src/game/mechanics/voyage.js';
registerHooks({
  resolve(spec, context, next) {
    return next(spec === 'game-audio' ? new URL('../client/src/game/audio/nativeClip.js', import.meta.url).href : spec, context);
  }
});
const memory = new Map();
globalThis.localStorage = {
  getItem: k => memory.get(k) ?? null,
  setItem: (k, v) => memory.set(k, v)
};
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      fillRect() {}
    })
  })
};
const {
  simulation,
  stepWorld
} = await import('../client/src/game/engine/simulation.js');
const {
  useGame
} = await import('../client/src/store/game.js');
const {
  input,
  act,
  resetInput
} = await import('../client/src/game/controls/input.js');
test('recover damaged saves and duplicate control mappings', () => {
  const s = cleanSave({
    level: 77,
    completed: [0, 1, 6],
    light: 99,
    pos: [NaN, 22],
    brother: 'bad',
    free: true
  });
  assert.equal(s.level, 2);
  assert.equal(s.free, false);
  assert.equal(s.light, 4);
  assert.deepEqual(s.pos, [0, 4.8]);
  assert.deepEqual(cleanSettings({
    keys: {
      ...bindings,
      left: 'KeyW'
    }
  }).keys, bindings);
  assert.deepEqual(mergeSave({
    ...fresh(),
    completed: [0],
    updated: 2
  }, {
    ...fresh(),
    updated: 3
  }).completed, [0]);
});
test('walls block long and diagonal movement and allow sliding', () => {
  const p = {
      x: 0,
      z: 0
    },
    wall = [{
      x: 1,
      z: 0,
      w: .15,
      d: 5
    }];
  slide(p, 5, 1, wall);
  assert.ok(p.x < 1);
  assert.ok(p.z > .95);
});
test('game cast loads with textured materials, blended joints, eyelids and six motion clips', async t => {
  // Node has no browser bitmap decoder. Validate the embedded image dimensions
  // and feed an image descriptor to the real Three.js material/GLB loader.
  const previousSelf = globalThis.self, previousBitmap = globalThis.createImageBitmap;
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async blob => {
    const bytes = Buffer.from(await blob.arrayBuffer());
    if(bytes.readUInt32BE(0)===0x89504e47) {
      assert.equal(bytes.toString('ascii',12,16),'IHDR');
      return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
    }
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    for (let i=2; i+9<bytes.length; i+=2+bytes.readUInt16BE(i+2)) {
      if ([0xffc0,0xffc2].includes(bytes.readUInt16BE(i))) {
        return {width: bytes.readUInt16BE(i+7), height: bytes.readUInt16BE(i+5)};
      }
    }
    throw Error('Missing JPEG frame');
  };
  t.after(() => {
    if (previousSelf===undefined) delete globalThis.self; else globalThis.self=previousSelf;
    if (previousBitmap===undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap=previousBitmap;
  });

  for (const name of ['toto','joel','mother','father']) {
    const data=await readFile(new URL('../client/public/models/'+name+'.glb',import.meta.url));
    const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
    const skin=gltf.scene.getObjectByName(name[0].toUpperCase()+name.slice(1));
    assert.ok(skin.isSkinnedMesh);
    assert.equal(skin.skeleton.bones.length,21);
    const head=gltf.scene.getObjectByName('Head');
    const hair=head.getObjectByName('Combed_hair'),ears=head.getObjectByName('Ear_cartilage');
    assert.ok(hair.material.map && hair.material.alphaTest>0 && hair.geometry.index.count>10000);
    assert.ok(ears.geometry.attributes.color.count>2000 && ears.parent===head);
    assert.deepEqual(Object.keys(hair.morphTargetDictionary),['Float','Sway','Trail']);
    for(const morph of hair.geometry.morphAttributes.position) {
      for(let i=0;i<morph.count;i+=27) assert.equal(morph.getX(i)**2+morph.getY(i)**2+morph.getZ(i)**2,0,'hair root shifted');
      assert.ok(morph.array.some(value=>Math.abs(value)>.002),'tips should be able to move');
    }
    assert.equal(skin.material.map.image.width,2048);
    assert.equal(skin.material.map.image.height,1536);
    const eyes=gltf.scene.getObjectByName('Eyes');
    assert.ok(eyes.isSkinnedMesh && eyes.material.clearcoat>.5);
    assert.equal(eyes.material.map.image.width,256);
    assert.equal(skin.material.normalMap.image.height,512);
    assert.ok(skin.material.roughnessMap);
    assert.ok(skin.geometry.index.count/3<40000);
    const weights=skin.geometry.attributes.skinWeight;
    assert.equal(weights.count,skin.geometry.attributes.position.count);
    let blended=0;
    for (let i=0;i<weights.count;i++) {
      assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<.001);
      if (weights.getY(i)>.07) blended++;
    }
    assert.ok(blended>weights.count*.08);
    for (const face of [skin,gltf.scene.getObjectByName('OralAperture')]) {
      for (const target of ['JawOpen','LipRound','LipWide','BrowLift']) assert.ok(Number.isInteger(face.morphTargetDictionary[target]));
      assert.ok(face.geometry.morphAttributes.position[0].array.some(x=>Math.abs(x)>.001));
    }
    const lids=gltf.scene.getObjectByName('Eyelids');
    assert.equal(lids.morphTargetDictionary.Blink,0);
    assert.ok(lids.geometry.morphAttributes.position[0].count>100);
    assert.deepEqual(gltf.animations.map(c=>c.name),['Idle','Walk','Run','Jump','Interact','Boat']);
    const mixer=new T.AnimationMixer(gltf.scene);
    // Measure the planted ankle in world coordinates as the body advances.
    // The contact phase must stay anchored independently of shin flexion.
    const actorHeight={toto:1.38,joel:1.22,mother:1.65,father:1.79}[name];
    const walk=gltf.animations.find(c=>c.name==='Walk');
    mixer.clipAction(walk).play();
    const planted=[];
    for (const phase of [.063,.22,.38,.50]) {
      mixer.setTime(walk.duration*phase);
      const ankle=gltf.scene.getObjectByName('LeftFoot').getWorldPosition(new T.Vector3());
      planted.push(ankle.z+phase*actorHeight*.73);
    }
    assert.ok(Math.max(...planted)-Math.min(...planted)<.027,name+' planted foot slips along the floor');
    for (const clip of gltf.animations) {
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      mixer.update(clip.duration*(clip.name==='Walk' ? .79 : .51));
      gltf.scene.updateMatrixWorld(true);
      const foot=gltf.scene.getObjectByName('LeftFoot');
      assert.ok(foot.matrixWorld.elements.every(Number.isFinite));
      if (clip.name==='Walk') assert.ok(gltf.scene.getObjectByName('LeftShin').rotation.x>.45);
      if (clip.name==='Boat') assert.ok(gltf.scene.getObjectByName('LeftThigh').rotation.x< -1);
      if(clip.name==='Boat' && ['toto','joel'].includes(name)) {
        const hull=makeBoat(),actor=new T.Group();
        hull.position.set(1.5,.55,-2);hull.rotation.set(.03,1.38,-.04,'YXZ');
        actor.position.set(0,seatHeight,rowerSeat);hull.localToWorld(actor.position);
        actor.quaternion.copy(hull.quaternion);actor.rotateY(Math.PI);actor.add(gltf.scene);
        const row=rowingState();
        const arms=['Left','Right'].map(side=>armForOar(gltf.scene,side));
        for(const power of [1,-1]) for(const phase of [.03,.2,.46,.74]) {
          Object.assign(row,{phase,port:power,starboard:power});
          mixer.setTime(clip.duration*phase);
          for(const [index,lock] of hull.userData.locks.entries()) {
            poseOar(lock.oar,lock,row,true);
            holdOar(arms[index],actor,lock.grip);
            const gap=arms[index].hand.getWorldPosition(new T.Vector3()).distanceTo(lock.grip);
            assert.ok(gap<.01,name+' grip misses by '+gap.toFixed(3)+'m at phase '+phase);
          }
        }
        const board=hull.getObjectByName('Fitted floorboard 3').geometry;
        board.computeBoundingBox();
        const deck=board.boundingBox.max.y;
        const midpoint=(rowerSeat+passengerSeat)/2;
        const legVertices=[];
        const joints=skin.geometry.attributes.skinIndex;
        for(let i=0;i<joints.count;i++) {
          const joint=skin.skeleton.bones[joints.getX(i)].name;
          if(/Thigh|Shin|Foot|Toe/.test(joint)) legVertices.push([i,joint]);
        }
        // Measure the deformed trouser and shoe surfaces in the rocking boat's
        // frame, including the toes which extend beyond the ankle joint.
        const point=new T.Vector3(),toHull=new T.Matrix4(),ray=new T.Raycaster();
        const boards=hull.children.filter(child=>child.name.startsWith('Fitted floorboard'));
        for(const rowing of [true,false]) {
          const seat=rowing ? rowerSeat : passengerSeat;
          actor.position.set(0,seatHeight,seat);hull.localToWorld(actor.position);
          actor.quaternion.copy(hull.quaternion);
          if(rowing) actor.rotateY(Math.PI);
          for(const phase of [.03,.29,.54,.83]) {
            mixer.setTime(clip.duration*phase);
            actor.updateMatrixWorld(true);
            toHull.copy(hull.matrixWorld).invert().multiply(skin.matrixWorld);
            const soles=[new T.Vector3(0,Infinity,0),new T.Vector3(0,Infinity,0)];
            for(const [i,joint] of legVertices) {
              skin.getVertexPosition(i,point).applyMatrix4(toHull);
              assert.ok(point.y>=deck-.001,name+' leg passes through the floorboards');
              assert.ok(Math.abs(point.x)<.24 && (rowing ? point.z>midpoint : point.z<midpoint),name+' leg leaves its footwell');
              const sole=soles[Number(joint.startsWith('Right'))];
              if(/Foot|Toe/.test(joint) && point.y<sole.y) sole.copy(point);
            }
            hull.updateMatrixWorld(true);
            for(const sole of soles) {
              assert.ok(sole.y-deck<.006,name+' shoe floats above the boards');
              ray.set(hull.localToWorld(sole),new T.Vector3(0,-1,0).transformDirection(hull.matrixWorld));
              assert.ok(ray.intersectObjects(boards,false)[0]?.distance<.006,name+' shoe misses the wood');
            }
          }
        }
      }
    }
  }
});
function world(level) {
  const group = () => ({
    current: new T.Group()
  });
  return {
    level,
    sim: simulation(useGame.getState().save),
    apt: buildApartment(),
    tide: makeTide(),
    dusts: dust(),
    boat: makeBoat(),
    fish: school(),
    toto: group(),
    joel: group(),
    mother: group(),
    father: group(),
    marker: group(),
    sun: {
      current: new T.DirectionalLight()
    },
    bounce: {
      current: new T.PointLight()
    },
    camera: new T.PerspectiveCamera(),
    setDpr() {}
  };
}
function frame(w, n = 1) {
  for (let i = 0; i < n; i++) stepWorld(w, 1 / 30);
}
function press(w, action) {
  act(action);
  frame(w);
}
// Find a navigable route using the real floor plan, then walk it with the game controller.
function walkTo(w, target) {
  const {
      p
    } = w.sim,
    save = useGame.getState().save;
  frame(w,32);
  const obstacles = [...w.apt.obstacles,...Object.values(w.apt.collectibles).filter(g=>g.visible && g.userData.collider).map(g=>g.userData.collider),doorFootprint(w.apt.door),
    {...w.apt.panelCollider,x:w.apt.panel.position.x,z:w.apt.panel.position.z+.085,d:.36},
    ...(save.level>=3 && !save.sailing ? boatFootprint(w.sim.boatPos.x,w.sim.boatPos.z,w.sim.heading) : [])];
  const step = .32,
    origin = p.clone(),
    queue = [[0, 0]],
    parents = new Map([['0,0', null]]);
  let match;
  for (let n = 0; n < queue.length; n++) {
    const [x, z] = queue[n],
      px = origin.x + x * step,
      pz = origin.z + z * step;
    if (Math.hypot(target.x - px, target.z - pz) < 1.12 && !(save.level === 4 && save.step === 2 && pz > -3.91)) {
      match = [x, z];
      break;
    }
    for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const a = x + dx,
        b = z + dz,
        k = a + ',' + b,
        nx = origin.x + a * step,
        nz = origin.z + b * step;
      if (parents.has(k) || Math.abs(nx) > 8.7 || Math.abs(nz) > 4.9 || blocked(nx, nz, obstacles, .28)) continue;
      parents.set(k, [x, z]);
      queue.push([a, b]);
    }
  }
  assert.ok(match, 'Objective reachable at ' + JSON.stringify(target)+' from '+JSON.stringify(p.toArray())+' panel '+w.apt.panel.position.x+' candidates '+queue.length);
  const path = [];
  while (match) {
    path.unshift(match);
    match = parents.get(match.join(','));
  }
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i];
    const gx=origin.x+x*step, gz=origin.z+z*step;
    for (let tick=0;tick<80;tick++) {
      const dx=gx-p.x, dz=gz-p.z;
      if (Math.hypot(dx,dz)<.045) break;
      input.stick=[dx*4,dz*4];
      frame(w);
    }
  }
  input.stick = [0, 0];
  assert.ok(Math.hypot(p.x - target.x, p.z - target.z) < 1.73, 'Movement reached ' + JSON.stringify(target)+' from '+JSON.stringify(p.toArray()));
}
function sailTo(w, target, radius = 1.44, backWater = false) {
  // Steer and row, with the same player axes as a touch joystick.
  for (let i = 0; i < 1500; i++) {
    const p = w.sim.p,
      dx = target.x - p.x,
      dz = target.z - p.z;
    if (Math.hypot(dx, dz) < radius) {
      input.stick = [0, 0];
      return;
    }
    const wanted = Math.atan2(dx, dz)+(backWater ? Math.PI : 0),
      err = Math.atan2(Math.sin(wanted - w.sim.heading), Math.cos(wanted - w.sim.heading));
    input.stick = [Math.max(-1, Math.min(1, -err * 3)), Math.abs(err) < .35 ? (backWater ? .72 : -.72) : 0];
    frame(w);
  }
  assert.fail('Boat route could not reach ' + JSON.stringify(target)+' from '+JSON.stringify(w.sim.p.toArray())+' heading '+w.sim.heading);
}
test('play all eight chapters through movement, proximity, interaction and checkpoint systems', async t => {
  resetInput();
  input.yaw = 0;
  useGame.getState().start(0);
  useGame.getState().close();
  for (let level = 0; level < 8; level++) await t.test(chapters[level].title, () => {
    const w = world(level),
      chapter = chapters[level];
    useGame.getState().close();
    if (level === 0) {
      act('jump');
      frame(w, 3);
      assert.ok(w.sim.jump > 0);
      frame(w, 50);
      assert.equal(w.sim.jump, 0);
      const before = w.sim.p.clone();
      useGame.getState().open('pause');
      input.stick = [1, 0];
      frame(w, 7);
      assert.equal(w.sim.p.distanceTo(before), 0);
      useGame.getState().close();
      resetInput();
      assert.equal(checkTask(useGame.getState().save, {
        x: 8,
        z: -4
      }, landmarks.photo).ok, false);
    }
    for (let step = 0; step < chapter.tasks.length; step++) {
      const s = useGame.getState().save,
        task = chapter.tasks[step];
      assert.equal(s.level, level);
      assert.equal(s.step, step);
      const target = targetPoint(s, w.sim.boatPos);
      if (s.sailing) {
        if (task.target === 'window') {
          sailTo(w, {
            x: 1.15,
            z: -1.5
          }, .25);
          sailTo(w, {
            x: 1.1,
            z: -3.65
          }, .3);
        } else {
          sailTo(w, {
            x: 1.2,
            z: -3.68
          }, .36,true);
          sailTo(w, {
            x: 1.35,
            z: .6
          }, .4,true);
        }
        sailTo(w, target);
      } else walkTo(w, target);
      if (task.brother && task.brother !== s.brother) {
        press(w,'swap');
        walkTo(w,target);
      }
      if (task.minLight !== undefined) {
        press(w, 'interact');
        assert.equal(useGame.getState().save.step, step);
        while (useGame.getState().save.light < task.minLight) press(w, 'more');
      }
      if (task.maxLight !== undefined) {
        while (useGame.getState().save.light > task.maxLight) press(w, 'less');
      }
      press(w, 'interact');
      if (level === 5 && task.target === 'star') {
        assert.equal(useGame.getState().modal, 'sextant');
        assert.equal(correctBearing(45), false);
        assert.ok(correctBearing(68));
        useGame.getState().finishStep();
      }
      if (task.light) {
        frame(w, 50);
        assert.ok(w.tide.surface.children[1].visible);
      }
      if (task.minLight) {
        frame(w, 80);
        assert.ok(w.apt.buoyant.some(o => o.position.y > .12));
      }
    }
    assert.ok(useGame.getState().save.completed.includes(level));
    assert.ok(useGame.getState().save.treasures.includes(chapter.treasure));
    assert.deepEqual(cleanSave(JSON.parse(memory.get('lumen.save.guest'))), useGame.getState().save);
    w.apt.dispose();
    w.tide.dispose();
    w.dusts.dispose();
  });
  assert.equal(useGame.getState().save.free, true);
  assert.equal(useGame.getState().save.achievements.length, 3);
});

test('character acceleration, stopping distance and alternating contacts match across frame rates', async () => {
  const {motor,moveCharacter,advanceGait}=await import('../client/src/game/mechanics/locomotion.js');
  function travel(hz) {
    const controller=motor(),p=new T.Vector3(),actor=new T.Group(), contacts=[];
    for (let frame=0;frame<hz*2;frame++) {
      const distance=moveCharacter(p,controller,0,frame<hz ? 1 : 0,1.55,1/hz,[]);
      const step=advanceGait(actor,'Toto',distance,1/hz);
      if (step) contacts.push(step);
      if (!frame) assert.ok(controller.velocity.length()<1.55);
    }
    assert.equal(controller.velocity.length(),0);
    assert.ok(contacts.length>=2);
    assert.ok(contacts.every((foot,i)=>!i || foot!==contacts[i-1]));
    const phase=actor.userData.phase;
    advanceGait(actor,'Toto',0,1/hz);
    assert.equal(actor.userData.phase,phase);
    return p.z;
  }
  assert.ok(Math.abs(travel(30)-travel(120))<.002);
});

test('both parents walk their routes, reach their stations and stay clear of furniture', async () => {
  const {household,updateParent}=await import('../client/src/game/mechanics/locomotion.js');
  const apt=buildApartment();
  try {
    for (const role of ['Mother','Father']) {
      const person=new T.Group(), state=household(role), visited=new Set(), clips=new Set();
      for (let i=0;i<2300;i++) {
        updateParent(person,role,state,new T.Vector3(0,0,4),1/30,apt.obstacles,0);
        assert.equal(blocked(person.position.x,person.position.z,apt.obstacles,.18),false);
        visited.add(state.waypoint);clips.add(person.userData.clip);
      }
      assert.equal(visited.size,role==='Mother' ? 4 : 5);
      for (const name of ['Walk','Interact','Idle']) assert.ok(clips.has(name));
    }
  } finally {apt.dispose();}
});

test('each staged speaker has a local performance, synchronized facial cues and a clear mark', async () => {
  const {scenes,incidentalLines}=await import('../shared/game-data/scenes.js');
  const {stageScene}=await import('../client/src/game/characters/staging.js');
  const {take}=await import('../client/src/game/engine/take.js');
  const bank=JSON.parse(await readFile(new URL('../client/src/game/audio/voice-bank.json',import.meta.url),'utf8'));
  const apt=buildApartment(),camera=new T.PerspectiveCamera(59,1.7,.06,60);
  const actors=Object.fromEntries(['Toto','Joel','Mother','Father'].map(n=>[n,new T.Group()]));
  const lines=new Set(Object.values(incidentalLines));
  for (const c of chapters) for (const task of c.tasks) lines.add(task.line);
  try {
    for (const [scene,beats] of scenes.entries()) for (const [beat,[role,,text]] of beats.entries()) {
      lines.add(role+': '+text);
      Object.assign(take,{scene,beat,time:.6,duration:2});
      stageScene(actors,camera,.18,1/60);
      assert.ok(actors[role].visible);
      for (const actor of Object.values(actors).filter(a=>a.visible))
        assert.equal(blocked(actor.position.x,actor.position.z,apt.obstacles,.17),false,'Actor inside furniture in scene '+scene);
      assert.ok(camera.position.distanceTo(actors[role].position)<5.8);
    }
    for (const line of lines) {
      const clip=bank[line];
      assert.ok(clip,line);
      const bytes=await readFile(new URL('../client/public/voices/'+clip.file,import.meta.url));
      assert.ok(bytes.length>1000);
      const cues=Buffer.from(clip.mouth,'base64');
      assert.ok(Math.abs(cues.length/3/25-clip.duration)<.05);
      assert.ok(cues.some(x=>x>30));
    }
  } finally {take.scene=-1;apt.dispose();}
});

test('Malayalam is the default dub for old saves and every spoken line has sound, subtitles and face cues', async () => {
  const english=(await import('../client/src/game/audio/voice-bank.json',{with:{type:'json'}})).default;
  const ml=(await import('../client/src/game/audio/voice-bank-ml.json',{with:{type:'json'}})).default;
  const {caption}=await import('../client/src/game/audio/captions.js');
  assert.equal(cleanSettings({language:'English'}).voiceLanguage,'ml');
  assert.equal(cleanSettings({voiceLanguage:'en'}).voiceLanguage,'en');
  assert.deepEqual(Object.keys(ml).sort(),Object.keys(english).sort());
  for(const [line,track] of Object.entries(ml)) {
    const subtitle=caption(line,'ml');
    assert.match(subtitle.speaker,/\p{Script=Malayalam}/u);
    assert.match(subtitle.text,/\p{Script=Malayalam}/u);
    assert.equal(caption(line,'en').text,line.split(': ')[1]);
    const controls=Buffer.from(track.mouth,'base64');
    assert.ok(controls.length>=Math.floor(track.duration*25)*3 && controls.some(n=>n>100));
    assert.ok((await readFile(new URL('../client/public/voices/'+track.file,import.meta.url))).length>1024);
  }
});

test('household props collide, settle, float at different frame rates, and stop while paused',()=>{
  for(const hz of [20,60]) {
    const apt=buildApartment(),physics=apt.physics,book=physics.items.find(p=>p.name==='sketchbook');
    const actor={pos:{x:2.85,y:0,z:4.10},facing:Math.PI,handHeight:.82,tide:0};
    try {
      const run=seconds=>{for(let i=0;i<seconds*hz;i++) physics.step(1/hz,actor);};
      run(1);
      assert.equal(physics.nearest(actor.pos),book);
      assert.ok(book.body.position.y>.93 && book.body.position.y<1.01);
      assert.ok(physics.lift(book));
      actor.pos.x=1.8;run(1);
      assert.ok(Math.abs(book.body.position.x-1.8)<.02);
      physics.release();
      let impacts=0;physics.onImpact=()=>impacts++;
      run(1.5);
      assert.ok(impacts>0);
      assert.ok(Math.abs(book.body.position.y-book.h/2)<.01);
      const still=book.body.position.clone();
      physics.step(0,{...actor,tide:1.15});
      assert.ok(book.body.position.almostEquals(still));
      actor.tide=()=>1.10;run(4);
      assert.ok(Math.abs(book.body.position.y-1.10)<.06,book.body.position.y);
      actor.tide=0;run(2);
      assert.ok(book.body.position.y<.05);
      // Reach cannot pass through the bedroom partition even at close range.
      book.body.position.set(-3.98,.40,2.1);
      assert.equal(physics.nearest({x:-3.36,y:0,z:2.1}),null);
    } finally {apt.dispose();}
  }
});

test('a chair yields to pressure, carries its collision boundary with it, and stops against furniture',()=>{
  const apt=buildApartment();
  const chair=apt.obstacles.find(s=>s.support?.userData.pushable);
  const x=chair.x, z=chair.z;
  try {
    for(let i=0;i<300;i++) {
      // Press the living-room chair towards the sofa.
      const pos={x:chair.x+.65,y:0,z};
      apt.physics.step(1/60,{pos,facing:-Math.PI/2,handHeight:.82,pushX:-1,pushZ:0});
    }
    assert.ok(chair.x<x-.5);
    assert.ok(chair.x>.38,'chair penetrated the sofa');
    assert.equal(chair.x,chair.support.position.x);
    assert.ok(blocked(chair.x,chair.z,[chair],.1));
  } finally {apt.dispose();}
});


test('oars drive only in water, clear the surface on recovery, reverse, pivot and coast',()=>{
  const row=rowingState(), boat=makeBoat();
  const sail=(forward,steer,depth=1)=>advanceRowing(row,forward,steer,1/60,depth);
  for(let i=0;i<240;i++) sail(1,0,0);
  assert.equal(row.speed,0);
  for(let i=0;i<240;i++) sail(1,0);
  assert.ok(row.speed>1);
  assert.equal(row.heading,Math.PI);
  const moving=row.speed;
  sail(0,0);assert.ok(row.speed>moving*.95);
  for(let i=0;i<540;i++) sail(0,0);
  assert.ok(!row.cycling && row.speed<.02);
  const angle=row.heading;
  for(let i=0;i<240;i++) sail(0,1);
  assert.ok(row.heading<angle-1 && Math.abs(row.speed)<.03);
  for(let i=0;i<240;i++) sail(-1,0);
  assert.ok(row.speed<-.8);
  boat.position.y=-.085;
  for (const lock of boat.userData.locks) {
    Object.assign(row,{port:1,starboard:1,phase:.24});
    poseOar(lock.oar,lock,row,true);
    assert.ok(lock.tip.y<-.10);
    row.phase=.74;
    poseOar(lock.oar,lock,row,true);
    assert.ok(lock.tip.y>.12);
  }
});


test('every hull edge has two opposing faces around the planking, ends and gunwales',()=>{
  const boat=makeBoat(),g=boat.getObjectByName('Watertight hull').geometry;
  const p=g.attributes.position,idx=g.index.array,edges=new Map();
  let volume=0;
  for(let i=0;i<idx.length;i+=3) {
    const vertices=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,idx[i+k]));
    volume+=vertices[0].dot(vertices[1].clone().cross(vertices[2]))/6;
    for(let j=0;j<3;j++) {
      const a=idx[i+j],b=idx[i+(j+1)%3],key=Math.min(a,b)+','+Math.max(a,b);
      const edge=edges.get(key) || {count:0,balance:0};
      edge.count++;edge.balance+=a>b?1:-1;edges.set(key,edge);
    }
  }
  for(const edge of edges.values()) assert.deepEqual(edge,{count:2,balance:0});
  assert.ok(volume>.01);
  assert.equal(boat.children.filter(m=>m.name.startsWith('Fitted floorboard')).length,6);
});

test('carp share detailed geometry, beat their tails independently and stay below the local tide',()=>{
  const fish=school(),first=fish.root.children[0];fish.update(.5,4,()=>.84);
  assert.equal(fish.root.children.length,12);
  const before=first.morphTargetInfluences.slice();
  fish.update(.9,4,()=>.84);
  assert.notDeepEqual(first.morphTargetInfluences,before);
  for(const f of fish.root.children){
    assert.equal(f.geometry,first.geometry);assert.ok(f.geometry.index.count>6000);
    assert.ok(f.visible && f.position.y>0 && f.position.y<.74);
  }
  fish.update(1,4,()=>.04);assert.ok(fish.root.children.every(f=>!f.visible));
  fish.update(1,0,()=>1);assert.equal(fish.root.visible,false);
});

test('the door leaf blocks a walker throughout its swing and the hull stops nose or side first',()=>{
  const door=new T.Group();
  door.position.set(-3.8,0,-1.13);
  for(const angle of [0,-.46,-.96,-1.5]) {
    const leaf=doorFootprint(door,angle);
    const x=leaf.x+.75*Math.sin(angle),z=leaf.z+.75*Math.cos(angle);
    const walker={x:x+.7*Math.cos(angle),z:z-.7*Math.sin(angle)};
    slide(walker,-1.4*Math.cos(angle),1.4*Math.sin(angle),[leaf],.24);
    assert.ok(!blocked(walker.x,walker.z,[leaf],.239));
    assert.ok((walker.x-x)*Math.cos(angle)-(walker.z-z)*Math.sin(angle)>0);
  }
  const wall={x:0,z:2,w:8,d:.12};
  for(const heading of [0,Math.PI,.82]) {
    const p={x:0,z:0};
    moveHull(p,heading,heading,heading===Math.PI ? -4 : 4,[wall]);
    assert.ok(!hullBlocked(p.x,p.z,heading,[wall]));
    assert.ok(p.z<1.02,'the bow or stern must stop before the centre reaches the wall');
  }
  const post={x:.04,z:1.06,w:.18,d:.18},p={x:0,z:0};
  const angle=moveHull(p,Math.PI/2,0,0,[post]);
  assert.ok(!hullBlocked(p.x,p.z,angle,[post]),'turning at rest swept the planking through the post');
  const moored=boatFootprint(0,1.75,Math.PI),walker={x:2,z:1.75};
  slide(walker,-3,0,moored);
  assert.ok(walker.x>.7 && !blocked(walker.x,walker.z,moored));
});

test('every chapter transition, objective and spoken beat has Malayalam and Spanish text',async()=>{
  const {translate}=await import('../client/src/i18n/text.js');
  const {caption}=await import('../client/src/game/audio/captions.js');
  const {scenes,incidentalLines}=await import('../shared/game-data/scenes.js');
  const lines=[...scenes.flat().map(([speaker,,line])=>speaker+': '+line),...Object.values(incidentalLines)];
  const keys=['Next chapter','Enter the apartment','Opening the apartment…','Welcome aboard','Continue as guest','CHAPTER COMPLETE'];
  for(const chapter of chapters) {
    keys.push(chapter.title,chapter.intro,chapter.treasure,...chapter.tasks.map(t=>t.verb));
    lines.push(...chapter.tasks.map(t=>t.line));
  }
  for(const [lang,code] of [['മലയാളം','ml'],['Español','es']]) {
    assert.equal(cleanSettings({language:lang}).language,lang);
    for(const key of keys) assert.notEqual(translate(lang,key),key);
    for(const line of lines) assert.notEqual(caption(line,code).text,caption(line,'en').text);
  }
});
