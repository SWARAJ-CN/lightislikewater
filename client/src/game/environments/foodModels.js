import * as T from 'three';

const tau = Math.PI * 2;
const fruit = {
  orange: {radius:.044, height:.039, skin:['#d86b13','#ffad2b'], flesh:['#ffa126','#ffe09a']},
  apple:  {radius:.043, height:.043, skin:['#952e29','#ed8860'], flesh:['#e8d28c','#fff3bf']},
  pear:   {radius:.040, height:.058, skin:['#939537','#e3bd60'], flesh:['#e5d090','#faf0c6']}
};

function peelTexture() {
  const n=128, pixels=new Uint8Array(n*n*4);
  let seed=1231;
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  const height=new Uint8Array(n*n).fill(184);
  for (let i=0;i<2300;i++) {
    const x=Math.floor(random()*n), y=Math.floor(random()*n);
    height[x+y*n]=36+80*random();
    height[(x+1)%n+y*n]=157;
  }
  for(let i=0;i<height.length;i++) {
    const v=height[i]+Math.floor(random()*18);
    pixels.set([v,v,v,255],i*4);
  }
  const map=new T.DataTexture(pixels,n,n,T.RGBAFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// Keep the curved rind below the bite. The cut has a scalloped edge and a
// separate, concave flesh surface, so the silhouette changes from every angle.
function fruitGeometry(name,stage,peeled=false) {
  const {radius,height,skin,flesh}=fruit[name];
  const peel=skin.map(c=>new T.Color(c)), pulp=flesh.map(c=>new T.Color(c));
  const color=new T.Color(), pos=[],rgb=[],uv=[],index=[];
  const slices=72, stacks=30;
  function profile(t,a) {
    const c=Math.cos(t), s=Math.sin(t), pear=name==='pear';
    const lobe=(name==='apple' ? .053 : .018)*Math.cos(a*5)*c*c;
    const seam=Math.abs(Math.sin(5*a+.3));
    const segments=peeled ? .942-.047*Math.exp(-50*seam*seam) : 1;
    const ring=radius*s*(1+lobe)*segments*(pear ? .91-.37*c-.21*Math.exp(-18*(c-.5)**2) : 1);
    const dip=name==='apple' ? .0055 : .0013;
    return [ring*Math.cos(a),height*c*(peeled ? .952 : 1)-dip*Math.sign(c)*Math.exp(-16*s*s),ring*Math.sin(a)];
  }
  const cut=a=>stage===0 ? 0 : [0,1.03,1.73][stage]+.21*Math.sin(a+.55)+.045*Math.sin(5*a);
  function grid(rows,write) {
    const offset=pos.length/3;
    for(let j=0;j<=rows;j++) for(let i=0;i<=slices;i++) {
      write(j/rows,i*tau/slices,i/slices);
      if(i<slices && j<rows) {
        const n=offset+j*(slices+1)+i, m=n+slices+1;
        index.push(n,n+1,m,n+1,m+1,m);
      }
    }
  }
  function vertex(xyz,u,v) {pos.push(...xyz);rgb.push(color.r,color.g,color.b);uv.push(u,v);}
  grid(stacks,(v,a,u)=>{
    const t=T.MathUtils.lerp(cut(a),Math.PI,v);
    const mottling=.5+.23*Math.sin(a*4.0+t*1.4)+.13*Math.cos(a*13-t*6)+.06*Math.sin(a*29+t*13);
    if(peeled) {
      const membrane=Math.exp(-32*Math.abs(Math.sin(5*a+.3))**2);
      color.copy(pulp[0]).lerp(pulp[1],.15+.57*membrane+.16*mottling);
    } else color.copy(peel[0]).lerp(peel[1],mottling).multiplyScalar(.95+.05*Math.cos(t));
    vertex(profile(t,a),u,1-t/Math.PI);
  });
  if(stage>0) grid(16,(r,a)=>{
    const [x,y,z]=profile(cut(a),a);
    const yCenter=profile([0,1.03,1.73][stage],0)[1]-.008;
    const membrane=Math.abs(Math.sin(5*a+.3));
    const vein=name==='orange' ? .22+.64*Math.exp(-40*membrane*membrane) : .30+.28*Math.cos(4*a)*r;
    color.copy(pulp[0]).lerp(pulp[1],r>.933 || (name==='orange' && r<.12) ? 1 : vein);
    vertex([x*r,T.MathUtils.lerp(yCenter,y,r*r),z*r],.5+.5*r*Math.cos(a),.5+.5*r*Math.sin(a));
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(index);geo.computeVertexNormals();
  const normals=geo.getAttribute('normal'),a=new T.Vector3(),b=new T.Vector3();
  for(let j=0;j<pos.length/(3*(slices+1));j++) {
    const first=j*(slices+1),last=first+slices;
    a.fromBufferAttribute(normals,first).add(b.fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(first,a.x,a.y,a.z);normals.setXYZ(last,a.x,a.y,a.z);
  }
  for(let i=0;i<=slices;i++) {
    if(stage===0) normals.setXYZ(i,0,1,0);
    normals.setXYZ(stacks*(slices+1)+i,0,-1,0);
    if(stage>0) normals.setXYZ((stacks+1)*(slices+1)+i,0,1,0);
  }
  return geo;
}

// Five thin, two-sided strips hinge out from the base of the mandarin. The
// outer zest and pale pith stay visible as the peel folds around the fingers.
const hingeAngle=2.30, hingeY=fruit.orange.height*Math.cos(hingeAngle), hingeZ=fruit.orange.radius*Math.sin(hingeAngle);
function peelStripGeometry() {
  const positions=[], colors=[], uv=[],index=[];
  const cols=12,rows=15, orange=new T.Color('#e48a29'),ivory=new T.Color('#eee0b8');
  for(let side=0;side<2;side++) for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
    const a=(i/cols-.5)*tau/5*.986;
    const t=T.MathUtils.lerp(.13+.09*(a/.63)**2,hingeAngle,j/rows);
    const radius=fruit.orange.radius*(side ? .947 : 1);
    positions.push(radius*Math.sin(t)*Math.sin(a),fruit.orange.height*(side ? .95 : 1)*Math.cos(t)-hingeY,radius*Math.sin(t)*Math.cos(a)-hingeZ);
    const c=side ? ivory : orange;colors.push(c.r,c.g,c.b);uv.push(i/cols,j/rows);
    if(i<cols && j<rows) {
      const n=side*(cols+1)*(rows+1)+j*(cols+1)+i,b=n+cols+1;
      index.push(...(side ? [n,n+1,b,n+1,b+1,b] : [n,b,n+1,n+1,b,b+1]));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);geo.computeVertexNormals();return geo;
}

function cheeseGeometry(stage) {
  const s=new T.Shape();
  s.moveTo(-.063,-.046);s.lineTo(.066,-.034);s.lineTo(.033,.044);
  if(stage===0) s.lineTo(-.059,.047);
  if(stage===1) {
    s.lineTo(-.002,.046);s.quadraticCurveTo(.003,.009,-.024,.012);
    s.quadraticCurveTo(-.035,-.009,-.061,.007);
  }
  if(stage===2) {
    s.quadraticCurveTo(.040,.011,.015,.004);s.quadraticCurveTo(.020,-.019,-.01,-.022);
    s.quadraticCurveTo(-.023,-.026,-.021,-.042);
  }
  s.closePath();
  // Pores go through the small wedge and catch light at the beveled rims.
  const holes=stage===2 ? [[.037,-.014,.009]] : [[.037,-.014,.009],[-.026,-.029,.005]];
  for(const [x,y,r] of holes) {
    const hole=new T.Path();hole.absellipse(x,y,r,r*.82,0,tau,true);s.holes.push(hole);
  }
  const geo=new T.ExtrudeGeometry(s,{depth:.046,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.002,bevelThickness:.002,curveSegments:12});
  geo.translate(0,0,-.023);geo.rotateX(-Math.PI/2);geo.scale(.56,.56,.56);
  return geo;
}

// Reuse the same rind mesh and bite geometry across all servings in a room.
export function createFoodModels({groupAt,shape,round,ball,merge}) {
  const texture=peelTexture(), geometries=new Map(), materials=new Map(), opening=new Set();
  function bodyGeometry(name,stage,peeled=false) {
    const key=name+stage+(peeled?' pulp':'');
    if(!geometries.has(key)) geometries.set(key,name==='cheese' ? cheeseGeometry(stage) : fruitGeometry(name,stage,peeled));
    return geometries.get(key);
  }
  function create(name,parent,x,y,z) {
    const node=groupAt(parent,x,y,z);
    node.name='Food · '+name;
    if(!materials.has(name)) materials.set(name,new T.MeshStandardMaterial(name==='cheese'
      ? {color:'#edb75c',roughness:.66}
      : {vertexColors:true,roughness:name==='apple' ? .42 : .66,bumpMap:texture,bumpScale:name==='orange' ? .00065 : .00022}));
    const body=shape(bodyGeometry(name,0),0,0,0,1,1,1,materials.get(name),node);
    const garnish=groupAt(node);
    if(name!=='cheese') {
      const top=fruit[name].height-(name==='apple' ? .0055 : .0013);
      ball(0,top,0,.007,.002,.007,'#716032',garnish);
      const short=name==='orange';
      const stem=round(0,top+(short ? .002 : .007),0,.0017,short ? .004 : .017,.0017,'#5c452e',garnish);
      stem.rotation.z=-.28;
      if(name==='orange') {
        const leaf=ball(.005,top+.001,-.001,.009,.0012,.004,'#638044',garnish);
        leaf.rotation.y=.45;
      }
      merge(garnish);
    }
    let peel=null;
    const food={node,name,radius:fruit[name]?.radius || .037,bites:3,
      onBite(bite,total) {
        if(bite>=total) {body.visible=false;node.visible=false;return peel ? 'rind' : undefined;}
        garnish.visible=false;
        body.geometry=bodyGeometry(name,Math.min(2,Math.max(1,bite)),Boolean(peel));
      }};
    if(name==='orange') food.onPrepare=()=>{
      if(peel) return;
      peel={time:0,leaves:[]};opening.add(peel);
      body.geometry=bodyGeometry(name,0,true);
      garnish.visible=false;
      if(!geometries.has('peel strip')) geometries.set('peel strip',peelStripGeometry());
      for(let i=0;i<5;i++) {
        const a=i*tau/5, pivot=groupAt(node,hingeZ*Math.sin(a),hingeY,hingeZ*Math.cos(a));
        pivot.rotation.y=a;
        const strip=shape(geometries.get('peel strip'),0,0,0,1,1,1,materials.get('orange'),pivot);
        peel.leaves.push(strip);
      }
    };
    return food;
  }
  return {create,update(dt) {
    for(const peel of opening) {
      peel.time=Math.min(1,peel.time+dt/.39);
      for(const [i,leaf] of peel.leaves.entries()) leaf.rotation.x=(3.43-.20*Math.cos(i*2.4))*T.MathUtils.smoothstep(peel.time,0,1);
      if(peel.time===1) opening.delete(peel);
    }
  },dispose(){opening.clear();texture.dispose();for(const g of geometries.values()) g.dispose();for(const m of materials.values()) m.dispose();}};
}
