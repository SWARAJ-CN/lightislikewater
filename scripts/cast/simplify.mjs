// Offline simplification keeps UV seams, shading and deformation transitions.
import {readFileSync,writeFileSync} from 'node:fs';
import {MeshoptSimplifier} from 'meshoptimizer';
await MeshoptSimplifier.ready;
const input=readFileSync(0);
const vertices=input.readUInt32LE(0), indices=input.readUInt32LE(4);
const floats=(offset,length)=>new Float32Array(input.buffer,input.byteOffset+offset,length);
const position=floats(8,vertices*3);
const attributes=floats(8+vertices*12,vertices*7);
const index=new Uint32Array(input.buffer,input.byteOffset+8+vertices*40,indices);
const target=Math.floor(indices*.39/3)*3;
const [reduced]=MeshoptSimplifier.simplifyWithAttributes(index,position,3,attributes,7,
  [.3,.3,.3,1.2,1.2,.45,.45],null,target,.004,['Regularize']);
writeFileSync(1,Buffer.from(reduced.buffer,reduced.byteOffset,reduced.byteLength));
