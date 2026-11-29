import {MeshPhysicalMaterial, MeshStandardMaterial} from 'three';
import {MeshPhysicalNodeMaterial} from 'three/webgpu';
import {filterCastHighlights} from './castSpecular.js';

// The cast shares one baked atlas per slot (skin+cloth, cornea, hair…). Each
// slot gets the physical response its tissue would have in a AAA render:
// peach-fuzz sheen on skin, a wet clearcoat film on the eyes, an oily coat
// on hair. Maps stay shared with the source GLB; only cloned materials are
// returned so the rig owns their disposal.
const slots = [
  [name => name.startsWith('Skin'), {
    // A gentle fuzz, not a glow: the atlas also holds cloth, so aggressive
    // sheen or low roughness reads as wax on the face.
    roughness: .98, sheen: .065, sheenRoughness: .92, sheenColor: '#a8695a',
    specularIntensity: .43, envMapIntensity: 1.02, normalScale: .69
  }],
  [name => name.startsWith('Eyelid') || name === 'Finger skin', {
    roughness: .88, specularIntensity: .32, sheen: .055, sheenRoughness: .9,
    sheenColor: '#a06552', envMapIntensity: 1
  }],
  [name => name.startsWith('Inner lips'), {
    clearcoat: .3, clearcoatRoughness: .3, envMapIntensity: 1.22
  }],
  [name => name.startsWith('Corneal'), {
    roughness: .43, clearcoat: .9, clearcoatRoughness: .16, specularIntensity: .45,
    envMapIntensity: .94, ior: 1.376
  }],
  [name => name === 'Combed hair', {
    // Both charts run from root to tip along V. Let the highlight track the
    // shaft as a head turns under the apartment lights.
    alphaToCoverage: true, anisotropy: .33, anisotropyRotation: Math.PI / 2,
    roughness: .70, sheen: .085, sheenRoughness: .70, sheenColor: '#785c50',
    specularIntensity: .34, envMapIntensity: .84, normalScale: .55
  }],
  [name => name === 'Layered locks', {
    alphaToCoverage: true, anisotropy: .24, anisotropyRotation: Math.PI / 2, roughness: .72,
    sheen: .06, sheenRoughness: .78, sheenColor: '#785c50',
    specularIntensity: .32, envMapIntensity: .83
  }],
  [name => name.startsWith('Ear cartilage'), {
    sheen: .15, sheenRoughness: .85, sheenColor: '#9c5747', envMapIntensity: 1.05
  }]
];

export function enrich(source, registry) {
  if (Array.isArray(source)) return source.map(part => enrich(part, registry));
  const filterHighlights=/^(Skin,|Eyelid|Ear cartilage|Corneal|Combed hair|Layered locks)/.test(source.name);
  const material = filterHighlights ? new MeshPhysicalNodeMaterial() : new MeshPhysicalMaterial();
  material.name = source.name;
  // MeshPhysicalMaterial.copy assumes a physical source and reads extension
  // slots a GLTF standard material does not carry, so run the standard pass
  // directly unless the source really is physical (clearcoated eyes).
  if (source.isMeshPhysicalMaterial) MeshPhysicalMaterial.prototype.copy.call(material,source);
  else {
    MeshStandardMaterial.prototype.copy.call(material, source);
    material.defines = {STANDARD: '', PHYSICAL: ''};
  }
  material.dithering = true;
  // Keep hairline and cheek pigment legible on the receding side of the head.
  if (material.map) material.map.anisotropy = 4;
  if (material.normalMap) material.normalMap.anisotropy = 4;
  if (material.roughnessMap) material.roughnessMap.anisotropy = 4;
  for (const [match, tune] of slots) {
    if (!match(source.name || '')) continue;
    for (const [key, value] of Object.entries(tune)) {
      if (key === 'sheenColor') material[key].set(value);
      else if (key === 'normalScale') {
        if (material.normalMap) material.normalScale.setScalar(value);
      } else material[key] = value;
    }
    break;
  }
  if (filterHighlights) filterCastHighlights(material);
  registry.push(material);
  return material;
}
