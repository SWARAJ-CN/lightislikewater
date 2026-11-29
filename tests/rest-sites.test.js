import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3, Raycaster, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {householdChoices} from '../client/src/game/mechanics/householdActions.js';
import {restExit} from '../client/src/game/mechanics/restAccess.js';
import {blocked, clearPath} from '../client/src/game/mechanics/collision.js';

test('furniture interactions follow reachable seats and a clear sleeping area', async t => {
  const originalDocument = globalThis.document;
  globalThis.document = {createElement: () => ({getContext: () => ({fillRect() {}})})};
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  const loader = new GLTFLoader().register(() => ({name: 'geometry-only', loadTexture: async () => new Texture()}));
  const models = {};
  for (const name of ['sofa_02', 'dining_chair_02', 'vintage_day_bed', 'throw_pillows_01']) {
    const file = await readFile(new URL('../client/public/models/' + name + '.glb', import.meta.url));
    models[name] = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
  }

  for (const [variant, scans] of [['scanned', models], ['fallback', undefined]]) {
    await t.test(variant, t => {
      const apartment = buildApartment(undefined, scans);
      t.after(() => apartment.dispose());
      apartment.root.updateMatrixWorld(true);
      const chairs = apartment.obstacles.filter(o => o.support?.userData.pushable);
      assert.deepEqual(new Set(apartment.restSites.filter(site => site.label === 'Sit on the chair').map(site => site.support)),
        new Set(chairs.map(o => o.support)));
      assert.equal(apartment.restSites.filter(site => site.key === 'sofa').length, 3);
      assert.equal(apartment.restSites.filter(site => site.kind === 'sleep').length, 1);
      for (const site of apartment.restSites) {
        const point = site.anchor.getWorldPosition(new Vector3());
        const approach = site.approach.getWorldPosition(new Vector3());
        assert.equal(blocked(approach.x, approach.z, apartment.obstacles), false, site.id + ' approach blocked');
        const otherFurniture = apartment.obstacles.filter(o => o.support !== site.support);
        assert.ok(clearPath(approach, point, otherFurniture, .24), site.id + ' crosses furniture');
        const forward = new Vector3(Math.sin(site.yaw), 0, Math.cos(site.yaw));
        const surfaceY = distance => {
          const origin = point.clone().addScaledVector(forward, distance);
          origin.y += 2;
          return new Raycaster(origin, new Vector3(0, -1, 0)).intersectObject(site.support, true)[0]?.point.y;
        };
        assert.ok(Math.abs(surfaceY(0) - point.y) < .001, site.id + ' misses the seating surface');
        if (site.kind === 'sleep') {
          assert.ok(surfaceY(-.58) - point.y > .05 && surfaceY(-.58) - point.y < .16, 'head must be on pillow');
          assert.ok(Number.isFinite(surfaceY(.68)), 'feet hang off bed');
          const body = new Box3().setFromPoints([point.clone().addScaledVector(forward, -.69),
            point.clone().addScaledVector(forward, .7)]).expandByScalar(.18);
          assert.ok(!body.intersectsBox(new Box3().setFromObject(apartment.collectibles.bed)), 'body overlaps box');
        } else {
          const behind = site.key === 'sofa' ? -.55 : -.38;
          assert.ok(surfaceY(behind) > point.y + .24, site.id + ' faces the backrest');
          // The simulation may push chairs or raise them with the tide.
          const delta = new Vector3(.35, .25, -.10);
          site.support.position.add(delta);
          assert.ok(site.anchor.getWorldPosition(new Vector3()).distanceTo(point.add(delta)) < .001);
          assert.ok(site.approach.getWorldPosition(new Vector3()).distanceTo(approach.add(delta)) < .001);
          site.support.position.sub(delta);
        }
      }
      const obstacles=[...apartment.obstacles,apartment.collectibles.bed.userData.collider];
      const sim={p:new Vector3(), jumpState:'grounded', familyTalk:{}};
      const save={level:1};
      function checkRoute(key, x, z) {
        sim.p.set(x,0,z);
        const options=householdChoices(sim,apartment,save,obstacles).filter(o=>o.key===key);
        assert.equal(options.length,1,'one choice for '+key+' near '+x+','+z);
        const option=options[0];
        for(let i=0;i<option.route.length;i++) {
          assert.ok(clearPath(option.route[i-1] || sim.p,option.route[i],obstacles,.235),
            option.site.id+' crosses its armrest or a wall');
        }
        sim.rest={site:option.site};
        const exit=restExit(sim,obstacles,[]);
        assert.ok(exit.point.distanceTo(sim.p)<.001,'exit leads back to same side');
        const standMark=option.site.approach.getWorldPosition(new Vector3());
        const detour=restExit(sim,obstacles,[standMark]);
        assert.ok(detour && detour.route[0].distanceTo(standMark)>.39,'can leave when usual exit is occupied');
        delete sim.rest;
        return option;
      }
      function unavailable(key,x,z,extra=[]) {
        sim.p.set(x,0,z);
        assert.ok(!householdChoices(sim,apartment,save,[...obstacles,...extra]).some(o=>o.key===key),
          key+' offered from '+x+','+z);
      }
      const seen=new Set([-.72,0,.72].map(x=>checkRoute('sofa',-1.25+x,-1.97).site.id));
      assert.equal(seen.size,3,'each cushion can be chosen from the front');
      // A single small alignment step is permissible. Players must walk
      // around the back and the arms themselves before the action appears.
      unavailable('sofa',.45,-2.87);
      unavailable('sofa',-1.25,-3.72);
      unavailable('sofa',-1.25,-1.32);
      unavailable('living-room-chair',2.01,-1.21);
      unavailable('bed',-6.20,-2.40);
      const sleep=checkRoute('bed',-5.18,-3.85);
      assert.equal(sleep.route.length,1);
      const lip=sleep.site.edge.getWorldPosition(new Vector3());
      assert.ok(clearPath(lip,sleep.site.anchor.getWorldPosition(new Vector3()),
        [apartment.collectibles.bed.userData.collider],.20),'entry keeps the memory box clear');

      const barrier={x:-1.25,z:-2.30,w:1.4,d:.045};
      unavailable('sofa',-1.25,-1.97,[barrier]);
      // A reachable patch between two cushions chooses the nearer one.
      assert.equal(checkRoute('sofa',-1.25+.35,-2.02).site.id,'sofa-2');
      assert.equal(checkRoute('sofa',-1.25+.37,-2.02).site.id,'sofa-3');
      const chair=apartment.restSites.find(s=>s.id==='bedroom-chair');
      const beside=chair.approach.getWorldPosition(new Vector3());
      const nearChair=checkRoute(chair.key,beside.x,beside.z);
      assert.equal(nearChair.length,0);
      chair.support.position.y+=.65;
      unavailable(chair.key,beside.x,beside.z);
      chair.support.position.y-=.65;

      // Two chairs can be pushed to opposite sides of the same narrow aisle.
      // Both are within reach, so only the one beside the player is offered.
      const pair=apartment.restSites.filter(s=>['living-room-chair','bedroom-chair'].includes(s.id));
      const old=pair.map(s=>[s.support.position.clone(),s.support.rotation.y,s.collider.x,s.collider.z]);
      pair.forEach((s,i)=>{
        s.collider.x=2;
        s.collider.z=1+i*1.52;
        s.support.position.set(s.collider.x,0,s.collider.z);
        s.support.rotation.y=i*Math.PI;
      });
      const paired={...apartment,restSites:pair};
      for (const [z,id] of [[1.72,pair[0].id],[1.80,pair[1].id]]) {
        sim.p.set(2,0,z);
        const choices=householdChoices(sim,paired,save,pair.map(s=>s.collider));
        assert.deepEqual(choices.map(choice=>choice.site.id),[id]);
      }
      pair.forEach((s,i)=>{
        const [position,yaw,x,z]=old[i];
        s.support.position.copy(position);
        s.support.rotation.y=yaw;
        Object.assign(s.collider,{x,z});
      });

      const bed=sleep.site, pos=bed.anchor.getWorldPosition(new Vector3());
      const restPose={position:pos,stage:'transfer',site:bed,yaw:bed.yaw,role:'Joel',time:1};
      const actor={pos,people:[pos],facing:bed.yaw,handHeight:.8};
      apartment.physics.step(1/60,{...actor,restSupport:bed.support,restPose});
      const capsule=apartment.physics.items[0].body.world.bodies.find(b=>b.shapes.length===3 &&
        Math.abs(b.position.x-pos.x)<.001);
      assert.ok(capsule);
      const nodes=capsule.shapeOffsets.map(offset=>capsule.pointToWorldFrame(offset));
      assert.ok(nodes.every(n=>n.y-pos.y<.20),'collider reclines onto mattress');
      assert.ok(nodes[0].x-nodes[2].x>.75,'legs and head align with mattress');
      apartment.physics.step(1/60,actor);
      assert.ok(capsule.shapeOffsets[2].y>.90 && capsule.shapeOffsets[2].z===0,'walker stands upright again');
    });
  }
});
