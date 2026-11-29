import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector2 } from 'three';
import { enrich } from '../client/src/game/characters/materials.js';
import { lookAtFamily } from '../client/src/game/characters/gaze.js';

test('family members look at each other at eye level, including when seated', () => {
  const person = (z, yaw) => ({position:{x:0,y:0,z}, rotation:{y:yaw}, userData:{clip:'Idle'}, visible:true});
  const boy=person(0,0), mother=person(.92,Math.PI);
  lookAtFamily(boy,'Joel',mother,'Mother');
  lookAtFamily(mother,'Mother',boy,'Joel');
  assert.ok(boy.userData.lookPitch > .20 && mother.userData.lookPitch < -.20);
  mother.userData.clip='Sit';
  lookAtFamily(boy,'Joel',mother,'Mother');
  assert.ok(boy.userData.lookPitch < 0);
  boy.rotation.y = Math.PI;
  lookAtFamily(boy,'Joel',mother,'Mother');
  assert.equal(Math.abs(boy.userData.lookPitch)+Math.abs(boy.userData.lookYaw),0);
});

// The baked Surface normal atlases were re-relieved by scripts/cast/polish_normals.py.
// Flat maps are what made faces read as clay, so guard the patched assets structurally:
// every cast GLB must keep a parseable chunk layout and a normal image inside its buffer.
test('cast normal maps carry relief and the patched GLBs stay intact', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'public', 'models');
  for (const cast of ['joel', 'toto', 'mother', 'father']) {
    const buf = readFileSync(join(root, cast + '.glb'));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, cast + ' magic');
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.slice(20, 20 + jsonLen));
    const binStart = 20 + jsonLen + 8;
    assert.equal(buf.readUInt32LE(binStart - 4), 0x004e4942, cast + ' BIN chunk follows JSON');
    assert.equal(buf.length, binStart + buf.readUInt32LE(binStart - 8), cast + ' no chunk drift');
    const normal = json.images.find(i => i.name === 'Surface normal');
    const view = json.bufferViews[normal.bufferView];
    assert.ok(view.byteOffset >= 0 && view.byteOffset + view.byteLength <= buf.length - binStart, cast + ' normal in range');
    assert.equal(buf[binStart + view.byteOffset], 0xff, cast + ' normal starts with JPEG SOI marker');
    assert.equal(buf[binStart + view.byteOffset + 1], 0xd8, cast + ' normal starts with JPEG SOI marker');
    assert.equal(json.buffers[0].byteLength, buf.readUInt32LE(binStart - 8), cast + ' buffer length matches bin chunk');
    assert.ok(view.byteLength > 100_000, cast + ' relief survived the old 13 KB blur');
    const hair = json.materials.find(m => m.name === 'Combed hair');
    assert.ok(hair.normalTexture, cast + ' hair cards carry strand relief');
    const hairTex = json.textures[hair.normalTexture.index];
    const hairView = json.bufferViews[json.images[hairTex.source].bufferView];
    assert.equal(buf.readUInt16BE(binStart + hairView.byteOffset), 0xffd8, cast + ' hair normal is a JPEG');
    const cardTex = json.textures[hair.pbrMetallicRoughness.baseColorTexture.index];
    const cardView = json.bufferViews[json.images[cardTex.source].bufferView];
    const ihdr = binStart + cardView.byteOffset;
    assert.equal(buf.toString('ascii', ihdr + 12, ihdr + 16), 'IHDR');
    assert.equal(buf[ihdr + 25], 6, cast + ' fibre image has RGBA channels');
    assert.equal(json.images.find(i => i.name === 'Hair fibres').mimeType, 'image/png', cast + ' hair keeps alpha');
  }
});

