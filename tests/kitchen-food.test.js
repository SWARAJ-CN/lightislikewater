import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3,Group,Raycaster,Vector3} from 'three';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {reachableHand,beginHandContact,advanceHandContact} from '../client/src/game/mechanics/handContact.js';
import {poseTouch,restoreTouch} from '../client/src/game/characters/touchPose.js';
import {blocked} from '../client/src/game/mechanics/collision.js';
import {attachTestRig} from './helpers/handRig.js';

function setup(t) {
  const doc=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  const apt=buildApartment();
  t.after(()=>{apt.dispose();if(doc===undefined) delete globalThis.document;else globalThis.document=doc;});
  return apt;
}

function press(apt,role,actor,rig,id,side) {
  const contact=apt.objects.contact(id),at=contact(new Vector3());
  let stance=null,approach=null;
  for(const offset of [0,-.12,.12,-.26,.26,-.4,.4]) {
    const from=new Vector3(at.x+offset,0,at.z+side*.73);
    if(blocked(from.x,from.z,apt.obstacles,.24)) continue;
    const option=apt.objects.nearby(from,apt.obstacles).find(item=>item.id===id);
    if(!option || !(approach=reachableHand(from,contact,apt.obstacles,role,0,id))) continue;
    stance=from;break;
  }
  assert.ok(stance,role+' can approach '+id);
  const sim={p:stance.clone(),facing:0};
  let used=null;
  beginHandContact(sim,actor,contact,approach,()=>{used=apt.objects.use(id);},.15);
  for(let frame=0;frame<200 && sim.contact;frame++) {
    advanceHandContact(sim,actor,1/60,apt.obstacles,false);
    restoreTouch(rig);
    actor.position.copy(sim.p);actor.rotation.y=sim.facing;
    if(sim.contact) poseTouch(rig,actor,sim.contact,null);
    apt.kitchenFood.update(1/60);
  }
  assert.ok(used,role+' makes hand contact with '+id);
  return used;
}

test('both brothers can finish each serving, using the real shelf, bowl and door',async t=>{
  for(const role of ['Toto','Joel']) await t.test(role,t=>{
    const apt=setup(t),actor=new Group(),rig=attachTestRig(actor,role);
    const fridge=apt.root.getObjectByName('Kitchen refrigerator');
    const collider=apt.obstacles.find(b=>b.support===fridge);
    assert.ok(collider && blocked(fridge.position.x,fridge.position.z,[collider],.24));
    const shelfFoods=['fridge-apple','fridge-pear','fridge-cheese'];
    for(const id of shelfFoods) assert.equal(apt.objects.use(id),null,'stock is behind the door');
    const door=fridge.getObjectByName('Sliding refrigerator door');
    const closed=door.position.clone();
    function finish(id,side) {
      const grip=apt.objects.contact(id),point=grip(new Vector3());
      // Verify a contact resolver targets the visible piece, including its peel.
      const ray=new Raycaster();
      const hit=[new Vector3(0,0,1),new Vector3(0,1,0),new Vector3(1,0,0)].some(axis=>{
        for(const k of [-1,1]) {
          ray.set(point.clone().addScaledVector(axis,-k*.015),axis.clone().multiplyScalar(k));ray.far=.033;
          if(ray.intersectObject(grip.node,true).some(h=>h.point.distanceTo(point)<.008)) return true;
        }return false;
      });
      assert.ok(hit,id+' targets an actual fingertip surface');
      const {food}=press(apt,role,actor,rig,id,side);
      assert.equal(food.node,grip.node);assert.equal(apt.objects.use(id),null,'one portion can only be taken once');
      const body=food.node.children[0];
      if(food.name!=='cheese') {
        const span=new Box3().setFromObject(body,true).getSize(new Vector3());
        assert.ok(span.x>=.07 && span.x<=.091,'the fruit fits in a child’s palm');
      }
      if(food.name==='orange') {
        const fullSkin=body.geometry;
        food.onPrepare();
        assert.notEqual(body.geometry,fullSkin,'peeling uncovers the juicy segments');
        const petal=food.node.children.at(-1).children[0];
        assert.equal(petal.rotation.x,0);
        apt.kitchenFood.update(.40);assert.ok(petal.rotation.x>1.7,'retained rind folds down around the hand');
      }
      const bounds=new Box3().setFromObject(body,true);
      const original=body.geometry;
      food.onBite(1,3);
      const first=food.node.children[0].geometry;
      assert.notEqual(first,original);
      food.onBite(2,3);assert.notEqual(food.node.children[0].geometry,first);
      const after=new Box3().setFromObject(body,true);
      assert.ok(after.getSize(new Vector3()).length()<bounds.getSize(new Vector3()).length(),id+' loses visible volume');
      food.onBite(3,3);assert.equal(food.node.visible,false);
    }
    for(let i=1;i<=4;i++) {apt.root.updateMatrixWorld(true);finish('orange-'+i,1);}
    assert.equal(apt.objects.use('fruit-bowl'),null);
    press(apt,role,actor,rig,'fridge-door',-1);
    for(let i=0;i<45;i++) apt.kitchenFood.update(1/60);
    assert.ok(door.position.x>closed.x+.57);
    // The panel stays out of the aisle and the magnetic gasket remains within the body.
    const bb=new Box3().setFromObject(door,true);
    assert.ok(bb.min.z>=collider.z-collider.d/2 && bb.max.x<=collider.x+collider.w/2);
    assert.ok(apt.dryStorage.some(b=>b.containsPoint(new Vector3(fridge.position.x,1,fridge.position.z))));
    for(const id of shelfFoods) {
      const at=apt.objects.contact(id)(new Vector3());
      assert.ok(!apt.objects.nearby(new Vector3(fridge.position.x-.91,0,fridge.position.z),apt.obstacles).some(o=>o.id===id),'cannot reach through side wall');
      assert.ok(apt.objects.nearby(new Vector3(at.x,0,at.z-.67),apt.obstacles).some(o=>o.id===id));
      apt.root.updateMatrixWorld(true);finish(id,-1);
    }
    press(apt,role,actor,rig,'fridge-door',-1);
    for(let i=0;i<45;i++) apt.kitchenFood.update(1/60);
    assert.deepEqual(door.position.toArray(),closed.toArray());
    assert.equal(apt.objects.use('fridge-door').sound,'door-open');
    assert.equal(apt.objects.use('fridge-door'),null,'a moving door cannot be double-triggered');
  });
});
