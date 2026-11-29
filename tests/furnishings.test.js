import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3, Matrix4, Raycaster, Vector3, Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {responses} from '../client/src/game/environments/furnishings.js';
import {blocked} from '../client/src/game/mechanics/collision.js';
import {furnishingIds,householdActivityIds} from '../shared/game-data/furnishings.js';
import {translate} from '../client/src/i18n/text.js';

test('apartment furnishings have reachable, occlusion-tested controls in both asset variants',async t=>{
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  t.after(()=>{if(original) globalThis.document=original; else delete globalThis.document;});
  const models={};
  const loader=new GLTFLoader().register(()=>({name:'geometry-only',loadTexture:async()=>new Texture()}));
  for(const name of ['vintage_wooden_drawer_01','vintage_oil_lamp','potted_plant_01','mantel_clock_01','dining_table']) {
    const bytes=await readFile(new URL('../client/public/models/'+name+'.glb',import.meta.url));
    models[name]=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  }
  for(const [variant,scans] of [['scans',models],['fallback',undefined]]) await t.test(variant,t=>{
    const apt=buildApartment(undefined,scans);
    t.after(()=>apt.dispose());
    apt.root.updateMatrixWorld(true);
    const at=new Vector3(), reached=new Map();
    apt.panel.position.x=4.7;
    const colliders=[...apt.obstacles,{...apt.panelCollider,x:apt.panel.position.x,z:apt.panel.position.z+.085,d:.36}];
    for(let x=-8.68;x<8.69;x+=.25) for(let z=-4.87;z<4.88;z+=.25) {
      if(blocked(x,z,colliders,.24)) continue;
      at.set(x,0,z);
      for(const item of apt.objects.nearby(at,colliders)) reached.set(item.id,item);
    }
    assert.deepEqual([...reached.keys()].filter(id=>!householdActivityIds.includes(id)).sort(),[...furnishingIds].sort());
    assert.ok(!apt.objects.nearby(at.set(-4.12,0,-3.65),colliders).some(o=>o.id==='bookshelf'),
      'the bedroom partition occludes the sitting-room bookcase');

    function settle(){for(let i=0;i<110;i++) apt.objects.update(1/60);}
    const stream=apt.root.getObjectByName('Tap water');
    assert.equal(stream.visible,false);
    assert.equal(apt.objects.use('kitchen-tap').sound,'tap');settle();
    assert.equal(stream.visible,true);
    assert.equal(apt.objects.use('kitchen-tap').hint,'The last drops fall into the basin.');settle();
    assert.equal(stream.visible,false);
    const daylight=apt.root.getObjectByName('Window daylight'), matrix=new Matrix4();
    apt.objects.use('curtains-2');settle();apt.lighting.update();daylight.getMatrixAt(1,matrix);
    assert.ok(matrix.elements[0]<.01);
    apt.objects.use('curtains-2');settle();apt.lighting.update();daylight.getMatrixAt(1,matrix);
    assert.ok(matrix.elements[0]>1.6);
    // Open all doors and drawers one by one. Verify independent travel in
    // world space for both the scanned mesh axes and the procedural model.
    const shutterIds=['tea-cupboard','cupboard','sink-cupboard','baking-cupboard'];
    const shutterMatrices=shutterIds.map(id=>apt.root.getObjectByName('Shutter '+id));
    const shutterPlace=mesh=>{mesh.getMatrixAt(0,matrix);return new Vector3().setFromMatrixPosition(matrix);};
    const startSlats=shutterMatrices.map(shutterPlace);
    shutterIds.forEach((id,index)=>{
      apt.objects.use(id);settle();
      shutterMatrices.forEach((mesh,j)=>{
        const delta=shutterPlace(mesh).sub(startSlats[j]);
        if(j<=index){
          assert.ok(delta.y>.65,id+' exposes the shelf');
          assert.ok(Math.abs(delta.x)<.01,id+' keeps the bottom rail at the aisle');
          assert.equal(delta.z,0);
          mesh.getMatrixAt(6,matrix);
          assert.ok(matrix.elements[12]>-.12,id+' upper slats roll under the worktop');
        }
        else assert.equal(delta.lengthSq(),0);
        assert.equal(apt.root.getObjectByName('Handle '+shutterIds[j]).visible,true);
      });
    });
    shutterIds.forEach(id=>apt.objects.use(id));settle();
    shutterMatrices.forEach((mesh,i)=>assert.deepEqual(shutterPlace(mesh),startSlats[i]));
    const drawerIds=['cutlery-drawer','dresser-drawer','postcard-drawer','chart-drawer','button-drawer','linen-drawer'];
    const drawers=drawerIds.map((id,i)=>apt.root.getObjectByName(scans?'vintage_wooden_drawer_01_drawer0'+(i+1):'Dresser front '+id));
    const front=drawer=>new Box3().setFromObject(drawer).min.z;
    const startDrawers=drawers.map(front);
    const dryBoxes=drawers.map(mesh=>{
      const center=new Box3().setFromObject(mesh,true).getCenter(new Vector3());
      // The close-fitting tray occupies a single column and row. The
      // dresser's stationary enclosure covers all its drawers.
      const tray=apt.dryStorage.find(box=>box.containsPoint(center) && box.max.x-box.min.x<1);
      assert.ok(tray,mesh.name+' has a water boundary');
      return tray;
    });
    const fronts=dryBoxes.map(box=>box.min.z);
    drawerIds.forEach((id,index)=>{
      apt.objects.use(id);settle();
      drawers.forEach((mesh,j)=>{
        const travel=startDrawers[j]-front(mesh);
        if(j<=index)assert.ok(travel>.12 && travel<.5,id+' has outward travel '+travel);
        else assert.equal(travel,0);
        assert.ok(Math.abs(fronts[j]-dryBoxes[j].min.z-travel)<.00001,
          mesh.name+' water follows its actual stroke');
      });
    });
    drawerIds.forEach((id,i)=>{
      const contents=apt.root.getObjectByName('Contents '+id);
      const floor=new Box3().setFromObject(contents).min.y;
      const probe=contents.getWorldPosition(new Vector3());probe.y+=.55;
      const tray=new Raycaster(probe,new Vector3(0,-1,0)).intersectObject(drawers[i],true)[0];
      assert.ok(tray && floor>=tray.point.y-.002 && floor<tray.point.y+.003,id+' items rest on the moving tray');
      const inside=contents.getWorldPosition(new Vector3());inside.y+=.05;
      assert.ok(dryBoxes[i].containsPoint(inside),id+' contents are inside the moving dry volume');
      inside.z=dryBoxes[i].min.z-.025;
      assert.ok(!apt.dryStorage.some(box=>box.containsPoint(inside)),id+' water remains in front of the tray');
    });
    drawerIds.forEach(id=>apt.objects.use(id));settle();
    drawers.forEach((mesh,i)=>assert.equal(front(mesh),startDrawers[i]));

    function withinReach(x,z,id) {
      assert.ok(!blocked(x,z,colliders,.24),id+' approach is walkable');
      assert.ok(apt.objects.nearby(at.set(x,0,z),colliders).some(o=>o.id===id),id+' is available here');
    }
    withinReach(-7.79,4.28,'desk-sketch');
    withinReach(7.42,-2.18,'table-napkin');
    withinReach(4.42,-3.22,'recipe-books');
    apt.panel.position.x=7.48;colliders.at(-1).x=7.48;
    withinReach(7.90,-2.72,'recipe-books');
    const drawing=apt.root.getObjectByName('Boat pencil sketch').geometry;
    const fold=apt.root.getObjectByName('Napkin fold'), recipe=apt.root.getObjectByName('Pantry recipe book');
    const table=apt.root.getObjectByName('Glazed orange bowl').parent;
    const surface=scans ? [table.getObjectByName('dining_table')] : table.children.filter(n=>n.isMesh);
    const probe=new Raycaster(new Vector3(),new Vector3(0,-1,0));
    function checkClothContact() {
      const sheet=fold.children[0], pos=sheet.geometry.attributes.position, point=new Vector3();
      for(let i=0;i<pos.count;i++) {
        sheet.localToWorld(point.fromBufferAttribute(pos,i));
        probe.ray.origin.set(point.x,point.y+.05,point.z);
        const [hit]=probe.intersectObjects(surface,true);
        assert.ok(hit,'the complete cloth lies over the tabletop');
        const gap=point.y-hit.point.y;
        assert.ok(gap>=0 && gap<.006,'the napkin follows the tabletop weave: '+gap);
      }
    }
    checkClothContact();
    const closedRecipe=recipe.position.z;
    assert.equal(drawing.drawRange.count,1);
    for(const id of ['table-napkin','desk-sketch','recipe-books']) apt.objects.use(id);settle();
    assert.equal(drawing.drawRange.count,71);
    assert.equal(fold.rotation.z,Math.PI);
    checkClothContact();
    assert.ok(recipe.position.z>closedRecipe+.10);
    for(const id of ['table-napkin','desk-sketch','recipe-books']) apt.objects.use(id);settle();
    assert.equal(drawing.drawRange.count,1);
    assert.equal(fold.rotation.z,0);
    assert.equal(recipe.position.z,closedRecipe);
    if(scans){
      const desk=apt.root.getObjectByName('Bedroom desk');
      const flame=desk.getObjectByName('vintage_oil_lamp_flame');
      apt.objects.use('desk-lamp');settle();assert.equal(flame.visible,false);
      apt.objects.use('desk-lamp');settle();assert.equal(flame.visible,true);
    }
    for(const id of furnishingIds){
      const result=apt.objects.use(id);
      assert.ok(result.hint && result.sound,id);
    }
    settle();
  });
});
test('every new furnishing prompt and observation has Spanish and Malayalam text',()=>{
  for(const states of Object.values(responses)) for(const [label,hint] of states) {
    for(const message of [label,hint]) for(const language of ['es','ml']) {
      assert.notEqual(translate(language,message),message,language+' '+message);
    }
  }
});
