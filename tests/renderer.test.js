import test from 'node:test';
import assert from 'node:assert/strict';
import { WebGPURenderer, Scene, PerspectiveCamera, DirectionalLight, Mesh, MeshPhysicalMaterial, SphereGeometry, Box3, Vector3 } from 'three/webgpu';
import { chooseRenderer } from '../client/src/game/renderer/device.js';
import { makeTide } from '../client/src/game/effects/tide.js';
import { enrich } from '../client/src/game/characters/materials.js';
test('renderer selection handles secure contexts, missing adapters and failed device initialization', async () => {
  for (const [secure, gpu, forceWebGL, fail, expected] of [[true, true, false, false, [false]], [true, true, false, true, [false, true]], [false, true, false, false, [true]], [true, false, false, false, [true]], [true, true, true, false, [true]]]) {
    const calls = [];
    class MockRenderer {
      constructor(o) {
        this.gl = o.forceWebGL;
        calls.push(this.gl);
      }
      async init() {
        if (!this.gl && fail) throw Error('Device unavailable');
      }
    }
    const r = await chooseRenderer({}, {
      secure,
      forceWebGL,
      gpu: gpu ? {
        requestAdapter: async () => ({})
      } : null
    }, MockRenderer);
    assert.deepEqual(calls, expected);
    assert.equal(r.gl, expected.at(-1));
  }
  class MissingAdapterRenderer {
    constructor(o) {
      this.gl = o.forceWebGL;
    }
    async init() {}
  }
  assert.equal((await chooseRenderer({}, {
    secure: true,
    gpu: {
      requestAdapter: async () => null
    }
  }, MissingAdapterRenderer)).gl, true);
});
test('Three generates WGSL and GLSL for each room, clipping kitchen water and oar ripples to the storage boundaries', () => {
  const water = makeTide([new Box3(new Vector3(7,.15,3),new Vector3(8,1.2,3.9))]);
  for (const gl of [false, true]) {
    const renderer = new WebGPURenderer({
      canvas: {
        width: 64,
        height: 64,
        style: {}
      },
      forceWebGL: gl
    });
    for (const mesh of [...water.surface.children,water.ripples.children[0]]) {
      const builder = renderer.backend.createNodeBuilder(mesh, renderer);
      builder.camera = new PerspectiveCamera();
      builder.scene = new Scene();
      builder.build();
      assert.match(builder.vertexShader, gl ? /#version 300 es/ : /@vertex/);
      assert.match(builder.fragmentShader, gl ? /#version 300 es/ : /@fragment/);
      if(mesh.parent===water.surface) assert.match(builder.fragmentShader, /smoothstep/);
      const clipped=mesh===water.surface.children[2] || mesh.parent===water.ripples;
      assert.equal(builder.fragmentShader.includes('outsideStorage'),clipped);
      assert.ok(!builder.fragmentShader.includes('NaN'));
    }
  }
  water.dispose();
});

test('the lit character shader compiles Babylon specular filtering for WebGPU and WebGL', () => {
  const source=new MeshPhysicalMaterial({name:'Corneal film'});
  const cast=enrich(source,[]), mesh=new Mesh(new SphereGeometry(.02,12,12),cast);
  const scene=new Scene(), key=new DirectionalLight();
  scene.add(mesh,key);
  for (const forceWebGL of [false,true]) {
    const renderer=new WebGPURenderer({forceWebGL,canvas:{width:64,height:64,style:{}}});
    renderer.hasFeature=()=>false; // Build for baseline hardware without allocating a device.
    const builder=renderer.backend.createNodeBuilder(mesh,renderer);
    builder.camera=new PerspectiveCamera();
    builder.scene=scene;
    builder.lightsNode=renderer.lighting.createNode([key]);
    builder.build();
    assert.ok(builder.fragmentShader.includes('getAARoughnessFactors'));
    assert.match(builder.fragmentShader,forceWebGL ? /dFdx\(normalVector/ : /dpdx\(normalVector/);
    assert.ok(!builder.fragmentShader.includes('#ifdef SPECULARAA'));
    assert.ok(!builder.fragmentShader.includes('NaN'));
  }
  mesh.geometry.dispose();cast.dispose();source.dispose();
});
