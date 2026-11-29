import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {reachableHand} from '../client/src/game/mechanics/handContact.js';

function apartment(t) {
  const original=globalThis.document;
  if(!original) globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  const apt=buildApartment();
  t.after(()=>{apt.dispose();if(!original) delete globalThis.document;});
  return apt;
}

test('the school desks and railway have physically reachable working parts for both brothers',t=>{
  const apt=apartment(t);
  const approaches=[
    ['study-globe',-7.53,1.24],
    ['toto-schoolbag',-8.23,.02],
    ['joel-schoolbag',-8.26,2.57],
    ['wind-toy-train',-5.14,4.04]
  ];
  for(const [id,x,z] of approaches) {
    const pos=new T.Vector3(x,0,z);
    const action=apt.objects.nearby(pos,apt.obstacles).find(o=>o.id===id);
    assert.ok(action,id+' appears at its own station');
    for(const role of ['Toto','Joel']) assert.ok(reachableHand(pos,action.contact,apt.obstacles,role,0,id),role+' can reach '+id);
  }
  const globe=apt.root.getObjectByName('Spinning globe'), train=apt.root.getObjectByName('Wind-up locomotive');
  const origin=train.position.clone(),flap=apt.objects.contact('joel-schoolbag');
  const closed=flap(new T.Vector3());
  for(const [id] of approaches) apt.objects.use(id);
  apt.study.update(0);
  assert.equal(globe.rotation.y,0);assert.deepEqual(train.position,origin);
  for(let i=0;i<45;i++) apt.study.update(1/60);
  assert.ok(globe.rotation.y>1);assert.ok(train.position.distanceTo(origin)>.15);
  assert.ok(flap(new T.Vector3()).distanceTo(closed)>.16);
  apt.objects.use('joel-schoolbag');
  for(let i=0;i<90;i++) apt.study.update(1/60);
  assert.ok(flap(new T.Vector3()).distanceTo(closed)<.004);
});

test('both satchels sit on slats inside their desks and their flaps clear the desktop throughout opening',t=>{
  const apt=apartment(t);
  apt.root.updateMatrixWorld(true);
  for(const id of ['toto-schoolbag','joel-schoolbag']) {
    const bag=apt.root.getObjectByName(id),rack=bag.parent,desk=rack.parent;
    const collider=apt.obstacles.find(item=>item.support===desk);
    const bottom=new T.Box3().setFromObject(bag,true).min.y;
    const origin=bag.getWorldPosition(new T.Vector3());
    const rackMeshes=rack.children.filter(node=>node.isMesh);
    const bounds=new T.Box3();
    for(const mesh of rackMeshes) bounds.expandByObject(mesh,true);
    assert.ok(Math.abs(bounds.min.y)<.001,'rack feet meet the floor');
    assert.ok(bounds.min.x>collider.x-collider.w/2 && bounds.max.x<collider.x+collider.w/2);
    assert.ok(bounds.min.z>collider.z-collider.d/2 && bounds.max.z<collider.z+collider.d/2);
    for(const dx of [-.11,.11]) {
      const ray=new T.Raycaster(new T.Vector3(origin.x+dx,bottom+.007,origin.z),new T.Vector3(0,-1,0));
      assert.ok(Math.abs(ray.intersectObjects(rackMeshes)[0].point.y-bottom)<.001,id+' bears on the slats');
    }
    const up=new T.Raycaster(new T.Vector3(origin.x,.55,origin.z),new T.Vector3(0,1,0));
    const underside=up.intersectObjects(desk.children.filter(node=>node.isMesh))[0].point.y;
    apt.objects.use(id);
    for(let frame=0;frame<105;frame++) {
      apt.study.update(1/60);
      assert.ok(bounds.setFromObject(bag,true).max.y<underside-.012,id+' flap cleared the desk');
    }
  }
});

test('active pan turns the fish, pauses when Mother steps away, and replenishes a cool serving plate',t=>{
  const apt=apartment(t), {cooking}=apt;
  const pos=new T.Vector3(7.79,0,2.66);
  const seasoning=()=>apt.objects.nearby(pos,apt.obstacles).find(o=>o.id==='season-fish');
  assert.equal(seasoning(),undefined);
  cooking.update(1/60,true);
  const press=seasoning();
  for(const role of ['Toto','Joel']) assert.ok(reachableHand(pos,press.contact,apt.obstacles,role,0,'season-fish'));
  const handle=press.contact(new T.Vector3());
  apt.objects.use('season-fish');
  for(let i=0;i<22;i++) cooking.update(1/60,true);
  assert.ok(press.contact(new T.Vector3()).y<handle.y-.06);
  assert.equal(seasoning(),undefined);
  for(let i=0;i<50;i++) cooking.update(1/60,true);
  assert.ok(seasoning());assert.ok(press.contact(new T.Vector3()).distanceTo(handle)<.001);
  const serving=()=>apt.objects.nearby(pos,apt.obstacles).find(o=>o.id==='serve-fish');
  for(const role of ['Toto','Joel']) assert.ok(reachableHand(pos,serving().contact,apt.obstacles,role,0,'serve-fish'));
  const first=apt.objects.use('serve-fish'),second=apt.objects.use('serve-fish');
  assert.equal(first.food.name,'fish fry');
  assert.notEqual(first.food.node,second.food.node);
  first.food.onBite(1,2);assert.ok(first.food.node.scale.x<1);
  for(const result of [first,second]) result.food.node.removeFromParent();
  assert.equal(serving(),undefined);
  for(let i=0;i<120;i++) assert.equal(cooking.update(1/60,false),false);
  const rest=cooking.grip(new T.Vector3());
  cooking.update(.05,false);assert.ok(cooking.grip(new T.Vector3()).distanceTo(rest)<.00001);
  let height=0,pulses=0;
  for(let i=0;i<255;i++) {
    if(cooking.update(1/60,true)) pulses++;
    height=Math.max(height,cooking.turningFish.position.y);
  }
  assert.ok(height>.15);assert.ok(pulses>0);
  assert.ok(serving());
});

