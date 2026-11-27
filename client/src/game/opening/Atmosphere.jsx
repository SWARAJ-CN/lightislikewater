import React,{useMemo,useEffect} from 'react';
import * as T from 'three';
import {useFrame} from '@react-three/fiber';

const windows=[-6.25,-1.4,1.94,6.22];
const glow=()=> {
  const c=document.createElement('canvas');c.width=c.height=64;
  const g=c.getContext('2d'),gradient=g.createRadialGradient(32,32,0,32,32,32);
  for(const [p,a] of [[0,1],[.12,.9],[.32,.28],[.67,.055],[1,0]]) gradient.addColorStop(p,'rgba(255,255,255,'+a+')');
  g.fillStyle=gradient;g.fillRect(0,0,64,64);
  return new T.CanvasTexture(c);
};
function skyline() {
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
  const g=canvas.getContext('2d'), sky=g.createLinearGradient(0,0,0,512);
  let seed=912;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  sky.addColorStop(0,'#071528');sky.addColorStop(.58,'#34516b');sky.addColorStop(.82,'#877b79');sky.addColorStop(1,'#293746');
  g.fillStyle=sky;g.fillRect(0,0,1024,512);
  for(let i=0;i<100;i++) {g.fillStyle='rgba(226,231,241,'+rand()*.58+')';g.fillRect(rand()*1024,rand()*233,1.5,1.5);}
  const moon=g.createRadialGradient(388,108,0,388,108,48);
  moon.addColorStop(0,'#f5f1df');moon.addColorStop(.13,'#dddcca');moon.addColorStop(.17,'rgba(194,216,224,.35)');moon.addColorStop(1,'rgba(192,208,221,0)');
  g.fillStyle=moon;g.fillRect(335,55,105,105);
  for(let row=0;row<3;row++){
    let x=-8;
    while(x<1024){
      const w=12+rand()*41,h=265+row*57-rand()*43;
      g.fillStyle=['#35495d','#273a4b','#172837'][row];
      g.fillRect(x,h,w,512-h);
      g.beginPath();g.moveTo(x-2,h+1);g.lineTo(x+w*.23,h-5-rand()*12);g.lineTo(x+w*.68,h-7);g.lineTo(x+w+2,h+1);g.fill();
      g.fillRect(x+.74*w,h-13,3,13);
      for(let y=h+6;y<512;y+=11) for(let j=3;j<w-3;j+=7) if(rand()>.62){
        g.fillStyle=rand()>.5?'#d6b887':'#918c79';g.fillRect(x+j,y,2,3);
      }
      x+=w+2;
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;
}
export function Atmosphere({clock}) {
  const fx=useMemo(()=>{
    const root=new T.Group(), city=skyline(), soft=glow();
    const rainData=new Float32Array(180*6);
    const rainGeo=new T.BufferGeometry();
    rainGeo.setAttribute('position',new T.BufferAttribute(rainData,3).setUsage(T.DynamicDrawUsage));
    const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:'#b2d8ed',transparent:true,opacity:.50,depthWrite:false}));
    rain.frustumCulled=false;root.add(rain);
    for(const [i,x] of windows.entries()){
      const geom=new T.PlaneGeometry(1.77,3.1),uv=geom.attributes.uv;
      for(let j=0;j<uv.count;j++)uv.setX(j,(i+uv.getX(j))*.25);
      const pane=new T.Mesh(geom,new T.MeshBasicMaterial({map:city}));
      pane.position.set(x,2.75,-5.29);root.add(pane);
    }
    const dot=new T.SpriteMaterial({map:soft,color:'#ffcd70',blending:T.AdditiveBlending,depthWrite:false});
    const source=new T.Sprite(dot);root.add(source);
    const beamMat=new T.MeshBasicMaterial({map:soft,color:'#ffd591',transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide});
    const beams=[];
    for(let i=0;i<5;i++){
      const b=new T.Mesh(new T.PlaneGeometry(.28+i*.10,4.1),beamMat);
      b.position.set(1.57+i*.115,1.98,-3.85+i*.14);b.rotation.set(-.52,-.14,-.34);root.add(b);beams.push(b);
    }
    const beads=new T.InstancedMesh(new T.SphereGeometry(1,6,5),new T.MeshBasicMaterial({color:'#ffda8b'}),75);
    beads.frustumCulled=false;root.add(beads);
    return {root,source,beamMat,beams,beads,rainData,rainGeo,city,soft,stamp:new T.Object3D()};
  },[]);
  useEffect(()=>()=>{fx.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose();});fx.city.dispose();fx.soft.dispose();},[fx]);
  useFrame(()=>{
    const {elapsed:t,beat,pulse,pulseX,pulseY,burst}=clock;
    const magic=beat>=8,stream=beat>=9;
    fx.source.visible=fx.beads.visible=magic;
    fx.beams.forEach(b=>b.visible=magic);
    fx.beamMat.opacity=beat<11?.20:.095;
    for(let i=0;i<180;i++){
      const x=windows[i%4]-.8+((i*.75487)%1)*1.59,y=1.18+3.16*(1-(i*.4177+t*(.72+i%4*.048))%1);
      fx.rainData.set([x,y,-5.14,x-.014,y+.075,-5.14],i*6);
    }
    fx.rainGeo.attributes.position.needsUpdate=true;
    if(!magic)return;
    const amount=Math.exp(-Math.max(0,t-pulse)*2)*Math.min(1,burst);
    fx.source.position.set(.85+.11*Math.sin(t),1.11+.06*Math.sin(t*1.4),-3.43);
    fx.source.scale.setScalar(.19+.11*Math.sin(t*2)**2+amount*.35);
    const stamp=fx.stamp;
    for(let i=0;i<75;i++){
      const f=(i/75+t*.17)%1,w=Math.sin(Math.PI*f),angle=i*.79+t*2.75;
      stamp.position.set(1.95-1.12*f+Math.cos(angle)*(.09+amount*.38)*w,
        2.89-(stream?1.85:1.51)*f+Math.sin(angle)*(.095+amount*.35)*w,
        -4.86+1.47*f+w*.12);
      if(amount && i%2===0) {stamp.position.x+=amount*pulseX*w*.45;stamp.position.y+=amount*pulseY*w*.32;}
      const size=.006+.018*w*(.42+.58*Math.sin(i*7.8+t)**2);stamp.scale.set(size,size*(stream?1.8:1),size);
      stamp.updateMatrix();fx.beads.setMatrixAt(i,stamp.matrix);
    }
    fx.beads.instanceMatrix.needsUpdate=true;
  });
  return <primitive object={fx.root}/>;
}
