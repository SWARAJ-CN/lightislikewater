import {stageDeparture,resetDeparture} from '../characters/departureStage.js';
import {departureClock} from './departureClock.js';
import {movementSound,sound} from '../audio/sound.js';

export function beginDepartureView({apt,tide,fish,boat,dusts,actors,camera,marker,sun,bounce,sim}) {
  // The scene borrows the live cast. Retain their gameplay poses and hands so a
  // later replay can also start from a bed, a boat or while holding something.
  const cast=Object.values(actors).filter(Boolean).map(actor=>{
    const original={actor,data:actor.userData,position:actor.position.clone(),rotation:actor.quaternion.clone(),visible:actor.visible};
    actor.userData={};
    return original;
  });
  const hidden=[tide.surface,tide.ripples,boat,fish.root,dusts.root,marker,
    sim.snack?.food.node,apt.physics.carried?.group,...Object.values(apt.collectibles)].filter(Boolean);
  const visibility=hidden.map(node=>node.visible);
  hidden.forEach(node=>{node.visible=false;});
  const eye=camera.position.clone(),aim=camera.quaternion.clone(),fov=camera.fov;
  const fill=bounce.position.clone(),fillLevel=bounce.intensity,keyLevel=sun.intensity;
  apt.tv.update(0,sim.p,null,true);
  function cue(kind,role,actor) {
    if(kind==='left' || kind==='right'){
      movementSound(kind,{role,pace:actor.userData.pace || 1,run:0,force:0,strength:.75,
        floor:actor.position.z>5 ? 'tile' : 'wood',depth:0,
        dx:actor.position.x-camera.position.x,dz:actor.position.z-camera.position.z,yaw:camera.rotation.y},'departure');
    } else sound(kind);
  }
  return {
    render(dt) {
      stageDeparture(actors,camera,apt,departureClock,dt,cue);
      bounce.position.copy(camera.position);
      bounce.position.y+=.55;
      bounce.intensity=1.5;
      sun.intensity=2;
    },
    restore() {
      resetDeparture(apt,actors);
      for(const entry of cast) {
        const {actor}=entry;
        actor.userData=entry.data;
        actor.position.copy(entry.position);actor.quaternion.copy(entry.rotation);
        actor.visible=entry.visible;
      }
      hidden.forEach((node,i)=>{node.visible=visibility[i];});
      camera.position.copy(eye);camera.quaternion.copy(aim);
      camera.fov=fov;camera.updateProjectionMatrix();
      sun.intensity=keyLevel;bounce.position.copy(fill);bounce.intensity=fillLevel;
    }
  };
}