test('Mother keeps her animated hand on the turner while frying and plating the same slice',async t=>{
  const [{readFile},{GLTFLoader},{groundFeet},{poseTouch,restoreTouch,touchRig},{household,updateParent},{restParentHand}]=await Promise.all([
    import('node:fs/promises'),import('three/addons/loaders/GLTFLoader.js'),import('../client/src/game/characters/groundFeet.js'),
    import('../client/src/game/characters/touchPose.js'),import('../client/src/game/mechanics/locomotion.js'),import('../client/src/game/mechanics/parentHands.js')
  ]);
  const apt=apartment(t), bytes=await readFile(new URL('../client/public/models/mother.glb',import.meta.url));
  const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new T.Texture()}));
  const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const actor=new T.Group(),player=new T.Vector3(),dt=1/60,state=household('Mother');
  actor.add(scene);
  const rig=touchRig(scene,groundFeet(scene)), pad=new T.Vector3();
  for(let i=0;i<2;i++) apt.objects.use('serve-fish').food.node.visible=false;
  let engaged=0, worst=0;
  for(let i=0;i<370;i++) {
    updateParent(actor,'Mother',state,player,dt,apt.obstacles,0);
    restParentHand(actor,'Mother',state,apt,player,dt);
    restoreTouch(rig);
    const contact=actor.userData.contact;
    poseTouch(rig,actor,contact);
    if(contact?.touched && contact.cooking) {
      const arm=rig.arms[contact.side];
      rig.fingers.localToWorld(rig.fingers.getVertexPosition(arm.tip,pad));
      if(contact.weight>.98) {worst=Math.max(worst,pad.distanceTo(contact.point));engaged++;}
    }
    apt.cooking.update(dt,Boolean(contact?.touched && contact.cooking));
  }
  assert.ok(engaged>275,'frying hand stayed engaged during the flip and plate');
  assert.ok(worst<.033,'maximum handle separation '+worst.toFixed(3)+' metres');
  assert.equal(apt.objects.use('serve-fish')?.food.node,apt.cooking.turningFish);
});

test('both production hand rigs can operate the school furniture and lime press', async t=>{
  const [{attachTestRig},{advanceHandContact,beginHandContact},{poseTouch,restoreTouch}]=await Promise.all([
    import('./helpers/handRig.js'),import('../client/src/game/mechanics/handContact.js'),import('../client/src/game/characters/touchPose.js')
  ]);
  const dt=1/60;
  for(const role of ['Toto','Joel']) {
    const apt=apartment(t),actor=new T.Group(),rig=attachTestRig(actor,role);
    apt.cooking.update(dt,true);
    // Operate each clasp once closed and again at its new, open position.
    const stations=[['study-globe',-7.53,1.24],['toto-schoolbag',-8.23,.02],['joel-schoolbag',-8.26,2.57],['wind-toy-train',-5.14,4.04],['season-fish',7.79,2.47],['serve-fish',7.79,2.66]];
    for(const [id,x,z] of stations.flatMap(spot=>spot[0].endsWith('schoolbag') ? [spot,spot] : [spot])) {
      const sim={p:new T.Vector3(x,0,z),facing:0},end=apt.objects.contact(id);
      const approach=reachableHand(sim.p,end,apt.obstacles,role,0,id);
      let hit=0;
      beginHandContact(sim,actor,end,approach,()=>{
        const arm=rig.arms[sim.contact.side],pad=rig.fingers.getVertexPosition(arm.tip,new T.Vector3());
        assert.ok(rig.fingers.localToWorld(pad).distanceTo(sim.contact.point)<.023);
        assert.ok(apt.objects.use(id));hit++;
      },.5);
      for(let frame=0;sim.contact && frame<175;frame++) {
        advanceHandContact(sim,actor,dt,apt.obstacles,false);
        restoreTouch(rig);
        actor.position.copy(sim.p);actor.rotation.y=sim.facing;
        poseTouch(rig,actor,sim.contact);
        apt.study.update(dt);apt.cooking.update(dt,true);
      }
      assert.equal(hit,1,role+' touched '+id);restoreTouch(rig);
    }
  }
});
