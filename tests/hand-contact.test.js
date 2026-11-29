import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {Group, Raycaster, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {modelNames} from '../client/src/game/environments/interior.js';
import {poseTouch,restoreTouch} from '../client/src/game/characters/touchPose.js';
import {advanceHandContact,beginHandContact,reachableHand} from '../client/src/game/mechanics/handContact.js';
import {blocked} from '../client/src/game/mechanics/collision.js';
import {doorFootprint} from '../client/src/game/mechanics/footprint.js';
import {furnishingIds} from '../shared/game-data/furnishings.js';
import {attachTestRig} from './helpers/handRig.js';

const dt=1/60;
const surfaceDirections=[
  new Vector3(1,0,0),new Vector3(-1,0,0),new Vector3(0,1,0),
  new Vector3(0,-1,0),new Vector3(0,0,1),new Vector3(0,0,-1)
];
// A fingertip could reach an arbitrary marker floating over an object. Probe
// the mesh itself, including the rendered instances in each cupboard shutter.
function surfaceAt(node,point) {
  node.updateWorldMatrix(true,true);
  const ray=new Raycaster(), origin=new Vector3();
  ray.far=.022;
  return surfaceDirections.some(direction=>{
    ray.set(origin.copy(point).addScaledVector(direction,-.011),direction);
    return ray.intersectObject(node,true).some(hit=>hit.point.distanceTo(point)<.008);
  });
}

function findStance(apt,id,role,target,colliders,previous) {
  function tryPoint(from) {
    if (Math.abs(from.x)>8.75 || Math.abs(from.z)>4.98 || blocked(from.x,from.z,colliders,.24)) return;
    const option=apt.objects.nearby(from,colliders.filter(c=>!c.smallProp)).find(o=>o.id===id);
    if (!option) return;
    const approach=reachableHand(from,option.contact,colliders,role,0,id);
    if (approach) return {from,approach,label:option.label};
  }
  if (previous) {
    const same=tryPoint(previous);
    if (same) return same;
  }
  for (const radius of [.78,.51,.35]) {
    for (let i=0;i<24;i++) {
      const theta=i*Math.PI/12;
      const attempt=tryPoint(new Vector3(target.x+radius*Math.cos(theta),0,target.z+radius*Math.sin(theta)));
      if (attempt) return attempt;
    }
  }
}

function touchFixture(apt,id,role,actor,rig,colliders,previous) {
  const resolve=apt.objects.contact(id);
  const target=resolve(new Vector3());
  assert.ok(surfaceAt(resolve.node,target),id+' contact is suspended off the rendered surface');
  const stance=findStance(apt,id,role,target,colliders,previous);
  assert.ok(stance,role+' cannot reach '+id+(previous?' to operate it again':''));
  const sim={p:stance.from.clone(),facing:0};
  const tip=new Vector3();
  let commits=0;
  function fingertipGap(contact) {
    const arm=rig.arms[contact.side];
    arm.hand.updateWorldMatrix(true,false);
    rig.fingers.updateWorldMatrix(true,false);
    rig.fingers.getVertexPosition(arm.tip,tip);
    return rig.fingers.localToWorld(tip).distanceTo(contact.point);
  }
  beginHandContact(sim,actor,resolve,stance.approach,()=>{
    assert.ok(fingertipGap(sim.contact)<.023,role+' triggered '+id+' before touching it');
    assert.ok(apt.objects.use(id));
    commits++;
  });
  for (let frame=0;frame<180 && sim.contact;frame++) {
    advanceHandContact(sim,actor,dt,colliders,false);
    assert.ok(!blocked(sim.p.x,sim.p.z,colliders,.231),id+' approach entered an obstacle');
    restoreTouch(rig);
    actor.position.copy(sim.p);
    actor.rotation.y=sim.facing;
    if (sim.contact) poseTouch(rig,actor,sim.contact,null);
    apt.objects.update(dt);
  }
  restoreTouch(rig);
  assert.equal(commits,1,role+' must physically operate '+id+' exactly once');
  assert.equal(sim.contact,null);
  for (let frame=0;frame<100;frame++) apt.objects.update(dt);
  return {standing:sim.p,label:stance.label};
}

test('each brother touches every manual furnishing with its rigged fingertip in both apartment builds',async t=>{
  const document=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  t.after(()=>{if (document===undefined) delete globalThis.document;else globalThis.document=document;});
  const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new Texture()}));
  const models={};
  await Promise.all(modelNames.map(async name=>{
    const bytes=await readFile(new URL('../client/public/models/'+name+'.glb',import.meta.url));
    models[name]=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  }));
  for (const [variant,scans] of [['scanned',models],['fallback',undefined]]) {
    await t.test(variant,t=>{
      const apt=buildApartment(undefined,scans);
      t.after(()=>apt.dispose());
      const panel={...apt.panelCollider,x:apt.panel.position.x,z:apt.panel.position.z+.085,d:.36,isPanel:true};
      const door={...doorFootprint(apt.door),h:2.72,isDoor:true};
      const loose=apt.physics.items.map(({body})=>{
        body.updateAABB();
        const {lowerBound:a,upperBound:b}=body.aabb;
        return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,w:b.x-a.x,d:b.z-a.z,smallProp:true};
      });
      const colliders=[...apt.obstacles,panel,door,...Object.values(apt.collectibles).map(o=>o.userData.collider).filter(Boolean),...loose];
      for (const role of ['Toto','Joel']) {
        const actor=new Group(),rig=attachTestRig(actor,role);
        for (const id of furnishingIds) {
          // Studying the china shelf is an observation. All other fixtures use a hand.
          if (id==='china-shelf') continue;
          assert.equal(typeof apt.objects.contact(id),'function',id);
          const first=touchFixture(apt,id,role,actor,rig,colliders);
          const after=apt.objects.nearby(first.standing,colliders.filter(c=>!c.smallProp)).find(option=>option.id===id);
          assert.ok(after,role+' lost the '+id+' control while using it');
          if (after.label!==first.label) {
            touchFixture(apt,id,role,actor,rig,colliders,first.standing);
          }
        }
        // The pantry slides towards the dining chair when the passage opens.
        // Its shelf, bookmark and blocking panel must move together.
        panel.x=apt.panel.position.x=4.7;
        const open=touchFixture(apt,'recipe-books',role,actor,rig,colliders);
        touchFixture(apt,'recipe-books',role,actor,rig,colliders,open.standing);
        panel.x=apt.panel.position.x=7.48;
      }
    });
  }
});
