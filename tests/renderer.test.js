import test from 'node:test';
import assert from 'node:assert/strict';
import { WebGPURenderer, Scene, PerspectiveCamera } from 'three/webgpu';
import { chooseRenderer } from '../client/src/game/renderer/device.js';
import { makeTide } from '../client/src/game/effects/tide.js';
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
test('Three generates distinct WGSL and GLSL tide shaders for all three rooms', () => {
  const water = makeTide();
  for (const gl of [false, true]) {
    const renderer = new WebGPURenderer({
      canvas: {
        width: 64,
        height: 64,
        style: {}
      },
      forceWebGL: gl
    });
    for (const mesh of water.surface.children) {
      const builder = renderer.backend.createNodeBuilder(mesh, renderer);
      builder.camera = new PerspectiveCamera();
      builder.scene = new Scene();
      builder.build();
      assert.match(builder.vertexShader, gl ? /#version 300 es/ : /@vertex/);
      assert.match(builder.fragmentShader, gl ? /#version 300 es/ : /@fragment/);
      assert.match(builder.fragmentShader, /smoothstep/);
      assert.ok(!builder.fragmentShader.includes('NaN'));
    }
  }
  water.dispose();
});
