import * as T from 'three';

function mask(size, opacity) {
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const p=(y*size+x)*4;
    data[p]=data[p+1]=data[p+2]=255;
    data[p+3]=Math.round(255*opacity((x+.5)/size,(y+.5)/size));
  }
  const texture=new T.DataTexture(data,size,size);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function dressLight(root, obstacles, windows, daylight = windows.map(()=>1)) {
  const contact=mask(64,(u,v)=>Math.exp(-2.7*((u-.5)**4+(v-.5)**4)*32)*(1-Math.max(Math.abs(2*u-1),Math.abs(2*v-1))**2));
  const sunlight=mask(128,(u,v)=>{
    const edge=T.MathUtils.smoothstep(Math.min(u,1-u,v,1-v),0,.065);
    const frame=T.MathUtils.smoothstep(Math.abs(u-.5),.012,.055)*
      T.MathUtils.smoothstep(Math.min(Math.abs(v-.34),Math.abs(v-.67)),.012,.041);
    return edge*(.18+.82*frame);
  });
  const material=(map,color,opacity)=>new T.MeshBasicMaterial({map,color,opacity,transparent:true,depthWrite:false});
  const shade=material(contact,'#1e1a19',.44), light=material(sunlight,'#ffe8bb',.19);
  light.blending=T.AdditiveBlending;
  function patches(entries,mat,shear) {
    const geometry=new T.PlaneGeometry(1,1);
    if(shear) {
      const p=geometry.attributes.position;
      for(let i=0;i<p.count;i++) p.setX(i,p.getX(i)+p.getY(i)*shear);
    }
    const mesh=new T.InstancedMesh(geometry,mat,entries.length);
    mesh.name=shear ? 'Window daylight' : 'Furniture contact shadows';
    const stamp=new T.Object3D();
    entries.forEach(([x,z,w,d],i)=>{
      stamp.position.set(x,shear ? .034 : .037,z);stamp.scale.set(w,d,1);
      stamp.rotation.x=-Math.PI/2;stamp.updateMatrix();mesh.setMatrixAt(i,stamp.matrix);
    });
    mesh.renderOrder=shear ? -2 : -1;
    root.add(mesh);
    return mesh;
  }
  const furniture=obstacles.filter(o=>o.support);
  const shadows=patches(furniture.map(o=>[o.x,o.z,o.w+.65,o.d+.55]),shade,0);
  shadows.frustumCulled=false;
  const stamp=new T.Object3D();
  stamp.rotation.x=-Math.PI/2;
  const pools=patches(windows.map(x=>[x+.61,-2.3,1.67,3.68]),light,-.68);
  const lastDaylight=daylight.slice();
  function update() {
    daylight.forEach((amount,i)=>{
      if(amount===lastDaylight[i]) return;
      stamp.position.set(windows[i]+.61,.034,-2.3);
      stamp.scale.set(1.67*Math.max(.001,amount),3.68,1);
      stamp.updateMatrix();pools.setMatrixAt(i,stamp.matrix);
      pools.instanceMatrix.needsUpdate=true;
      lastDaylight[i]=amount;
    });
    furniture.forEach((o,i)=>{
      const fade=Math.max(0,1-o.support.position.y*1.5);
      stamp.position.set(o.x,.037,o.z);stamp.scale.set((o.w+.65)*fade,(o.d+.55)*fade,1);
      stamp.updateMatrix();shadows.setMatrixAt(i,stamp.matrix);
    });
    shadows.instanceMatrix.needsUpdate=true;
  }
  return {update,dispose(){contact.dispose();sunlight.dispose();shadows.dispose();pools.dispose();}};
}
