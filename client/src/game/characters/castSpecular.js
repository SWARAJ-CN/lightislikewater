import { pbrHelperFunctions } from '@babylonjs/core/Shaders/ShadersInclude/pbrHelperFunctions.js';
import { pbrHelperFunctionsWGSL } from '@babylonjs/core/ShadersWGSL/ShadersInclude/pbrHelperFunctions.js';
import { tslExports } from 'vgpu/three';
import { Fn, glslFn, materialClearcoatRoughness, materialRoughness, normalView } from 'three/tsl';

// Babylon distributes PBR helpers together with shader-preprocessor switches.
// Pass its enabled SPECULARAA kernel to each backend in its native language.
function enabledKernel(include) {
  const match = include.shader.match(/((?:fn|vec2) getAARoughnessFactors\([^{}]*\)\s*(?:->\s*vec2f\s*)?\{)\s*#ifdef SPECULARAA\s*([\s\S]*?)\s*#else/);
  if (!match) throw new Error('Babylon PBR specular AA shader could not be loaded.');
  const [, signature, body] = match;
  // saturate is supplied by Babylon’s surrounding shader program.
  return [signature, body.replace('saturate(slopeSquare)', 'clamp(slopeSquare,0.0,1.0)'), '}'].join('\n');
}

const wgsl = tslExports(enabledKernel(pbrHelperFunctionsWGSL))('getAARoughnessFactors');
const glsl = glslFn(enabledKernel(pbrHelperFunctions));
const surfaceVariance = Fn(([normal], {renderer}) => renderer.backend.isWebGPUBackend
  ? wgsl.getAARoughnessFactors({normalVector: normal})
  : glsl(normal));

export function filterCastHighlights(material) {
  const factors = surfaceVariance(normalView).toVar();
  material.roughnessNode = materialRoughness.max(factors.x);
  if (material.clearcoat > 0) {
    // The second component is GGX alpha (roughness squared).
    material.clearcoatRoughnessNode = materialClearcoatRoughness.max(factors.y.sqrt());
  }
}