// GLTFLoader hands the cast plain standard materials except the clearcoated
// corneas. r186 MeshPhysicalMaterial.copy assumes a physical source, so an
// unguarded upgrade threw at rig creation and killed the canvas for every
// quality path. The enrichment must survive both input classes intact.
const atlas = () => Object.assign(new Texture(), { name: 'Base color' });
function source(name, physical = false) {
  const material = physical ? new MeshPhysicalMaterial() : new MeshStandardMaterial();
  material.name = name;
  material.map = atlas();
  material.normalMap = physical ? null : atlas();
  material.normalScale = new Vector2(.6, .6);
  material.roughness = 1;
  return material;
}
test('cast materials upgrade to physical clones without crashing the renderer', () => {
  const registry = [];
  const slots = [
    ['Skin, hair, woven cloth and leather', m => m.sheen > 0 && m.envMapIntensity > 1 && m.normalScale.x > .6],
    ['Eyelid skin', m => m.sheen > 0],
    ['Inner lips, enamel and tongue', m => m.clearcoat > 0],
    ['Combed hair', m => m.sheen > 0 && m.anisotropy > 0],
    ['Layered locks', m => m.sheen > 0 && m.anisotropy > 0],
    ['Ear cartilage', m => m.sheen > 0]
  ];
  for (const [name, tuned] of slots) {
    const base = source(name);
    const rich = enrich(base, registry);
    assert.notEqual(rich, base);
    assert.equal(rich.isMeshPhysicalMaterial, true);
    assert.equal(rich.name, name);
    assert.equal(rich.map, base.map, 'textures stay owned by the source asset');
    assert.equal(rich.roughness <= 1 && rich.metalness === base.metalness, true);
    assert.equal(tuned(rich), true, name + ' keeps its tissue response');
    assert.equal(rich.dithering, true);
  }
  const cornea = source('Corneal film', true);
  cornea.clearcoat = .65;
  cornea.clearcoatRoughness = .16;
  const wet = enrich(cornea, registry);
  assert.equal(wet.clearcoat, .9, 'the tear film replaces the baked clearcoat');
  registry.forEach(material => material.dispose());
});
test('array materials and unmapped names pass through safely', () => {
  const registry = [];
  const parts = enrich([source('Skin, hair, woven cloth and leather'), source('Combed hair')], registry);
  assert.equal(parts.length, 2);
  const unknown = enrich(source('mystery sheet'), registry);
  assert.equal(unknown.isMeshPhysicalMaterial, true);
  assert.equal(unknown.sheen, 0);
  registry.forEach(material => material.dispose());
});

// Reference-sheet pixel rows for nose tip, lip seam and anterior chin, in the
// calibrated front view. Sample the rendered silhouette between triangle edges.
test('the four fitted meshes keep their reference nose and chin in profile', () => {
  const fits = {
    toto:   { height: 1.38, top: 17, pixels: 971, rows: [117, 135, 155] },
    joel:   { height: 1.22, top: 11, pixels: 984, rows: [132, 151, 179] },
    mother: { height: 1.65, top: 19, pixels: 981, rows: [107, 124, 145] },
    father: { height: 1.79, top: 13, pixels: 995, rows: [101, 118, 140] }
  };
  for (const [name, fit] of Object.entries(fits)) {
    const bytes = readFileSync(new URL('../client/public/models/' + name + '.glb', import.meta.url));
    const jsonLength = bytes.readUInt32LE(12);
    const model = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
    const primitive = model.meshes.find(mesh => mesh.name.toLowerCase() === name).primitives[0];
    function values(index, components, ArrayType) {
      const accessor = model.accessors[index];
      const view = model.bufferViews[accessor.bufferView];
      const offset = bytes.byteOffset + 28 + jsonLength + (view.byteOffset || 0) + (accessor.byteOffset || 0);
      return new ArrayType(bytes.buffer, offset, accessor.count * components);
    }
    const points = values(primitive.attributes.POSITION, 3, Float32Array);
    const indices = values(primitive.indices, 1, model.accessors[primitive.indices].componentType === 5123 ? Uint16Array : Uint32Array);
    const [nose, mouth, chin] = fit.rows.map(row => {
      const y = fit.height * (1 - (row - fit.top) / fit.pixels);
      let depth = -Infinity;
      for (let i = 0; i < indices.length; i += 3) {
        for (let edge = 0; edge < 3; edge++) {
          const a = 3 * indices[i + edge], b = 3 * indices[i + (edge + 1) % 3];
          if ((points[a + 1] <= y) === (points[b + 1] <= y)) continue;
          const t = (y - points[a + 1]) / (points[b + 1] - points[a + 1]);
          depth = Math.max(depth, points[a + 2] + t * (points[b + 2] - points[a + 2]));
        }
      }
      assert.ok(Number.isFinite(depth), name + ' profile intersects the reference row');
      return depth;
    });
    assert.ok(nose - mouth > .006, name + ' nose clears lips');
    assert.ok(Math.abs(mouth - chin) < .019, name + ' chin follows the fitted jawline');
  }
});
