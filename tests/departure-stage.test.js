import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AnimationMixer,Matrix4,Group,PerspectiveCamera,Mesh,MeshBasicMaterial,BoxGeometry,Raycaster,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {stageDeparture,resetDeparture} from '../client/src/game/characters/departureStage.js';
import {entranceX,thresholdZ} from '../client/src/game/environments/entrance.js';
import {blocked} from '../client/src/game/mechanics/collision.js';
import {groundFeet} from '../client/src/game/characters/groundFeet.js';
import {poseTouch,restoreTouch,touchRig} from '../client/src/game/characters/touchPose.js';

function scene(t) {
  const doc=globalThis.document;
  if(!doc)globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  const apt=buildApartment(),camera=new PerspectiveCamera(49,1.6,.03,50);
  const actors=Object.fromEntries(['Mother','Father','Toto','Joel'].map(role=>[role,new Group()]));
  t.after(()=>{resetDeparture(apt,actors);apt.dispose();if(!doc)delete globalThis.document;});
  return {apt,camera,actors};
}

test('both parents cross the open apartment threshold, enter the lift and fade as the boys watch',t=>{
  const {apt,camera,actors}=scene(t);
  const {entryway}=apt, {hall,door,elevatorLeaves}=entryway, dt=1/60;
  const childX=entranceX,eye=new Vector3(childX,1.31,4.39);
  assert.ok(blocked(childX,thresholdZ,apt.obstacles,.23));
  const beam=new Raycaster(eye,new Vector3(0,0,1),0,1.5);
  apt.root.updateMatrixWorld(true);
  assert.ok(beam.intersectObject(door,true).length);
  const jambs=apt.obstacles.filter(b=>!(b.z===thresholdZ && b.x===entranceX));
  const sheets=[];
  for(const role of ['Mother','Father']){
    const mat=new MeshBasicMaterial({transparent:role==='Mother',opacity:role==='Mother'?.88:1});
    const mesh=new Mesh(new BoxGeometry(),mat);actors[role].add(mesh);
    sheets.push([mat,mat.transparent,mat.opacity]);
    t.after(()=>{mesh.geometry.dispose();mat.dispose();});
  }
  const cues=[],footfalls=new Set(),opacity=[];
  for(let frame=0;frame<=690;frame++){
    const time=frame*dt;
    stageDeparture(actors,camera,apt,{phase:'exit',beat:2,time},dt,(kind,role)=>{
      if(role)footfalls.add(role+kind);else cues.push(kind);
    });
    for(const [role,actor] of Object.entries(actors)){
      const {x,z}=actor.position;
      const leaf=door.worldToLocal(actor.position.clone());
      const toDoor=Math.hypot(Math.max(-leaf.x,0,leaf.x-1.38),Math.max(0,Math.abs(leaf.z)-.065));
      assert.ok(toDoor>.32,role+' clears the swinging leaf');
      for(const other of Object.values(actors)){
        if(other!==actor)assert.ok(actor.position.distanceTo(other.position)>.51,'family members pass without overlapping');
      }
      assert.ok(!blocked(x,z,jambs,.19),role+' walked into the apartment furnishings at '+time);
      if(Math.abs(z-thresholdZ)<.24) {
        assert.ok(Math.abs(x-entranceX)<.52,role+' crosses inside the jambs');
        assert.ok(door.rotation.y>1.50,'clear front door');
      }
      if(Math.abs(z-(thresholdZ+3.74))<.22)
        assert.ok(elevatorLeaves[0].position.x<-1.21 && Math.abs(x-entranceX)<.50,'open lift gate');
    }
    if(frame===5*60){
      apt.root.updateMatrixWorld(true);
      assert.equal(beam.intersectObject(door,true).length,0,'open wood leaf clears sight line');
    }
    if(time>9.2 && time<9.7)opacity.push(actors.Father.userData.departureOpacity);
  }
  assert.ok(opacity.at(0)>.9 && opacity.at(-1)<.4);
  assert.deepEqual(cues,['door-open','lift-chime','door-close']);
  for(const role of ['Mother','Father']) {
    assert.ok(footfalls.has(role+'left') && footfalls.has(role+'right'));
    assert.ok(actors[role].position.z>9.6 && !actors[role].visible);
  }
  for(const child of [actors.Toto,actors.Joel]){
    assert.ok(child.position.z<thresholdZ && child.visible);
    const view=new Vector3(0,0,1).applyQuaternion(child.quaternion);
    assert.ok(view.dot(actors.Father.position.clone().sub(child.position).normalize())>.96);
  }
  resetDeparture(apt,actors);
  for(const [mat,original,alpha] of sheets){assert.equal(mat.transparent,original);assert.equal(mat.opacity,alpha);assert.ok(mat.depthWrite);}
  assert.ok(!hall.visible && door.rotation.y===0);
  for(const actor of Object.values(actors)){assert.equal(actor.userData.departureHand,undefined);assert.equal(actor.userData.departureOpacity,undefined);}
});

test("Father's rigged right hand engages the moving front-door lever",async t=>{
  const {apt,actors,camera}=scene(t),actor=actors.Father;
  const bytes=await readFile(new URL('../client/public/models/father.glb',import.meta.url));
  const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new Texture()}));
  const {scene:model,animations}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  actor.add(model);
  const rig=touchRig(model,groundFeet(model)),dt=1/60,pad=new Vector3();
  const mixer=new AnimationMixer(model);
  mixer.clipAction(animations.find(clip=>clip.name==='Idle')).play();
  const skin=model.getObjectByName('Father'),indices=skin.geometry.attributes.skinIndex;
  const bodyJoints=new Set(['Head','Neck','Spine','Hips','Chest','LeftUpperLeg','RightUpperLeg']);
  const shell=[];
  for(let i=0;i<indices.count;i+=5)if(bodyJoints.has(skin.skeleton.bones[indices.getX(i)]?.name)) shell.push(i);
  assert.ok(shell.length>350);
  const transform=new Matrix4(),sample=new Vector3();
  let worst=0,count=0,minClearance=Infinity;
  for(let i=0;i<=163;i++){
    const time=i*dt;
    stageDeparture(actors,camera,apt,{phase:'exit',beat:2,time},dt);
    restoreTouch(rig);
    mixer.update(dt);
    const hand=actor.userData.departureHand;
    poseTouch(rig,actor,hand);
    actor.updateWorldMatrix(true,true);skin.updateMatrixWorld();
    apt.entryway.door.updateWorldMatrix(true,false);
    transform.copy(apt.entryway.door.matrixWorld).invert().multiply(skin.matrixWorld);
    for(const vertex of shell){
      skin.getVertexPosition(vertex,sample).applyMatrix4(transform);
      const dx=Math.max(-sample.x,0,sample.x-1.38), dz=Math.max(0,Math.abs(sample.z)-.065);
      minClearance=Math.min(minClearance,Math.hypot(dx,dz));
    }
    if(hand?.weight>.98){
      rig.fingers.localToWorld(rig.fingers.getVertexPosition(rig.arms[hand.side].tip,pad));
      worst=Math.max(worst,pad.distanceTo(hand.point));
      count++;
    }
  }
  assert.ok(minClearance>.025,'minimum animated skull and torso clearance from the swinging door '+minClearance);
  assert.ok(count>=45,'time spent gripping the moving handle '+count);
  assert.ok(worst<.023,'worst pad-to-handle gap '+worst);
});
