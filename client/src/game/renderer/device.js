import { WebGPURenderer } from 'three/webgpu';
import { useGame } from '../../store/game.js';
export async function chooseRenderer(options, capabilities, Renderer = WebGPURenderer) {
  async function initialize(forceWebGL) {
    const renderer = new Renderer({
      ...options,
      antialias: true,
      forceWebGL
    });
    await renderer.init();
    return renderer;
  }
  if (capabilities.secure && !capabilities.forceWebGL && capabilities.gpu) {
    try {
      if (await capabilities.gpu.requestAdapter()) return await initialize(false);
    } catch {/* Device creation can fail even after obtaining an adapter. */}
  }
  return initialize(true);
}
export async function rendererFactory(options, forceWebGL = false) {
  const renderer = await chooseRenderer(options, {
    secure: window.isSecureContext,
    gpu: navigator.gpu,
    forceWebGL: forceWebGL || new URLSearchParams(location.search).get('renderer') === 'webgl'
  });
  useGame.setState({
    renderer: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
  });
  return renderer;
}

export const webglFactory = options => rendererFactory(options, true);
