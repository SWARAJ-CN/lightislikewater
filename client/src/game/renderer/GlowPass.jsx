import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RenderPipeline } from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
export function GlowPass() {
  const {
    gl,
    scene,
    camera
  } = useThree();
  const fx = useMemo(() => {
    if (!gl.backend.isWebGPUBackend && !gl.hasFeature('EXT_color_buffer_float')) return null;
    const base = pass(scene, camera),
      color = base.getTextureNode('output'),
      glow = bloom(color, .24, .35, .92),
      pipe = new RenderPipeline(gl);
    pipe.outputNode = color.add(glow);
    return {
      base,
      glow,
      pipe
    };
  }, [gl, scene, camera]);
  useFrame(() => fx ? fx.pipe.render() : gl.render(scene,camera), 1);
  useEffect(() => () => {
    if (!fx) return;
    fx.pipe.dispose();
    fx.glow.dispose();
    fx.base.dispose();
  }, [fx]);
  return null;
}
