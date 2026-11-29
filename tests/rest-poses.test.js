import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Group, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {armForOar} from '../client/src/game/characters/oarGrip.js';
import {restPalms,restoreRestPalms,supportBedPalm} from '../client/src/game/characters/restHands.js';
import {restClips} from '../client/src/game/characters/restClips.js';
import {groundFeet, supportRestFeet, restoreLegPose} from '../client/src/game/characters/groundFeet.js';

async function loadRig(name) {
  const loader = new GLTFLoader().register(() => ({ name: 'geometry-only', loadTexture: async () => new Texture() }));
  const buf = await readFile(new URL('../client/public/models/' + name.toLowerCase() + '.glb', import.meta.url));
  const {scene} = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  return scene;
}

test('both brothers sit on the cushion and lie with their heads toward the pillow', async () => {
  for (const name of ['Toto','Joel']) {
    const scene=await loadRig(name), skin=scene.getObjectByName(name), mixer=new AnimationMixer(scene);
    for (const clip of restClips(scene).filter(c=>c.name==='Sit'||c.name==='Sleep')) {
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      mixer.update(.1);
      scene.updateMatrixWorld(true);
      const sitting = clip.name === 'Sit';
      const head = scene.getObjectByName('Head').getWorldPosition(new Vector3());
      const ankle = scene.getObjectByName('LeftFoot').getWorldPosition(new Vector3());
      const knee = scene.getObjectByName('LeftShin').getWorldPosition(new Vector3());
      const wrist = scene.getObjectByName('LeftHand').getWorldPosition(new Vector3());
      if (sitting) {
        assert.ok(head.y > .45 && Math.abs(head.z) < .08);
        assert.ok(wrist.y>.12 && wrist.y<.19 && wrist.z>.12 && wrist.z<knee.z,'palm rests over the lap');
        assert.ok(knee.z > .27 && ankle.y < -.06 && Math.abs(knee.z - ankle.z) < .06);
      } else {
        assert.ok(head.z < -.4 && head.y < .23 && ankle.z > .45 && ankle.y < .15);
      }
      const point = new Vector3();
      let pelvisBottom = Infinity, occiput = Infinity;
      for (let i = 0; i < skin.geometry.attributes.position.count; i++) {
        skin.getVertexPosition(i, point);
        if(point.z<-.51 && point.z>-.64) occiput=Math.min(occiput,point.y);
        if (Math.abs(point.z) < .12 && Math.abs(point.x) < .15) pelvisBottom = Math.min(pelvisBottom, point.y);
      }
      if(!sitting) assert.ok(occiput>.065 && occiput<.12,name+' head meets the raised pillow');
      assert.ok(Math.abs(pelvisBottom) < .022, name + ' ' + clip.name + ' contact: ' + pelvisBottom);
    }
  }
});

test('both boys lift their shoes onto the bed before lowering their shoulders, and support their heels on the quilt', async () => {
  for(const name of ['Toto','Joel']) {
    const model=await loadRig(name), actor=new Group();
    const clips=restClips(model), feet=groundFeet(model), mixer=new AnimationMixer(model);
    actor.add(model);
    const joint=id=>model.getObjectByName(id).getWorldPosition(new Vector3());
    const lie=mixer.clipAction(clips.find(c=>c.name==='LieDown')).play();
    const pose=phase=>{
      lie.time=phase;
      mixer.update(0);
      actor.updateMatrixWorld(true);
    };
    pose(.32);
    assert.ok(joint('LeftFoot').y < -.07 && joint('Head').y>.46, name+' starts on the edge of the bed');
    pose(.50);
    assert.ok(joint('LeftFoot').y>.14 && joint('RightFoot').y>.14, name+' draws both heels onto the quilt');
    assert.ok(joint('Head').y>.40,name+' still sits upright while pulling up feet');
    pose(.88);
    assert.ok(joint('Head').z<-.23 && joint('Head').y>.25,name+' reclines through a supported intermediate pose');
    mixer.stopAllAction();
    mixer.clipAction(clips.find(c=>c.name==='Sleep')).play();
    mixer.update(.08);
    actor.userData={clip:'Sleep',restStand:new Vector3(),restFloor:0,restPhase:1,restPlant:0,restHeelY:.075};
    actor.position.y=.44;
    actor.userData.restHeelY+=actor.position.y;
    supportRestFeet(feet,actor);
    actor.updateMatrixWorld(true);
    for(const leg of feet.legs) {
      const heel=Math.min(...leg.soleSamples.map(i=>feet.shoe.localToWorld(feet.shoe.getVertexPosition(i,new Vector3())).y));
      assert.ok(Math.abs(heel-actor.userData.restHeelY)<.014,name+' heel contacts the measured blanket, gap '+(heel-actor.userData.restHeelY));
    }
    restoreLegPose(feet);
  }
});

