import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AnimationMixer,Group,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {groundFeet} from '../client/src/game/characters/groundFeet.js';
import {poseTouch,restoreTouch,touchRig} from '../client/src/game/characters/touchPose.js';
import {buildApartment} from '../client/src/game/environments/apartment.js';

test('both brothers keep two hands on a prop through supported set-down and withdrawal', async t=>{
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  t.after(()=>{if(original) globalThis.document=original;else delete globalThis.document;});
  const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new Texture()}));
  async function load(name) {
    const file=await readFile(new URL('../client/public/models/'+name+'.glb',import.meta.url));
    return loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  }
  const models={};
  for(const name of ['side_table_01','binder_notebook','ceramic_vase_02','vintage_electric_kettle','vintage_oil_lamp']) models[name]=await load(name);
  for(const role of ['Toto','Joel']) for(const onTable of [false,true]) await t.test(role+(onTable?' at the side table':' on the floor'),async t=>{
    const apartment=buildApartment(undefined,models),phys=apartment.physics;
    t.after(()=>apartment.dispose());
    const actor=new Group(),{scene,animations}=await load(role.toLowerCase());actor.add(scene);
    // Toto is turned towards the corner of the sketchbook after picking it
    // up. The near edge of the side table must remain usable beside its lamp.
    actor.position.set(...(onTable ? [2.93,0,role==='Toto' ? 4.013 : 4.10] : [.1,0,2]));
    actor.rotation.y=onTable ? (role==='Toto' ? 3.508 : Math.PI) : 0;
    const rig=touchRig(scene,groundFeet(scene)),mixer=new AnimationMixer(scene);
    mixer.clipAction(animations.find(a=>a.name==='Idle')).play();
    const frame={pos:actor.position,facing:actor.rotation.y,handHeight:role==='Toto' ? .82 : .73,people:[actor.position]};
    const item=phys.items.find(p=>p.name==='sketchbook');
    for(let i=0;i<60;i++) phys.step(1/60,frame);
    assert.ok(phys.lift(item));
    for(let i=0;i<80;i++) phys.step(1/60,frame);
    let releases=0;
    assert.ok(phys.setDown(actor.position,actor.rotation.y,()=>releases++,role));
    const plan=phys.placing;
    assert.equal(!!plan.surface,onTable);
    assert.equal(phys.setDown(actor.position,actor.rotation.y,null,role),false);
    const from=item.body.position.clone();phys.step(0,frame);
    assert.deepEqual(item.body.position,from);
    let previous=item.group.position.clone(),withdrawing=false;
    for(let i=0;i<100;i++){
      restoreTouch(rig);mixer.update(1/60);phys.step(1/60,frame);
      poseTouch(rig,actor,null,phys.carried,phys.placing);
      assert.ok(item.group.position.distanceTo(previous)<.05,'set-down moves continuously');
      previous.copy(item.group.position);
      if(plan.released){withdrawing ||= plan.weight<1&&plan.weight>0;continue;}
      for(const [j,arm] of rig.arms.entries()){
        const pad=rig.fingers.localToWorld(rig.fingers.getVertexPosition(arm.tip,new Vector3()));
        const hold=item.group.localToWorld(item.handholds[j].clone());
        assert.ok(pad.distanceTo(hold)<.02,role+' finger contact on the load');
      }
      assert.ok(!item.body.collisionResponse && phys.carried===item);
    }
    assert.equal(releases,1);assert.ok(withdrawing && !phys.placing && !phys.carried);
    assert.ok(item.body.collisionResponse);
    assert.ok(Math.abs(item.body.position.y-item.h/2-(onTable ? .93 : 0))<.006);
  });
  await t.test('an object entering the chosen spot interrupts placement and the boy keeps his grip',t=>{
    const apartment=buildApartment(undefined,models),phys=apartment.physics;
    t.after(()=>apartment.dispose());
    const pos=new Vector3(0,0,2);
    const frame={pos,facing:0,handHeight:.82,people:[pos]};
    const book=phys.items.find(p=>p.name==='sketchbook'),vase=phys.items.find(p=>p.name==='ceramic vase');
    phys.lift(book);
    for(let i=0;i<80;i++) phys.step(1/60,frame);
    let released=false;
    assert.ok(phys.setDown(pos,0,()=>{released=true;},'Toto'));
    const {x,z}=phys.placing.end;
    vase.body.position.set(x,vase.h/2+.001,z);vase.body.velocity.setZero();
    vase.body.aabbNeedsUpdate=true;vase.body.wakeUp();
    for(let i=0;i<85;i++) {
      if(phys.placing) phys.placing.contact=true;
      phys.step(1/60,frame);
    }
    assert.equal(released,false);assert.equal(phys.placing,null);assert.equal(phys.carried,book);
    assert.ok(book.body.position.y>.75,'book returns to carrying height');
  });
});
