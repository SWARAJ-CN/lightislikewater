import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {Raycaster, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Left and right preauricular landmarks from the original portraits, in
// millimetres of bind space. A sagittal nose/chin check alone will not catch
// an oversized temple or an ear that disappears at a three-quarter angle.
const cheeks = {
  Toto:   [[-54,1250,37], [64,1252,33]],
  Joel:   [[-51,1081,32], [69,1085,30]],
  Mother: [[-58,1517,35], [73,1518,35]],
  Father: [[-65,1649,53], [70,1649,53]]
};

test('the skinned cheeks follow the cast portraits and both ears keep their rim and attachment during a head turn', async () => {
  const loader = new GLTFLoader().register(() => ({name:'geometry-only', loadTexture:async () => new Texture()}));
  const ray = new Raycaster(), point = new Vector3(), outward = new Vector3();
  for (const [name, marks] of Object.entries(cheeks)) {
    const url = new URL('../client/public/models/'+name.toLowerCase()+'.glb',import.meta.url);
    const bytes = await readFile(url);
    const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    scene.updateMatrixWorld(true);
    const skin = scene.getObjectByName(name), ear = scene.getObjectByName('Ear_cartilage');
    const skinWidth = marks.map(([x,y,z]) => {
      const side = Math.sign(x);
      ray.set(new Vector3(.35*side,y/1000,z/1000),new Vector3(-side,0,0));
      return Math.abs(ray.intersectObject(skin,false)[0].point.x*1000-x);
    });
    assert.ok(Math.max(...skinWidth) < 10, name+' cheek width at measured depth');
    for (const yaw of [0,.33,-.33]) {
      scene.getObjectByName('Head').rotation.set(-.08,yaw,0);
      scene.updateMatrixWorld(true);
      for (const [side,sign] of [[0,-1],[1,1]]) {
        function clearance(ring, arc) {
          const vertex = (side*22+ring)*65+arc;
          point.fromBufferAttribute(ear.geometry.attributes.position,vertex);
          ear.localToWorld(point);
          outward.set(sign,0,0).transformDirection(ear.matrixWorld);
          ray.ray.origin.copy(point).addScaledVector(outward,.060);
          ray.ray.direction.copy(outward).negate();
          return ray.intersectObject(skin,false)[0].distance-.060;
        }
        const helix = clearance(16,29);
        assert.ok(helix>.005 && helix<.014,name+' posterior rim over the skin');
        for (const arc of [3,29,50]) {
          assert.ok(Math.abs(clearance(21,arc))<.0015,name+' outer edge attached to the temple');
        }
      }
    }
  }
});

test('the mouth opens between attached lip edges and the inner surface stays recessed during speech', async () => {
  const loader = new GLTFLoader().register(() => ({name:'geometry-only', loadTexture:async () => new Texture()}));
  const at = new Vector3(), open = new Vector3();
  for (const name of Object.keys(cheeks)) {
    const file = new URL('../client/public/models/'+name.toLowerCase()+'.glb',import.meta.url);
    const bytes = await readFile(file);
    const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    scene.updateMatrixWorld(true);
    const skin = scene.getObjectByName(name), mouth = scene.getObjectByName('OralAperture');
    const uv = mouth.geometry.attributes.uv;
    const sections = new Map();
    for (let i=0;i<uv.count;i++) {
      if (uv.getX(i)<.25 || uv.getX(i)>.75) continue;
      const u = uv.getX(i), v = uv.getY(i);
      const section = sections.get(u) ?? {top:i,bottom:i,lining:i};
      if (v<uv.getY(section.top)) section.top=i;
      if (v>uv.getY(section.bottom)) section.bottom=i;
      if (Math.abs(v-.5)<Math.abs(uv.getY(section.lining)-.5)) section.lining=i;
      sections.set(u,section);
    }
    assert.ok(sections.size>=4);
    const cuts = [...sections.values()];
    const top = cuts.map(column=>column.top), bottom = cuts.map(column=>column.bottom);
    const lining = cuts.map(column=>column.lining);
    const lipSites = [...top,...bottom].map(index => {
      mouth.getVertexPosition(index,at);
      const coincident = [];
      for (let j=0;j<skin.geometry.attributes.position.count;j++) {
        open.fromBufferAttribute(skin.geometry.attributes.position,j);
        if (open.distanceToSquared(at)<1e-12) coincident.push(j);
      }
      assert.ok(coincident.length>=2,name+' upper and lower lips seal at rest');
      return coincident;
    });
    for (const mesh of [mouth,skin]) {
      mesh.morphTargetInfluences[mesh.morphTargetDictionary.JawOpen]=.96;
      mesh.morphTargetInfluences[mesh.morphTargetDictionary.LipRound]=.48;
    }
    for (const [i,index] of [...top,...bottom].entries()) {
      mouth.getVertexPosition(index,at);
      assert.ok(lipSites[i].some(j=>skin.getVertexPosition(j,open).distanceToSquared(at)<1e-12),
        name+' lining stays attached to its moving lip');
    }
    for (let i=0;i<top.length;i++) {
      const upper = mouth.getVertexPosition(top[i],new Vector3());
      const lower = mouth.getVertexPosition(bottom[i],new Vector3());
      mouth.getVertexPosition(lining[i],at);
      assert.ok(upper.y-lower.y>.004,name+' lips separate during speech');
      assert.ok((upper.z+lower.z)*.5-at.z>.006,name+' inner mouth is behind both lips');
    }
  }
});
