import * as T from 'three';

// Stations are registered to the scales and gill cover of the profile texture.
const sections=[[104,184,250,4],[121,184,248,10],[166,182,251,17],[207,174,259,25],
  [265,153,274,34],[323,142,282,41],[397,132,286,46],[466,137,279,43],
  [512,150,274,38],[556,170,269,32],[589,192,261,24],[619,209,252,16],
  [639,218,246,10],[649,226,237,3],[651,230,234,.7]];
const unit=.00091;
function at(x) {
  let i=1;
  while(i<sections.length-1 && sections[i][0]<x) i++;
  const a=sections[i-1],b=sections[i],t=T.MathUtils.clamp((x-a[0])/(b[0]-a[0]),0,1);
  return [1,2,3].map(n=>T.MathUtils.lerp(a[n],b[n],t));
}
function flank(x,y) {
  const [top,bottom,width]=at(x);
  const v=(2*y-top-bottom)/(bottom-top);
  return width*Math.sqrt(Math.max(0,1-v*v));
}

function carpGeometry() {
  const vertices=[],uv=[],faces=[],sine=[],cosine=[];
  function vertex(x,y,z,flex=0) {
    const length=(x-342)*unit,height=(217-y)*unit;
    vertices.push(length,height,z*unit);uv.push(x/660,1-y/440);
    const aft=T.MathUtils.clamp((530-x)/522,0,1);
    const amplitude=.080*aft**2+flex;
    const lag=aft*3.9;
    sine.push(0,0,amplitude*Math.cos(lag));cosine.push(0,0,-amplitude*Math.sin(lag));
    return uv.length/2-1;
  }
  function quad(a,b,c,d){faces.push(a,b,c,a,c,d);}
  const count=40,rings=32;
  for(let i=0;i<=count;i++){
    const x=T.MathUtils.lerp(104,651,i/count),[top,bottom,w]=at(x);
    for(let j=0;j<rings;j++){
      const theta=j*2*Math.PI/rings;
      vertex(x,(top+bottom)/2-Math.sin(theta)*(bottom-top)/2,Math.cos(theta)*w);
      if(i) {
        const a=(i-1)*rings+j,b=(i-1)*rings+(j+1)%rings;
        quad(a,a+rings,b+rings,b);
      }
    }
  }
  for(let j=1;j<rings-1;j++) faces.push(0,j,j+1,count*rings,count*rings+j+1,count*rings+j);
  // Each radial fan is cambered in space, with its own flexible rays.
  function fin(root,rim,side=0) {
    const [rx,ry]=root,rz=side*(flank(rx,ry)+1);
    const hub=vertex(rx,ry,rz);
    const ids=[];
    for(const [x,y] of rim) {
      const ray=[];
      for(let j=1;j<=4;j++){
        const t=j/4,z=rz+side*(21*t+4*Math.sin(Math.PI*t));
        ray.push(vertex(rx+(x-rx)*t,ry+(y-ry)*t,z,.009*t*t));
      }
      ids.push(ray);
    }
    for(let i=1;i<ids.length;i++){
      const a=ids[i-1],b=ids[i];faces.push(hub,a[0],b[0]);
      for(let j=1;j<4;j++) quad(a[j-1],a[j],b[j],b[j-1]);
    }
  }
  fin([124,215],[[115,184],[67,153],[14,124],[7,138],[23,177],[55,217],[39,247],[8,291],[7,307],[29,306],[82,274],[115,246]]);
  fin([320,147],[[174,182],[179,163],[213,146],[299,119],[327,77],[338,76],[357,86],[392,121],[410,136]]);
  fin([219,252],[[157,248],[154,265],[150,308],[155,315],[187,303],[237,270]]);
  for(const side of [-1,1]){
    fin([352,280],[[306,277],[297,299],[292,338],[299,348],[324,333],[370,281]],side);
    fin([490,252],[[425,257],[418,279],[416,302],[425,311],[454,300],[480,277],[503,252]],side);
    const cx=586,cy=211;
    let center=vertex(cx,cy,side*(flank(cx,cy)+3.1));
    const rim=[];
    for(let j=0;j<=24;j++){
      const angle=2*Math.PI*j/24,x=cx+12.6*Math.cos(angle),y=cy+12.6*Math.sin(angle);
      rim.push(vertex(x,y,side*(flank(x,y)+.7)));
      if(j) faces.push(center,rim[j-1],rim[j]);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);geo.computeVertexNormals();
  geo.morphTargetsRelative=true;
  geo.morphAttributes.position=[sine,cosine].map(v=>new T.Float32BufferAttribute(v,3));
  geo.computeBoundingSphere();geo.boundingSphere.radius+=.085;
  return geo;
}

export function school(map=null,normalMap=null) {
  if(map) map.colorSpace=T.SRGBColorSpace;
  const root=new T.Group(),geo=carpGeometry(),mat=new T.MeshStandardMaterial({
    map,normalMap,normalScale:new T.Vector2(.48,.48),color:map?'#fff5da':'#ce9946',roughness:.35,
    metalness:.16,emissive:'#865117',emissiveMap:map,emissiveIntensity:.18,alphaTest:.38,side:T.DoubleSide
  });
  root.name='Golden carp school';
  for(let i=0;i<12;i++){
    const fish=new T.Mesh(geo,mat);fish.name='Golden carp '+(i+1);
    fish.scale.setScalar(.80+(i*7%11)*.042);root.add(fish);
  }
  const centers=[0,-6.25,6.48];
  return {root,update(t,level,heightAt) {
    root.visible=level>=4;
    if(!root.visible)return;
    root.children.forEach((fish,i)=>{
      const room=Math.floor(i/4),a=t*(.36+room*.025)+i%4*.48+room*1.7;
      const rx=room===0?2.05:1.16,rz=.70+i%4*.09;
      const x=centers[room]+rx*Math.cos(a),z=.04+rz*Math.sin(a)+.14*(i%4);
      const water=heightAt?heightAt(x,z):1;
      fish.visible=water>.20;if(!fish.visible)return;
      const y=water*(.53+.13*Math.sin(a*2+i));
      fish.position.set(x,y,z);
      fish.rotation.set(0,Math.atan2(-rz*Math.cos(a),-rx*Math.sin(a)),.065*Math.cos(2*a+i),'YXZ');
      const beat=t*(4.9+i%3*.34)+i;
      fish.morphTargetInfluences[0]=Math.sin(beat);fish.morphTargetInfluences[1]=Math.cos(beat);
    });
  }};
}
