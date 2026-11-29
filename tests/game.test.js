import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import {storyContact} from '../client/src/game/mechanics/roomActions.js';
import {handApproach} from '../client/src/game/mechanics/handContact.js';
import {sampleTestHands} from './helpers/handRig.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { chapters, landmarks } from '../shared/game-data/chapters.js';
import { fresh, cleanSave, mergeSave, cleanSettings, bindings, defaultHud } from '../shared/game-data/progress.js';
import { slide, blocked, clearPath } from '../client/src/game/mechanics/collision.js';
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
test('old and damaged HUD layouts keep every control inside its usable area', () => {
  assert.deepEqual(cleanSettings({}).hud, defaultHud);
  const {hud} = cleanSettings({hud: {handedness: 'left', scale: 3, opacity: NaN,
    positions: {move: {x: -1, y: .25}, actions: {x: 2, y: 'bottom'}, unexpected: true}}});
  assert.deepEqual(hud, {...defaultHud, handedness: 'left', scale: 1.25,
    positions: {...defaultHud.positions, move: {x: 0, y: .25}}});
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
    for(const map of [hair.material.map,hair.material.normalMap]) {
      assert.deepEqual([map.image.width,map.image.height],[512,1024]);
    }
    const locks=head.getObjectByName('Layered_locks');
    assert.equal(locks.parent,head);
    assert.deepEqual(Object.keys(locks.morphTargetDictionary),['Float','Sway','Trail','Settle']);
    assert.ok(locks.material.map && locks.material.alphaTest>0);
    const shoes=gltf.scene.getObjectByName('Fitted_leather_shoes');
    const soleMesh=shoes.children.find(part=>part.material.name==='Stacked sole and welt');
    assert.ok(soleMesh?.isSkinnedMesh);
    assert.deepEqual(shoes.children.map(part=>part.material.name).sort(),
      ['Burnished eyelets','Hand-finished calfskin','Stacked sole and welt','Waxed cord and thread']);
    for(const part of shoes.children) assert.deepEqual(part.skeleton.bones,skin.skeleton.bones);
    assert.ok(ears.geometry.attributes.position.count>2000 && ears.parent===head);
    assert.equal(ears.geometry.attributes.uv.count,ears.geometry.attributes.position.count);
    assert.deepEqual([ears.material.map.image.width,ears.material.map.image.height],[192,192]);
    assert.deepEqual(Object.keys(hair.morphTargetDictionary),['Float','Sway','Trail']);
    for(const morph of hair.geometry.morphAttributes.position) {
      for(let i=0;i<morph.count;i+=27) assert.equal(morph.getX(i)**2+morph.getY(i)**2+morph.getZ(i)**2,0,'hair root shifted');
      assert.ok(morph.array.some(value=>Math.abs(value)>.002),'tips should be able to move');
    }
    assert.equal(skin.material.map.image.width,3072);
    assert.equal(skin.material.map.image.height,2304);
    const eyes=gltf.scene.getObjectByName('Eyes');
    assert.ok(eyes.isSkinnedMesh && eyes.material.clearcoat>.5);
    const fingers=gltf.scene.getObjectByName('Articulated_fingers');
    assert.ok(fingers.isSkinnedMesh);
    assert.deepEqual(Object.keys(fingers.morphTargetDictionary),['LeftCurl','RightCurl']);
    const [leftCurl,rightCurl]=fingers.geometry.morphAttributes.position;
    let largestCurl=0;
    for(let i=0;i<leftCurl.count;i++) {
      const left=Math.hypot(leftCurl.getX(i),leftCurl.getY(i),leftCurl.getZ(i));
      const right=Math.hypot(rightCurl.getX(i),rightCurl.getY(i),rightCurl.getZ(i));
      assert.equal(Math.min(left,right),0,'a curl must only move its own hand');
      largestCurl=Math.max(largestCurl,left,right);
    }
    assert.ok(largestCurl>.019);
    const grip=gltf.animations.find(a=>a.name==='Run').tracks.find(t=>t.name==='Articulated_fingers.morphTargetInfluences');
    assert.ok(grip && grip.getValueSize()===2 && Math.max(...grip.values)-Math.min(...grip.values)>.25);
    // the 4x iris strip keeps the same UV layout, so gaze map-offsets are unchanged
    assert.equal(eyes.material.map.image.width,1024);
    // The relief pass rebuilt this atlas at double size; the old 512 was too soft for faces.
    assert.equal(skin.material.normalMap.image.height,1024);
    assert.ok(skin.material.roughnessMap);
    // The collar can use a separate color chart from the surface relief.
    for(const map of [skin.material.map,skin.material.normalMap,skin.material.roughnessMap]) {
      const chart=skin.geometry.getAttribute(map.channel ? 'uv'+map.channel : 'uv');
      assert.equal(chart?.count,skin.geometry.attributes.position.count,name+' has UVs for each mapped surface');
    }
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
    // Open lids should lie against the optical surface at either profile.
    // A detached upper rim is especially visible during an oblique close-up.
    const lidVertices=lids.geometry.attributes.position;
    const cornea=eyes.geometry.attributes.position;
    const rim=new T.Vector3(), optic=new T.Vector3();
    for(let i=0;i<lidVertices.count;i++) {
      rim.fromBufferAttribute(lidVertices,i);
      let nearest=Infinity;
      for(let j=0;j<cornea.count;j++) {
        nearest=Math.min(nearest,rim.distanceToSquared(optic.fromBufferAttribute(cornea,j)));
      }
      assert.ok(nearest<.0025**2,'every open eyelid vertex must sit within 2.5 mm of its cornea');
    }
    // At each eye's centre, the moving margin must meet the open socket
    // and reach the lower lid when the character blinks or goes to sleep.
    const blink=lids.geometry.morphAttributes.position[0];
    for(const side of [-1,1]) {
      const xs=[];
      for(let i=0;i<cornea.count;i++) if(side*cornea.getX(i)>0) xs.push(cornea.getX(i));
      const left=Math.min(...xs),right=Math.max(...xs),center=(left+right)/2;
      function midHeights(attribute,morph) {
        const ys=[];
        for(let i=0;i<attribute.count;i++) {
          if(Math.abs(attribute.getX(i)-center)<.08*(right-left)) {
            ys.push(attribute.getY(i)+(morph ? morph.getY(i) : 0));
          }
        }
        return ys;
      }
      const surface=midHeights(cornea),top=Math.max(...surface),bottom=Math.min(...surface);
      assert.ok(Math.abs(Math.min(...midHeights(lidVertices))-top)<.001, name+' raised eyelid meets the socket');
      const closed=Math.min(...midHeights(lidVertices,blink));
      assert.ok(closed<=bottom+.0002 && closed>=bottom-.4*(top-bottom), name+' blink reaches the lower lash');
    }
    assert.deepEqual(gltf.animations.map(c=>c.name),['Idle','Walk','Run','Jump','Interact','Boat']);
    const mixer=new T.AnimationMixer(gltf.scene);
    // Measure the planted ankle in world coordinates as the body advances.
    // The contact phase must stay anchored independently of shin flexion.
    const actorHeight={toto:1.38,joel:1.22,mother:1.65,father:1.79}[name];
    const ankle=gltf.scene.getObjectByName('LeftFoot');
    const wrist=gltf.scene.getObjectByName('LeftHand');
    const elbow=gltf.scene.getObjectByName('LeftForearm');
    const shin=gltf.scene.getObjectByName('LeftShin');
    const hips=gltf.scene.getObjectByName('Hips');
    const point=new T.Vector3();
    const leftTread=[];
    for(let i=0;i<soleMesh.geometry.attributes.position.count;i++) {
      if(soleMesh.geometry.attributes.position.getX(i)>0) leftTread.push(i);
    }
    function soleHeight() {
      gltf.scene.updateMatrixWorld(true);
      let floor=Infinity;
      for(const i of leftTread) floor=Math.min(floor,soleMesh.getVertexPosition(i,point).y);
      return floor;
    }
    for(const [gait,stride,stance] of [['Walk',.73,.60],['Run',1.22,.40]]) {
      mixer.stopAllAction();
      const clip=gltf.animations.find(c=>c.name===gait);
      mixer.clipAction(clip).play();
      const planted=[];
      for(const fraction of [.04,.20,.44,.74,.96]) {
        const phase=stance*fraction;
        mixer.setTime(clip.duration*phase);
        planted.push(ankle.getWorldPosition(point).z+phase*actorHeight*stride);
        const floor=soleHeight();
        assert.ok(floor>-.003 && floor<.009,name+' '+gait+' shoe missed contact by '+floor);
      }
      assert.ok(Math.max(...planted)-Math.min(...planted)<.005,name+' '+gait+' foot slips in stance');
      if(gait==='Run') {
        mixer.setTime(clip.duration*.12);
        const backOfSwing=wrist.quaternion.clone(), extendedElbow=elbow.rotation.x;
        mixer.setTime(clip.duration*.46);
        assert.ok(elbow.rotation.x<extendedElbow-.35,name+' sprint elbow does not drive through');
        mixer.setTime(clip.duration*.76);
        assert.ok(wrist.quaternion.angleTo(backOfSwing)>.20,name+' sprint wrist stays rigid');
      }
    }
    mixer.stopAllAction();
    const jump=gltf.animations.find(c=>c.name==='Jump');
    mixer.clipAction(jump).play();
    mixer.setTime(.10*jump.duration);
    const anticipation=hips.position.y;
    mixer.setTime(.18*jump.duration);
    const launchKnee=shin.rotation.x;
    assert.ok(hips.position.y>anticipation+.06*actorHeight,name+' jump misses its push-off');
    mixer.setTime(.48*jump.duration);
    assert.ok(shin.rotation.x>launchKnee+.5 && soleHeight()>.07*actorHeight,name+' jump misses its airborne tuck');
    mixer.setTime(.78*jump.duration);
    const impactHeight=hips.position.y;
    mixer.setTime(.85*jump.duration);
    assert.ok(soleHeight()<.008 && hips.position.y<impactHeight-.035*actorHeight,name+' jump misses its landing compression');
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
          if(/Thigh|Shin|Foot|Toe/.test(joint)) legVertices.push(i);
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
            for(const i of legVertices) {
              skin.getVertexPosition(i,point).applyMatrix4(toHull);
              assert.ok(point.y>=deck-.001,name+' leg passes through the floorboards');
              assert.ok(Math.abs(point.x)<.24 && (rowing ? point.z>midpoint : point.z<midpoint),name+' leg leaves its footwell');
            }
            toHull.copy(hull.matrixWorld).invert().multiply(soleMesh.matrixWorld);
            const outsole=soleMesh.geometry.attributes.position;
            for(let i=0;i<outsole.count;i++) {
              soleMesh.getVertexPosition(i,point).applyMatrix4(toHull);
              assert.ok(point.y>=deck-.001,name+' outsole passes through floorboard');
              assert.ok(Math.abs(point.x)<.24 && (rowing ? point.z>midpoint : point.z<midpoint),name+' outsole leaves its footwell');
              const sole=soles[Number(outsole.getX(i)<0)];
              if(point.y<sole.y) sole.copy(point);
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
  for (let i = 0; i < n; i++) {
    stepWorld(w, 1 / 30);
    sampleTestHands(w.toto.current,'Toto');
    sampleTestHands(w.joel.current,'Joel');
  }
}
function press(w, action) {
  act(action);
  frame(w);
  // The object responds on contact. Let the recorded gameplay input finish
  // its short approach and sampled reach before checking its effect.
  for(let i=0;w.sim.contact && !w.sim.contact.committed && i<110;i++) frame(w);
}
// Find a navigable route using the real floor plan, then walk it with the game controller.
function walkTo(w, target, replans=0) {
  assert.ok(replans<14,'Moving obstacles prevented a clear path to '+JSON.stringify(target));
  const {
      p
    } = w.sim,
    save = useGame.getState().save;
  input.stick=[0,0];
  frame(w,replans ? 6 : 32);
  const panelX=w.apt.panel.position.x;
  const loose=w.apt.physics.items.filter(item=>item!==w.apt.physics.carried).flatMap(item=>{
    item.body.updateAABB();
    const {lowerBound:a,upperBound:b}=item.body.aabb;
    return a.y>=Math.max(.15,w.sim.height)+1.35 ? [] : [{x:(a.x+b.x)/2,z:(a.z+b.z)/2,w:b.x-a.x,d:b.z-a.z}];
  });
  const obstacles = [...w.apt.obstacles,...loose,...Object.values(w.apt.collectibles).filter(g=>g.visible && g.userData.collider).map(g=>g.userData.collider),doorFootprint(w.apt.door),
    {...w.apt.panelCollider,x:w.apt.panel.position.x,z:w.apt.panel.position.z+.085,d:.36},
    ...(save.level>=3 && !save.sailing ? boatFootprint(w.sim.boatPos.x,w.sim.boatPos.z,w.sim.heading) : [])];
  const task=chapters[save.level]?.tasks[save.step];
  const touch=task && !task.board && !task.sailing ? storyContact(task.target,w.apt,p,save.level) : null;
  if(touch) target=touch(new T.Vector3());
  const step = .24,
    origin = p.clone(),
    queue = [[0, 0]],
    parents = new Map([['0,0', null]]);
  let match;
  for (let n = 0; n < queue.length; n++) {
    const [x, z] = queue[n],
      px = origin.x + x * step,
      pz = origin.z + z * step;
    const spot=new T.Vector3(px,0,pz);
    if (Math.hypot(target.x - px, target.z - pz) < (touch ? .98 : 1.12) &&
        (!touch || handApproach(spot,target,obstacles,save.brother,Math.max(0,w.sim.height-.65))) &&
        !(save.level === 4 && save.step === 2 && pz > -3.91)) {
      match = [x, z];
      break;
    }
    for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const a = x + dx,
        b = z + dz,
        k = a + ',' + b,
        nx = origin.x + a * step,
        nz = origin.z + b * step;
      if (parents.has(k) || Math.abs(nx) > 8.7 || Math.abs(nz) > 4.9 || !clearPath({x:px,z:pz},{x:nx,z:nz},obstacles,.26)) continue;
      parents.set(k, [x, z]);
      queue.push([a, b]);
    }
  }
  // After unlatching the pantry, the younger brother can be standing
  // beside the moving panel. Step back until both bodies clear its sweep.
  const yieldToPanel=!match && save.level===4 && save.step===2 && panelX>4.73;
  if(yieldToPanel) {
    let clearance=0;
    for(const candidate of queue) {
      const x=origin.x+candidate[0]*step,z=origin.z+candidate[1]*step;
      const score=z-w.apt.panel.position.z+.25*Math.hypot(x-w.sim.buddy.x,z-w.sim.buddy.z);
      if(score>clearance) {clearance=score;match=candidate;}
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
    if(Math.abs(w.apt.panel.position.x-panelX)>.10)return walkTo(w,target,replans+1);
    for (let tick=0;tick<40;tick++) {
      const dx=gx-p.x, dz=gz-p.z;
      if (Math.hypot(dx,dz)<.045) break;
      const yaw=input.yaw+w.sim.orbit.yawCorrection;
      const cos=Math.cos(yaw), sin=Math.sin(yaw);
      input.stick=[(dx*cos-dz*sin)*4,(dx*sin+dz*cos)*4];
      frame(w);
    }
    if(Math.hypot(gx-p.x,gz-p.z)>.075)return walkTo(w,target,replans+1);
  }
  input.stick = [0, 0];
  if(yieldToPanel) {frame(w,40);return walkTo(w,target,replans+1);}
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
      err = Math.atan2(Math.sin(wanted - w.sim.facing), Math.cos(wanted - w.sim.facing));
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
      assert.equal(w.sim.jumpState,'preparing');
      assert.equal(w.toto.current.userData.clip,'Jump');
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
        for (let i=0; useGame.getState().save.light < task.minLight && i<5; i++) press(w,'more');
        assert.ok(useGame.getState().save.light>=task.minLight);
      }
      if (task.maxLight !== undefined) {
        for (let i=0; useGame.getState().save.light > task.maxLight && i<5; i++) press(w,'less');
        assert.ok(useGame.getState().save.light<=task.maxLight);
      }
      press(w, 'interact');
      if(task.scene==='departure') {
        assert.equal(useGame.getState().modal,'departure');
        assert.equal(useGame.getState().line,'','the farewell owns the voice track');
        useGame.getState().close();
      }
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

function householdWorld(t, level, checkpoint) {
  const previous = useGame.getState();
  resetInput();
  input.yaw=0;
  useGame.getState().patchSave({...fresh(level), openingSeen: true,
    completed: Array.from({length: level}, (_, i) => i), ...checkpoint});
  useGame.getState().start();
  useGame.getState().close();
  const w = world(level);
  t.after(() => {
    w.apt.dispose();
    w.dusts.dispose();
    w.tide.dispose();
    resetInput();
    useGame.setState(previous);
    useGame.getState().patchSave(previous.save);
  });
  frame(w, 11);
  return w;
}

test('sitting follows the chair, pauses mid-movement and swaps brothers on walkable ground', t => {
  const w = householdWorld(t, 1, {pos: [2.31, -1.62]});
  assert.equal(useGame.getState().householdPrompt, 'Sit on the chair');
  // This final step is shorter than the periodic walking checkpoint interval.
  w.sim.p.z-=.06;
  frame(w);
  const floor = w.sim.p.clone();
  press(w, 'interact');
  const site = w.sim.rest.site, pelvis = w.toto.current.position;
  assert.equal(site.kind, 'sit');
  const entering = pelvis.clone();
  useGame.getState().open('pause');
  frame(w, 10);
  assert.ok(pelvis.distanceTo(entering) < 1e-8);
  useGame.getState().close();
  frame(w, 150);
  assert.equal(w.toto.current.userData.clip, 'Sit');
  assert.ok(pelvis.distanceTo(site.anchor.getWorldPosition(new T.Vector3())) < .001);
  assert.equal(useGame.getState().householdPrompt, 'Stand up');
  assert.deepEqual(w.sim.p.toArray(), floor.toArray());
  const saved = JSON.parse(memory.get('lumen.save.guest'));
  assert.deepEqual(saved.pos,[floor.x,floor.z]);
  assert.ok(!blocked(...saved.pos, w.apt.obstacles, .24));
  // Another object can occupy the space where the actor originally stood.
  w.apt.obstacles.push({x:floor.x, z:floor.z, w:.36, d:.36});
  press(w, 'swap');
  frame(w, 210);
  assert.equal(w.sim.rest, null);
  assert.equal(useGame.getState().save.brother, 'Joel');
  assert.ok(!blocked(pelvis.x, pelvis.z, w.apt.obstacles, .18));
  assert.ok(pelvis.y < .01 && pelvis.distanceTo(floor) > .3);
});

test('either brother can settle into the nearest sofa cushion and get back up', async t => {
  for (const [brother,pos] of [['Toto',[-.50,-1.97]],['Joel',[-1.24,-1.97]]]) {
    await t.test(brother,t=>{
      const w=householdWorld(t,0,{brother,pos}), sim=w.sim;
      const actor=(brother==='Toto' ? w.toto : w.joel).current;
      assert.equal(useGame.getState().householdKey,'home:sofa');
      const floor=sim.p.clone();
      // A stale touch button or keyboard action after leaving the cushion cannot
      // start a long automatic trip back. Keep the displayed prompt stale for this tick.
      sim.p.set(-1.25,0,-3.75);
      press(w,brother==='Toto' ? 'household' : 'use:home:sofa');
      assert.equal(sim.rest,null);
      sim.p.copy(floor);
      frame(w);
      // Another family member walks beside the selected seat; the follower
      // also occupies the aisle. Both must yield to the approaching actor.
      const dad=sim.household.Father;
      dad.point.set(.16,0,-1.89);
      dad.rest=0;
      dad.waypoint=1;
      sim.buddy.set(.32,0,-2.10);
      press(w,brother==='Toto' ? 'household' : 'use:home:sofa');
      assert.equal(sim.rest?.site.key,'sofa');
      const site=sim.rest.site;
      const observed=new Set();
      for(let i=0;i<300 && sim.rest.time<1;i++){
        const previous=actor.position.clone();
        frame(w);
        observed.add(sim.rest.stage);
        assert.ok(previous.distanceTo(actor.position)<.14,'actor stays continuous during entry');
        if(sim.rest.stage==='approach' && sim.rest.waypoint<sim.rest.path.length){
          assert.ok(!blocked(actor.position.x,actor.position.z,w.apt.obstacles,.19),'alignment step stays in the aisle');
          assert.ok(Math.hypot(actor.position.x-dad.point.x,actor.position.z-dad.point.z)>.32,'father clears the approach');
          assert.ok(Math.hypot(actor.position.x-sim.buddy.x,actor.position.z-sim.buddy.z)>.28,'sibling clears the approach');
        }
      }
      assert.deepEqual(observed,new Set(['approach','align','transfer']));
      assert.equal(sim.rest.time,1);
      assert.equal(actor.userData.clip,'Sit');
      assert.ok(actor.position.distanceTo(site.anchor.getWorldPosition(new T.Vector3()))<.001);
      assert.deepEqual(sim.p.toArray(),floor.toArray());
      press(w,'interact');
      frame(w,300);
      assert.equal(sim.rest,null);
      assert.ok(!blocked(sim.p.x,sim.p.z,w.apt.obstacles,.24),'returns to clear floor');
      assert.equal(useGame.getState().save.brother,brother);
      assert.equal(useGame.getState().save.step,0);
    });
  }
});

test('Joel can sleep beside the memory-box objective and wake before completing it', t => {
  const w = householdWorld(t, 7, {step: 2, light: 0, brother: 'Joel', pos: [-5.16, -3.80]});
  assert.equal(useGame.getState().near, false);
  assert.equal(useGame.getState().householdPrompt, 'Sleep on the bed');
  press(w, 'household');
  frame(w, 210);
  const bed = w.sim.rest.site;
  assert.equal(w.joel.current.userData.clip, 'Sleep');
  assert.ok(w.joel.current.position.distanceTo(bed.anchor.getWorldPosition(new T.Vector3())) < .001);
  assert.equal(useGame.getState().householdPrompt, 'Wake up');
  assert.equal(useGame.getState().save.step, 2);
  input.stick = [1, 0];
  frame(w, 1);
  input.stick = [0, 0];
  frame(w, 210);
  assert.equal(w.sim.rest, null);
  assert.ok(!blocked(w.sim.p.x, w.sim.p.z, w.apt.obstacles));
  // The foot of the bed is a seat approach. Walk around to the box latch.
  walkTo(w,landmarks.bed);
  press(w, 'interact');
  assert.equal(useGame.getState().completion, 7);
  assert.ok(useGame.getState().save.treasures.includes(chapters[7].treasure));
});

test('the nearby-action selector wraps, uses the displayed fixture and drops out-of-reach selections', t => {
  const w=householdWorld(t,1,{pos:[7.58,-.71]});
  const state=useGame.getState, stream=w.apt.root.getObjectByName('Tap water');
  const count=state().choiceCount, first=state().householdKey, seen=new Set();
  assert.ok(count>=2);
  for(let i=0;i<count;i++) {
    seen.add(state().householdKey);
    press(w,'cycleObject');
  }
  assert.equal(seen.size,count);
  assert.equal(state().householdKey,first);
  assert.ok(seen.has('prop:kitchen-tap'));
  while(state().householdKey!=='prop:kitchen-tap') press(w,'cycleObject');
  assert.equal(state().householdPrompt,'Turn on the tap');
  press(w,'interact');
  frame(w,12);
  assert.equal(stream.visible,true);
  assert.equal(state().householdPrompt,'Turn off the tap');
  press(w,'use:prop:kitchen-tap');
  frame(w,38);
  assert.equal(stream.visible,false);
  w.sim.p.set(0,0,3.5);
  frame(w,10);
  assert.notEqual(state().householdKey,'prop:kitchen-tap');
  press(w,'use:prop:kitchen-tap');
  frame(w,12);
  assert.equal(stream.visible,false);
  assert.equal(state().save.step,0);
});

test('the keepsakes on the bed and desk respond in place between story objectives', t => {
  const w=householdWorld(t,0,{step:1,pos:[-6.55,-2.37]});
  const {bed,compass}=w.apt.collectibles;
  press(w,'use:story:bed');
  frame(w,20);
  assert.ok(bed.userData.lid.rotation.x < -1.2);
  press(w,'use:story:bed');
  frame(w,32);
  assert.ok(Math.abs(bed.userData.lid.rotation.x)<.01);
  w.sim.p.set(-7.61,0,2.61);
  frame(w,8);
  press(w,'use:story:compass');
  frame(w,1);
  assert.ok(Math.abs(compass.userData.needle.rotation.y)>.2);
  frame(w,55);
  assert.equal(Math.abs(compass.userData.needle.rotation.y),0);
  // Reach the drawing pad from the same aisle without lifting the compass.
  w.sim.p.set(-7.75,0,2.69);
  frame(w,8);
  press(w,'use:prop:desk-sketch');
  frame(w,45);
  assert.ok(w.apt.root.getObjectByName('Boat pencil sketch').geometry.drawRange.count>60);
  assert.equal(useGame.getState().save.step,1);
});

test('parent conversations need a clear approach and end when the player walks away', t => {
  const w = householdWorld(t, 0, {pos: [6.70, 1.98]});
  assert.equal(useGame.getState().householdPrompt, 'Talk to Mother');
  press(w, 'interact');
  assert.equal(w.sim.familyTalk.active.parent, 'Mother');
  const mother = w.mother.current.position.clone();
  frame(w, 20);
  assert.ok(w.mother.current.position.distanceTo(mother) < .001);
  input.stick = [0, -1];
  frame(w, 55);
  resetInput();
  assert.equal(w.sim.familyTalk.active, null);
  assert.equal(useGame.getState().line, '');
  const father = w.sim.household.Father;
  father.point.set(-4.23, 0, 1.98);
  father.rest = 4;
  w.sim.p.set(-3.31, 0, 1.98);
  frame(w, 11);
  press(w, 'household');
  assert.equal(w.sim.familyTalk.active, null, 'a wall blocks speech even inside the distance threshold');
  w.sim.p.set(-4.85, 0, 1.98);
  frame(w, 11);
  assert.equal(useGame.getState().householdPrompt, 'Talk to Father');
  press(w, 'household');
  assert.equal(w.sim.familyTalk.active.parent, 'Father');
  assert.equal(useGame.getState().save.step, 0);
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

test('jump pose and sole events follow the same arc at 30, 60 and 120 Hz', async () => {
  const {advanceJump,beginJump,moveCharacter,motor,height}=await import('../client/src/game/mechanics/locomotion.js');
  for (const role of ['Toto','Joel']) for (const hz of [30,60,120]) {
    const jump={jumpState:'grounded',jump:0}, events=[];
    beginJump(jump,role,3.45);
    const dt=1/hz;
    let apex=0,previousPhase=0;
    while (jump.jumpState!=='grounded') {
      const event=advanceJump(jump,dt);
      if (event) events.push(event);
      assert.ok(jump.jumpPhase>=previousPhase && jump.jumpPhase<=1);
      previousPhase=jump.jumpPhase;
      if (jump.jumpState==='airborne') assert.ok(jump.jumpPhase>=.18 && jump.jumpPhase<.78);
      else assert.equal(jump.jump,0);
      if (event==='land') assert.equal(jump.jumpState,'landing');
      apex=Math.max(apex,jump.jump);
      assert.ok(jump.jumpTime<1.5);
    }
    assert.ok(Math.abs(apex-height[role]*.255)<.002);
    assert.deepEqual(events,['takeoff','land']);
    assert.equal(jump.jumpPhase,1);
  }
  const mover=motor(), p=new T.Vector3();
  mover.velocity.set(0,3);
  moveCharacter(p,mover,0,0,1.55,.1,[],true);
  assert.ok(Math.abs(p.z-.3)<1.e-6,'releasing movement in the air preserves forward momentum');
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

test('the keepsakes rest on their furniture at their quest markers', async t => {
  // The real scans supply the geometry. Their embedded textures need no pixel decoding for raycasts.
  const loader = new GLTFLoader().register(() => ({
    name: 'geometry-only-test',
    loadTexture: async () => new T.Texture()
  }));
  const scans = {};
  for (const name of ['vintage_day_bed', 'throw_pillows_01', 'vintage_oil_lamp']) {
    const data = await readFile(new URL('../client/public/models/' + name + '.glb', import.meta.url));
    scans[name] = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  }

  for (const [variant, models] of [['fallback', undefined], ['scanned', scans]]) {
    await t.test(variant, t => {
      const apt = buildApartment(undefined, models);
      t.after(() => apt.dispose());
      apt.root.updateMatrixWorld(true);
      for (const [id, name] of [['compass', 'Bedroom desk'], ['bed', 'Bedroom bed'], ['shell', 'Bedside keepsake table'], ['star', 'Chart shelf']]) {
        const support = apt.root.getObjectByName(name);
        const item = apt.collectibles[id];
        assert.ok(support, name);
        const position = item.getWorldPosition(new T.Vector3());
        const level = chapters.findIndex(chapter => chapter.tasks.some(task => task.target === id));
        const step = chapters[level].tasks.findIndex(task => task.target === id);
        const marker = targetPoint({level, step});
        assert.ok(Math.hypot(position.x - marker.x, position.z - marker.z) < .001, item.name + ' marker');

        const bounds = new T.Box3().setFromObject(item,true);
        const center = bounds.getCenter(new T.Vector3());
        const collider = item.userData.collider;
        assert.ok(Math.hypot(collider.x - center.x, collider.z - center.z) < .002, item.name + ' collider');
        for (const loose of apt.physics.items) {
          assert.ok(!bounds.intersectsBox(new T.Box3().setFromObject(loose.group)), item.name + ' overlaps ' + loose.name);
        }
        const surface = support.children.filter(child => child !== item);
        const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
        const gaps = [];
        const samples = (min, mid, max) => [min, (min + mid) / 2, mid, (mid + max) / 2, max];
        for (const x of samples(bounds.min.x, position.x, bounds.max.x)) {
          for (const z of samples(bounds.min.z, position.z, bounds.max.z)) {
            ray.ray.origin.set(x, bounds.max.y + 1, z);
            const [hit] = ray.intersectObjects(surface, true);
            assert.ok(hit, item.name + ' extends beyond ' + name);
            gaps.push(bounds.min.y - hit.point.y);
          }
        }
        // A rigid object can bridge small folds in the bedding. A tabletop is flat.
        const tolerance = name === 'Bedroom bed' ? .025 : .001;
        assert.ok(gaps.every(gap => Math.abs(gap) <= tolerance), item.name + ' footprint gaps: ' + gaps);
        assert.ok(gaps.some(gap => Math.abs(gap) < .004), item.name + ' has no surface contact');
      }
    });
  }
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


test('rowing controls move relative to the active brother and keep his orbit through a turn', async t => {
  const savedYaw = input.yaw;
  t.after(() => { input.yaw = savedYaw; });
  const groundDirection = object => object.getWorldDirection(new T.Vector3()).setY(0).normalize();
  const up = new T.Vector3(0, 1, 0);
  for (const [control, brother, forward, turnKey] of [
    ['KeyW', 'Toto', true, null], ['KeyS', 'Joel', false, null],
    ['stick up', 'Joel', true, 'KeyA'], ['stick down', 'Toto', false, 'KeyD']
  ]) {
    await t.test(control, t => {
      const w = householdWorld(t, 3, {sailing: true, brother, pos: [0, .5], light: 3});
      const actor = brother === 'Joel' ? w.joel.current : w.toto.current;
      frame(w, 24);
      const original = groundDirection(actor);
      assert.ok(groundDirection(w.camera).dot(original) > .99, 'boarding view must face with the rower');
      if (turnKey) {
        const orbitOffset = .55;
        input.yaw += orbitOffset;
        input.held.add(turnKey);
        frame(w, 45);
        resetInput();
        frame(w, 48);
        const facing = groundDirection(actor);
        const turn = original.clone().cross(facing).y;
        assert.ok(turnKey === 'KeyA' ? turn > .35 : turn < -.35, 'held steering must pivot the rower');
        assert.ok(groundDirection(w.camera).dot(facing.applyAxisAngle(up, orbitOffset)) > .99,
          'the camera must follow the turn and retain the manual orbit offset');
      }
      const before = w.boat.position.clone(), facing = groundDirection(actor);
      if (turnKey) input.stick = [0, forward ? -1 : 1];
      else input.held.add(control);
      frame(w, 30);
      const travel = w.boat.position.clone().sub(before).setY(0);
      assert.ok(travel.dot(facing) * (forward ? 1 : -1) > .45, 'boat traveled in the wrong direction');
    });
  }
});

test('oars drive only in water, clear the surface on recovery, reverse, pivot and coast',()=>{
  const row=rowingState(), boat=makeBoat();
  const sail=(forward,steer,depth=1)=>advanceRowing(row,forward,steer,1/60,depth);
  for(let i=0;i<240;i++) sail(1,0,0);
  assert.equal(row.speed,0);
  for(let i=0;i<240;i++) sail(1,0);
  assert.ok(row.speed>1);
  assert.equal(row.heading,0);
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

test('swapping brothers sets the held sketchbook down before switching control',t=>{
  const w=householdWorld(t,0,{step:2,pos:[2.93,4.10]});
  const phys=w.apt.physics;
  assert.equal(useGame.getState().propPrompt,'Pick up sketchbook');
  act('interact');
  frame(w);
  assert.ok(w.sim.contact && !phys.carried,'the initial reach has not lifted the book');
  frame(w,90);
  assert.equal(phys.carried?.name,'sketchbook');
  const item=phys.carried;
  press(w,'swap');
  assert.ok(phys.placing && !phys.placing.released);
  assert.equal(useGame.getState().save.brother,'Toto');
  const plan=phys.placing;
  frame(w,75);
  assert.ok(plan.released);
  assert.equal(phys.carried,null);
  assert.equal(useGame.getState().save.brother,'Joel');
  assert.ok(Math.abs(item.body.position.y-plan.end.y)<.012,'book is supported where it was placed');
});

test('walking away during a reach leaves the fixture untouched', t=>{
  const w=householdWorld(t,0,{step:1,pos:[7.54,2.62]});
  act('use:prop:dresser-drawer');
  frame(w);
  assert.ok(w.sim.contact && !w.sim.contact.committed);
  input.stick=[0,-1];
  frame(w,35);
  resetInput();
  assert.equal(w.sim.contact,null);
  const option=w.apt.objects.nearby(new T.Vector3(7.54,0,2.64),w.apt.obstacles).find(o=>o.id==='dresser-drawer');
  assert.equal(option?.label,'Open the ticket drawer');
});

test('the parents touch the saucer and sill during their household routines',async t=>{
  const {touchRig,poseTouch,restoreTouch}=await import('../client/src/game/characters/touchPose.js');
  const {groundFeet}=await import('../client/src/game/characters/groundFeet.js');
  const w=householdWorld(t,0,{step:1,pos:[0,1.25]});
  const loader=new GLTFLoader().register(()=>({name:'rig-only',loadTexture:async()=>new T.Texture()}));
  const parents=[];
  for(const [role,actor] of [['Mother',w.mother.current],['Father',w.father.current]]) {
    const bytes=await readFile(new URL('../client/public/models/'+role.toLowerCase()+'.glb',import.meta.url));
    const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    actor.add(scene);
    parents.push({role,actor,rig:touchRig(scene,groundFeet(scene)),gap:Infinity});
  }
  for(let i=0;i<1500 && parents.some(p=>p.gap>=.023);i++) {
    frame(w);
    for(const parent of parents) {
      const {actor,rig}=parent;
      restoreTouch(rig);
      const contact=actor.userData.contact;
      poseTouch(rig,actor,contact);
      if(!contact?.touched) continue;
      const arm=rig.arms[contact.side];
      const pad=rig.fingers.localToWorld(rig.fingers.getVertexPosition(arm.tip,new T.Vector3()));
      parent.gap=Math.min(parent.gap,pad.distanceTo(contact.point));
    }
  }
  for(const {role,gap} of parents) assert.ok(gap<.023,role+' missed the fixture ('+gap+' m)');
});

test('both brothers can carry fruit and eat it only on contact with their animated lips',async t=>{
  for(const brother of ['Toto','Joel']) await t.test(brother,t=>{
    const w=householdWorld(t,0,{step:1,brother,pos:[6.41,-2.02]});
    const actor=brother==='Joel' ? w.joel.current : w.toto.current;
    press(w,'use:prop:orange-1');frame(w,20);
    const snack=w.sim.snack;
    assert.ok(snack,'top orange was picked up from the dining bowl');
    assert.equal(snack.phase,'carry');
    assert.equal(useGame.getState().propPrompt,'Eat the orange');
    const start=w.sim.p.clone();
    input.stick=[0,1];frame(w,14);resetInput();
    assert.ok(start.distanceTo(w.sim.p)>.12,'can walk with fruit');
    press(w,'interact');frame(w,5);
    assert.equal(snack.count,0);
    useGame.getState().open('pause');frame(w,20);
    assert.equal(snack.count,0);
    useGame.getState().close();
    let checked=0;
    for(let i=0;w.sim.snack && i<280;i++){
      const before=snack.count,contact=snack.atLips;
      const distance=snack.center.clone().add(snack.biteOffset).distanceTo(snack.mouth);
      frame(w);
      if(snack.count!==before) {
        assert.ok(contact && distance<.014,brother+' mouth gap '+distance);
        checked++;
      }
    }
    assert.equal(checked,3,brother+' completed all bites');
    assert.equal(actor.userData.snack,null);
    assert.equal(snack.food.node.visible,false);
    assert.equal(w.apt.objects.use('orange-1'),null);
    assert.ok(w.apt.objects.use('orange-2')?.food);
    assert.equal(useGame.getState().save.step,1);
  });
});

test('shelf foods and the plated fish can be eaten from the actual gameplay prompt',async t=>{
  for(const brother of ['Toto','Joel']) await t.test(brother,t=>{
    const w=householdWorld(t,0,{step:1,brother,pos:[4.72,3.87]});
    press(w,'use:prop:fridge-door');frame(w,36);
    function eat(id,prompt,bites) {
      press(w,'use:prop:'+id);frame(w,21);
      const snack=w.sim.snack;
      assert.ok(snack,id);
      assert.equal(useGame.getState().propPrompt,prompt);
      press(w,'interact');frame(w,150);
      assert.equal(snack.count,bites,id+' all bites finished');
      assert.equal(w.sim.snack,null);
      assert.equal(snack.food.node.visible,false);
    }
    for(const name of ['apple','pear','cheese']) eat('fridge-'+name,'Eat the '+name,3);
    press(w,'use:prop:fridge-door');frame(w,36);
    w.sim.p.set(7.79,0,2.66);frame(w,20);
    eat('serve-fish','Eat the fish fry',2);
  });
});

test('Father starts facing Twentyfour and can turn to his child for a conversation',t=>{
  const w=householdWorld(t,0,{step:1,pos:[1.72,.40]});
  frame(w,42);
  const father=w.father.current,screen=w.apt.tv.screenPoint;
  assert.equal(w.sim.household.Father.watching,true);
  assert.equal(w.apt.tv.channel.id,'news');
  const facing=new T.Vector3(0,0,1).applyQuaternion(father.quaternion);
  const toScreen=screen.clone().sub(father.position);toScreen.y=0;
  assert.ok(facing.dot(toScreen.normalize())>.99);
  assert.equal(father.userData.clip,'Idle');
  assert.ok(!father.userData.contact);
  press(w,'use:home:talk:Father');
  assert.equal(w.sim.familyTalk.active?.parent,'Father');
});


test('the family departure comes from the kitchen objective and restoring the checkpoint keeps the parents away',async t=>{
  const {parentsAtHome,canReplayDeparture}=await import('../shared/game-data/chapters.js');
  const w=householdWorld(t,0,{step:3,pos:[7.45,2.6]});
  assert.ok(!canReplayDeparture(useGame.getState().save));
  press(w,'interact');
  assert.equal(useGame.getState().modal,'departure');
  assert.equal(useGame.getState().save.step,4);
  const persisted=cleanSave(JSON.parse(memory.get('lumen.save.guest')));
  assert.equal(parentsAtHome(persisted),false);
  assert.equal(canReplayDeparture(persisted),true);
  frame(w,3);
  const savedAt=w.sim.p.clone();
  assert.ok(w.sim.departureView);
  input.stick=[1,0];
  frame(w,8);
  assert.deepEqual(w.sim.p,savedAt);
  resetInput();useGame.getState().close();frame(w);
  assert.equal(w.mother.current.visible,false);
  assert.equal(w.father.current.visible,false);
  assert.equal(w.sim.departureView,null);
  assert.ok(w.toto.current.visible && w.joel.current.visible);
  assert.equal(w.apt.objects.nearby(w.sim.p,w.apt.obstacles).some(o=>o.id==='season-fish'),false);
  assert.ok(!useGame.getState().householdPrompt.startsWith('Talk to'));
  const replaySave=JSON.stringify(useGame.getState().save);
  useGame.getState().open('departure');frame(w,5);useGame.getState().close();frame(w);
  assert.equal(JSON.stringify(useGame.getState().save),replaySave);
  assert.ok(parentsAtHome(fresh(7)));
  assert.ok(w.sim.p.distanceTo(savedAt)<.001);
});

test('replaying the farewell at sea restores the boat and the active rower',async t=>{
  const w=householdWorld(t,3,{sailing:true,step:2,brother:'Joel',pos:[0,1.4]});
  const at=w.sim.p.clone(), actor=w.joel.current,locks=actor.userData.rowLocks,camera=w.camera.position.clone();
  useGame.getState().open('departure');frame(w,8);
  assert.equal(w.boat.visible,false);
  assert.ok(w.father.current.visible);
  useGame.getState().close();frame(w);
  assert.equal(w.boat.visible,true);
  assert.equal(w.father.current.visible,false);
  assert.equal(actor.userData.rowLocks,locks);
  assert.equal(actor.userData.clip,'Boat');
  assert.ok(w.sim.p.distanceTo(at)<.001);
  assert.ok(w.camera.position.distanceTo(camera)<.3);
  assert.equal(useGame.getState().save.brother,'Joel');
});
