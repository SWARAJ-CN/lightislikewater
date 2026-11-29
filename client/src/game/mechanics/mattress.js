import {MathUtils, Raycaster, Vector3} from 'three';

const width=7, step=.04, half=(width-1)/2;

// A small patch captures folds beneath the palm and fingertips. Coordinates
// stay relative to the furniture when the bed rises or rocks on the tide.
export function samplePalmSurface(mark,support) {
  const data=new Float32Array(width*width), p=new Vector3();
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  mark.updateWorldMatrix(true,false);
  for(let j=0;j<width;j++) for(let i=0;i<width;i++) {
    mark.localToWorld(p.set((i-half)*step,1,(j-half)*step));
    ray.ray.origin.copy(p);
    const hit=ray.intersectObject(support,true)[0];
    data[j*width+i]=hit ? mark.worldToLocal(p.copy(hit.point)).y : 0;
  }
  mark.userData.surface=data;
}

export function palmSurfaceY(mark,x,z) {
  const data=mark.userData.surface;
  if(!data)return 0;
  const px=MathUtils.clamp(x/step+half,0,width-1), pz=MathUtils.clamp(z/step+half,0,width-1);
  const i=Math.min(Math.floor(px),width-2), j=Math.min(Math.floor(pz),width-2);
  const a=j*width+i, b=a+width;
  return MathUtils.lerp(MathUtils.lerp(data[a],data[a+1],px-i),
    MathUtils.lerp(data[b],data[b+1],px-i),pz-j);
}