// Intersect a vertical line through sampled palm and finger vertices with the
// dressed body. Pairing crossings tests the occupied space of each thigh,
// including where a hand appears clear from above but passes through its side.
function handClearance(model, role) {
  const skin=model.getObjectByName(role), fingers=model.getObjectByName('Articulated_fingers');
  const legs=skin.geometry.attributes.skinIndex;
  const isBody=skin.skeleton.bones.map(b=>/Hips|Thigh|Shin|Spine|Chest/.test(b.name));
  const geometry=skin.geometry, indices=geometry.index;
  const triangles=[], vertices=new Map();
  for(let i=0;i<indices.count;i+=3) {
    const ids=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
    if(!ids.every(id=>isBody[legs.getX(id)])) continue;
    triangles.push(ids.map(id=>{
      if(!vertices.has(id)) vertices.set(id,new Vector3());
      return vertices.get(id);
    }));
  }
  const pt=new Vector3();
  return ()=>{
    for(const [id,v] of vertices)skin.getVertexPosition(id,v);
    const cells=new Map();
    const bucket=n=>Math.floor(n/.04);
    for(const tri of triangles) {
      const [a,b,c]=tri;
      const left=bucket(Math.min(a.x,b.x,c.x)), right=bucket(Math.max(a.x,b.x,c.x));
      const back=bucket(Math.min(a.z,b.z,c.z)), front=bucket(Math.max(a.z,b.z,c.z));
      for(let x=left;x<=right;x++) for(let z=back;z<=front;z++) {
        const key=x*100+z;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(tri);
      }
    }
    let deepest=0;
    for(let i=0;i<fingers.geometry.attributes.position.count;i+=23) {
      fingers.getVertexPosition(i,pt);
      const hits=[];
      for(const [a,b,c] of cells.get(bucket(pt.x)*100+bucket(pt.z)) || []) {
        const x=pt.x-a.x, z=pt.z-a.z;
        const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
        const det=bx*cz-cx*bz;
        if(Math.abs(det)<1e-12)continue;
        const u=(x*cz-cx*z)/det, v=(bx*z-x*bz)/det;
        if(u>=0 && v>=0 && u+v<=1)hits.push(a.y+u*(b.y-a.y)+v*(c.y-a.y));
      }
      hits.sort((a,b)=>a-b);
      if(hits.length%2)continue;
      for(let j=0;j<hits.length;j+=2) {
        deepest=Math.max(deepest,Math.min(pt.y-hits[j],hits[j+1]-pt.y));
      }
    }
    return deepest;
  };
}

test('both brothers keep their fingers outside the lap and body throughout the rest clips', async ()=>{
  for(const role of ['Toto','Joel']) {
    const model=await loadRig(role), mixer=new AnimationMixer(model);
    const check=handClearance(model,role);
    for(const clip of restClips(model)) {
      mixer.stopAllAction();
      const action=mixer.clipAction(clip).play();
      for(let i=0;i<=24;i++) {
        action.time=clip.duration*i/24;
        mixer.update(0);
        model.updateMatrixWorld(true);
        const depth=check();
        assert.ok(depth<.0035,role+' '+clip.name+' '+i+'/24, hand penetrated '+Math.round(depth*1000)+' mm');
      }
    }
  }
});

test('a planted palm meets the mattress and releases cleanly as the bed moves', async ()=>{
  for(const role of ['Toto','Joel']) {
    const model=await loadRig(role), actor=new Group(), bed=new Group();
    const mixer=new AnimationMixer(model), arms=['Left','Right'].map(s=>armForOar(model,s));
    const palms=restPalms(model,arms), fingers=model.getObjectByName('Articulated_fingers');
    const marker=new Group(), point=new Vector3(), pad=new Vector3(), left=arms[0];
    const clip=restClips(model).find(c=>c.name==='LieDown');
    const action=mixer.clipAction(clip).play();
    actor.add(model); bed.add(actor,marker);
    actor.userData={clip:'Sleep',restPhase:.648,restPalms:[marker,marker,marker]};
    action.time=actor.userData.restPhase;
    mixer.update(0);
    model.updateMatrixWorld(true);
    const before=palms.bones.map(b=>b.quaternion.clone());
    const weights=fingers.geometry.attributes.skinIndex, id=fingers.skeleton.bones.indexOf(left.hand);
    function handBottom() {
      let y=Infinity;
      for(let i=0;i<weights.count;i+=9) {
        if(weights.getX(i)!==id)continue;
        fingers.localToWorld(fingers.getVertexPosition(i,point));
        if(point.y<y){y=point.y;pad.copy(point);}
      }
      return y;
    }
    handBottom();
    marker.position.copy(pad);
    marker.position.y-=.022;
    marker.position.z+=.024;
    for(const [y,yaw] of [[0,0],[.43,-.62]]) {
      bed.position.y=y;bed.rotation.y=yaw;
      bed.updateMatrixWorld(true);
      supportBedPalm(palms,actor);
      bed.updateMatrixWorld(true);
      const gap=handBottom()-marker.getWorldPosition(point).y;
      assert.ok(Math.abs(gap)<.006,role+' palm-to-mattress gap '+Math.round(gap*1000)+' mm');
      restoreRestPalms(palms);
      assert.ok(palms.bones.every((b,i)=>b.quaternion.equals(before[i])),'release restores the underlying clip');
    }
  }
});
