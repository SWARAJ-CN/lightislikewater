import React,{useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {MathUtils,Vector3} from 'three';
import {Atmosphere} from './Atmosphere.jsx';
import {poseOar,seatHeight,passengerSeat,rowerSeat} from '../mechanics/rowing.js';
import {height} from '../mechanics/locomotion.js';
import {useGame} from '../../store/game.js';
import story from './story.json';
const smooth=MathUtils.smoothstep;
export function OpeningStage({clock,world}) {
  const toy=useRef(), view=useMemo(()=>({eye:new Vector3(),look:new Vector3(),aim:new Vector3(),seat:new Vector3(),last:-2,ripple:-1}),[]);
  const {apt,tide,dusts,boat,fish,toto,joel,mother,father,marker,sun,bounce}=world;
  const daylight=useMemo(()=>apt.root.getObjectByName('Window daylight'),[apt]);
  const book=useMemo(()=>apt.physics.items.find(p=>p.name==='sketchbook').group,[apt]);
  const chair=useMemo(()=>apt.obstacles.find(o=>o.x>2 && o.x<3 && o.support?.userData.pushable).support,[apt]);
  useFrame(({camera},delta)=>{
    if(!toto.current || !joel.current || !toy.current) return;
    const {beat:b,elapsed:t,sceneTime:st,time}=clock,scene=story[b]?.[0] ?? (b<0?0:5);
    const dt=useGame.getState().openingPaused || document.hidden ? 0 : Math.min(.12,delta);
    mother.current.visible=father.current.visible=marker.current.visible=false;
    if(daylight)daylight.visible=false;
    const water=scene<2?0:scene===2?(b===10?.14:0):scene===3?.18+.43*smooth(st,0,6):1.04;
    tide.update(t,water,1.1,-3.8,dt,true,true);
    dusts.update(t,scene>=3);
    const surface=tide.heightAt(.55,-1);
    fish.update(t,scene>=4?4:0,tide.heightAt);
    fish.root.children[0].material.emissiveIntensity=.77;
    sun.current.position.set(-1,4.2,-3.7);sun.current.color.set('#adc9f7');sun.current.intensity=1.33;
    bounce.current.position.set(.75,1.9,-1.96);bounce.current.color.set(scene>=2?'#ffd083':'#ffcc9c');
    bounce.current.intensity=scene>=2?6.8:4.3;
    const lift=scene>=4?1:scene===3?smooth(st,0,2):0;
    chair.position.set(2.28,.77*lift+lift*.095*Math.sin(t),-1.74);chair.rotation.z=lift*.103*Math.sin(t*.75);
    book.position.set(1.67,.055+lift*(1.06+.095*Math.sin(t*1.14)), -1.28);
    book.rotation.set(lift*.27,t*.11*lift,lift*.14);
    toy.current.position.set(.96,.17+lift*(.71+.11*Math.sin(t*1.2)),-1.02);
    toy.current.rotation.y=t*(lift?.51:.05);
    for(const obj of apt.buoyant){obj.position.y=surface*.77;obj.rotation.z=.023*surface*Math.cos(t*.8+obj.position.x);}
    apt.lighting.update();
    boat.visible=b>=14;boat.position.set(.07+.09*Math.sin(t*.45),Math.max(0,surface-.083),-.64+Math.max(0,scene===4?Math.min(st,16):0)*.074);
    boat.rotation.set(.012*Math.sin(t),-.38,.015*Math.sin(t*.81));boat.updateMatrixWorld();
    tide.setBoat(boat);
    const aboard=scene>=4, row={phase:(t*.51)%1,port:.80,starboard:.80};
    for(const lock of boat.userData.locks)poseOar(lock.oar,lock,row,aboard);
    if(clock.burst!==view.ripple && clock.burst>0){tide.bladeEntry(1.1+clock.pulseX,-2.1+clock.pulseY);view.ripple=clock.burst;}
    for(const [i,actor] of [toto.current,joel.current].entries()){
      const direction=i?-1:1,x=i?1.45:.43,z=i?-3.77:-3.74;
      actor.visible=true;
      const nearBoat=b>=14;
      actor.position.set(nearBoat?(i?.85:-.78):x,0,nearBoat?(i?-1.07:-.59):z);
      actor.rotation.set(0,(b<4?Math.PI-.20*direction:direction*.64),0);
      actor.userData.tideHeight=surface;
      actor.userData.lookYaw=direction*(b>=8?.27:.16);
      actor.userData.lookPitch=b>=8 && b<=10 ? .15 : 0;
      actor.userData.clip=!i && b>=9 && b<=10?'Interact':(b===11 && i?'Interact':'Idle');
      if(aboard){
        const f=scene===5?1:smooth(st,i*.45,2.05+i*.45);
        boat.localToWorld(view.seat.set(0,seatHeight,i?passengerSeat:rowerSeat));
        actor.position.lerp(view.seat,f);actor.position.y+=Math.sin(Math.PI*f)*.46;
        actor.userData.phase=(st*.97)%1;actor.userData.clip=f>.65?'Boat':'Walk';
        if(f>.65){actor.quaternion.copy(boat.quaternion);if(!i)actor.rotateY(Math.PI);}
        actor.userData.rowPhase=row.phase;actor.userData.rowLocks=!i && f>.65?boat.userData.locks:null;
      }
    }
    const {eye,look,aim}=view;let lens=46;
    if(b<4) {
      eye.set(-1.11+Math.min(t*.055,.94),1.75+Math.sin(t*.20)*.08,.44-Math.min(t*.072,.93));
      look.set(.48,1.49,-4);lens=53;
    } else if(b<8 || b===12 || b===13) {
      const role=story[b][1],actor=role==='Toto'?toto.current:joel.current,k=role==='Toto'?1:-1;
      eye.copy(actor.position).add(aim.set(k*.37,height[role]*.90+.043,1.13));
      look.copy(actor.position).add(aim.set(k*.057,height[role]*.86,0));lens=38;
    } else if(b<11){
      eye.set(b===8?-1.12:.11,1.38+Math.sin(t*.37)*.052,b===8?-.83:-2.06);
      look.set(b===8?1.12:.93,1.40,-3.70);lens=b===8?49:41;
    } else if(b===11){
      eye.set(-.48+Math.min(time,.9)*.11,.80,.93);look.set(1.75,.69,-1.49);
    } else if(b<16){
      eye.set(-1.62,1.64,1.80);look.set(.27,.49,-.94);lens=51;
    } else {
      const u=scene===5?1:smooth(st,0,13);
      eye.set(-1.37-1.43*u,1.76+1.63*u,1.43+2.70*u);
      look.set(.21,.99+.19*u,-.70+.25*u);lens=49+10*u;
    }
    if(camera.aspect<1) lens+=Math.min(24,(1/camera.aspect-1)*22);
    const snap=view.last!==b && (view.last<0 || [4,5,6,7,8,9,11,12,13,14,16].includes(b));
    const blend=snap?1:1-Math.exp(-dt*4);
    camera.position.lerp(eye,blend);
    camera.lookAt(look);camera.fov=MathUtils.lerp(camera.fov,lens,blend);camera.updateProjectionMatrix();
    view.last=b;
  },-1);
  return <><Atmosphere clock={clock}/><group ref={toy}>
    <mesh><sphereGeometry args={[.12,24,14]}/><meshStandardMaterial color="#b84e34" roughness={.39}/></mesh>
    <mesh rotation={[Math.PI/2,0,0]}><torusGeometry args={[.113,.012,8,28]}/><meshStandardMaterial color="#efc477" metalness={.34}/></mesh>
    <mesh position={[0,.121,0]}><cylinderGeometry args={[.024,.03,.113,12]}/><meshStandardMaterial color="#b79662"/></mesh>
    <mesh position={[0,-.104,0]} rotation={[Math.PI,0,0]}><coneGeometry args={[.06,.11,16]}/><meshStandardMaterial color="#584031"/></mesh>
  </group></>;
}
