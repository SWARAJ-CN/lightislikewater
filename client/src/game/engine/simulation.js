import * as T from 'three';
import { useGame } from '../../store/game.js';
import { input } from '../controls/input.js';
import {motor,moveCharacter,turn,advanceGait,followTrail,household,updateParent,makeSpace} from '../mechanics/locomotion.js';
import {stageScene} from '../characters/staging.js';
import {incidentalLines} from '../../../../shared/game-data/scenes.js';
import { sound,footfall,impactSound } from '../audio/sound.js';
import { blocked,freeSpot,clearPath } from '../mechanics/collision.js';
import {boatFootprint,doorFootprint,hullBlocked,moveHull,intersectBoxes} from '../mechanics/footprint.js';
import { objective, targetPoint, checkTask } from '../mechanics/interactions.js';
import { chapters, landmarks } from '../../../../shared/game-data/chapters.js';
import {advanceRowing,rowingState,poseOar,rowerSeat,passengerSeat,seatHeight} from '../mechanics/rowing.js';
const get = useGame.getState;
const cmp = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
export function simulation(s) {
  return {
    p: new T.Vector3(s.pos[0], 0, s.pos[1]),
    buddy: new T.Vector3(s.pos[0] + .75, 0, s.pos[1] - .6),
    facing: s.sailing ? Math.PI : .28,
    speed: 0, rowing:rowingState(),
    motor:motor(), followMotor:motor(), trail:[],
    household:{Mother:household('Mother'),Father:household('Father')},
    vy: 0,
    jump: 0, windup:0, launchSpeed:3.4,
    t: 0,
    height: s.light * .28,
    heading: Math.PI,
    interact: 0,
    boatPos: new T.Vector3(s.sailing ? s.pos[0] : 0, 0, s.sailing ? s.pos[1] : 1.75),
    open: s.level > 0 || s.step >= 2,
    clock: 0,
    lastPos: s.pos,
    focus: new T.Vector3(),
    desired: new T.Vector3(),
    look: new T.Vector3(),
    entry: {
      w: 1
    },
    slow: 0,
    auto: 1
  };
}
export function stepWorld({
  sim,
  apt,
  tide,
  dusts,
  boat,
  fish,
  toto,
  joel,
  mother,
  father,
  marker,
  sun,
  bounce,
  camera,
  setDpr,
  level
}, raw) {
  if (!toto.current || !joel.current || !marker.current) return;
  const s = get(),
    save = s.save,
    paused = !!s.modal,
    dt = Math.min(raw, .10),
    active = save.brother === 'Toto' ? toto.current : joel.current,
    buddy = save.brother === 'Joel' ? toto.current : joel.current;
  const pos = sim.p,
    t = sim.t += paused ? dt * .18 : dt,
    keys = s.settings.keys,
    held = k => input.held.has(keys[k]);
  const previousX = pos.x, previousZ = pos.z;
  const companionX = sim.buddy.x, companionZ = sim.buddy.z;
  const passageOpen = level > 4 || level === 4 && save.step >= 2 || save.free;
  const boatPresent=level>=3 || save.free;
  if(!sim.initialized) {
    apt.door.rotation.y=sim.open ? -1.5 : 0;
    apt.panel.position.x=passageOpen ? 4.7 : 7.48;
  }
  const hull=boatPresent ? boatFootprint(sim.boatPos.x,sim.boatPos.z,sim.heading) : [];
  const loose=apt.physics.items.filter(p=>p!==apt.physics.carried).map(p=>{
    p.body.updateAABB();
    const {lowerBound:a,upperBound:b}=p.body.aabb;
    return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,w:b.x-a.x,d:b.z-a.z,bottom:a.y,top:b.y};
  });
  const people=save.sailing ? [] : [pos,sim.buddy];
  if(level===0 || level===7) people.push(sim.household.Mother.point,sim.household.Father.point);
  const occupied=b=>people.some(p=>blocked(p.x,p.z,[b],.245)) || hull.some(part=>intersectBoxes(part,b)) || loose.some(item=>intersectBoxes(item,b));
  // Sweep the leaf and panel in short steps so neither can close through a body.
  const targetAngle=T.MathUtils.damp(apt.door.rotation.y,sim.open ? -1.5 : 0,6,dt);
  const delta=targetAngle-apt.door.rotation.y,steps=Math.max(1,Math.ceil(Math.abs(delta)/.035));
  for(let i=0;i<steps;i++) {
    const next=apt.door.rotation.y+delta/steps;
    if(occupied(doorFootprint(apt.door,next))) break;
    apt.door.rotation.y=next;
  }
  const panelAt=x=>({...apt.panelCollider,x,z:apt.panel.position.z+.085,d:.36});
  const nextPanel=T.MathUtils.damp(apt.panel.position.x,passageOpen ? 4.7 : 7.48,3,dt);
  if(!occupied({...panelAt((apt.panel.position.x+nextPanel)/2),w:2.83+Math.abs(nextPanel-apt.panel.position.x)})) apt.panel.position.x=nextPanel;
  const keepsakes=Object.values(apt.collectibles).filter(g=>g.visible && g.userData.collider).map(g=>g.userData.collider);
  const solids=[...apt.obstacles,...keepsakes,doorFootprint(apt.door),panelAt(apt.panel.position.x)];
  const colliders=[...solids,...(save.sailing ? [] : hull),...loose.filter(b=>b.bottom<Math.max(.15,sim.height)+1.35)];
  if(!sim.initialized) {
    if(save.sailing && hullBlocked(pos.x,pos.z,sim.heading,solids)) {
      const safe={x:0,z:1.75};
      pos.set(safe.x,0,safe.z);sim.boatPos.copy(pos);
    } else if(!save.sailing) for(const p of people) {
      const safe=freeSpot(p,colliders);if(safe) {p.x=safe.x;p.z=safe.z;}
    }
    sim.initialized=true;
  }
  let x = paused ? 0 : Number(held('right')) - Number(held('left')) + input.stick[0],
    z = paused ? 0 : Number(held('back')) - Number(held('forward')) + input.stick[1],
    moving = Math.hypot(x, z) > .08,
    running = held('run') || input.running;
  const say = line => useGame.setState({
    line
  });
  const currentTarget = targetPoint(save, sim.boatPos);
  const atSwitch = cmp(pos, landmarks.switch) < 1.72;
  const familiar = Object.entries(landmarks).filter(([id]) => id !== 'boat').sort((a, b) => cmp(pos, a[1]) - cmp(pos, b[1]))[0];
  for (const a of input.actions.splice(0)) {
    if (paused) break;
    if (a === 'swap') {
      apt.physics.release();
      if (!save.sailing) {
        const bx=sim.buddy.x, bz=sim.buddy.z;
        sim.buddy.copy(pos); pos.set(bx,0,bz);
        sim.trail.length=0;
        sim.motor.velocity.set(0,0);sim.followMotor.velocity.set(0,0);
        sim.facing=buddy.rotation.y;
      }
      s.patchSave({brother: save.brother==='Toto' ? 'Joel' : 'Toto',pos:[pos.x,pos.z]});
      sound('ui');
      return;
    }
    if (a === 'jump' && !save.sailing && sim.jump <= .001 && !sim.windup) {
      sim.windup=.085;
      sim.launchSpeed=save.brother==='Toto' ? 3.45 : 3.22;
      continue;
    }
    if (a === 'more' || a === 'less') {
      if (!atSwitch) {
        say('Move beside the brass light switch to adjust the tide.');
        continue;
      }
      if (!save.free && (level === 0 || level === 1 && save.step === 0)) {
        say('Inspect the switch first.');
        continue;
      }
      s.patchSave({
        light: Math.max(0, Math.min(4, save.light + (a === 'more' ? 1 : -1)))
      });
      sound('switch');
      continue;
    }
    if (a === 'board') {
      if (level < 3 && !save.free) {
        say('Find the little boat in Chapter IV.');
        continue;
      }
      if (save.sailing || cmp(pos, sim.boatPos) < 1.8 && clearPath(pos,sim.boatPos,solids,.15)) {
        apt.physics.release();
        if(save.sailing) {
          const shoreline=[...solids,...hull,...loose],exit=freeSpot(sim.boatPos,shoreline,.27,-sim.heading,solids);
          if(!exit) {say('There is no room to disembark here.');continue;}
          const companion=freeSpot(sim.boatPos,[...shoreline,{...exit,w:.52,d:.52}],.24,Math.PI-sim.heading,solids);
          if(!companion) {say('There is no room to disembark here.');continue;}
          pos.set(exit.x,0,exit.z);sim.buddy.set(companion.x,0,companion.z);
          sim.trail.length=0;
        } else pos.copy(sim.boatPos);
        s.patchSave({
          sailing: !save.sailing,pos:[pos.x,pos.z]
        });
        say(save.sailing ? incidentalLines.disembark : incidentalLines.board);
        sound('board');
        return;
      } else say('Walk up to the boat to board.');
      continue;
    }
    if (a === 'interact') {
      if (apt.physics.carried) {
        apt.physics.release(sim.motor.velocity.x,sim.motor.velocity.y);
        sim.interact=.32;
        useGame.setState({propPrompt:''});
        continue;
      }
      if (currentTarget && cmp(pos, currentTarget) <= 1.72) {
        const check = checkTask(save, pos, currentTarget);
        if (!check.ok) {
          say(check.message);
          continue;
        }
        const task = objective(save);
        if (level === 5 && task.target === 'star') {
          s.open('sextant');
          sound('ui');
          break;
        }
        if (task.target === 'door') sim.open = true;
        if (task.board) {
          if(!clearPath(pos,sim.boatPos,solids,.15)) {say('Walk up to the boat to board.');continue;}
          pos.copy(sim.boatPos);
        }
        sim.interact = .8;
        s.finishStep();
        if (task.target === 'door' || task.target === 'passage') sound('door-open');
        else if (task.board) sound('board');
        else sound(save.step === chapters[level].tasks.length - 1 ? 'complete' : task.target === 'switch' ? 'switch' : 'collect');
        if (get().save.level !== level) return;
        if (task.board) {s.patchSave({pos:[pos.x,pos.z]});return;}
        break;
      } else if (!save.sailing && apt.physics.lift(apt.physics.nearest(active.position))) {
        sim.interact=.35;
        useGame.setState({propPrompt:'Set down '+apt.physics.carried.name});
      } else if (cmp(pos, familiar[1]) < 1.6) {
        if (familiar[0] === 'door') {
          if (sim.open && blocked(pos.x, pos.z, [doorFootprint(apt.door,0)], .3)) {
            say('Step clear of the doorway to close it.');
            continue;
          }
          sim.open = !sim.open;
          say(sim.open ? 'The bedroom door swings open.' : 'The bedroom door clicks shut.');
        } else say(incidentalLines[familiar[0]] || (familiar[0]==='switch' ? 'The brass switch hums softly.' : familiar[1].name));
        sound(familiar[0] === 'door' ? (sim.open ? 'door-open' : 'door-close') : 'collect');
        sim.interact = .7;
      } else say('Follow the floating gold star to your objective.');
    }
  }
  if (!paused) {
    const wasAirborne = sim.jump > 0;
    let airTime=dt;
    if (sim.windup>0) {
      airTime=Math.max(0,dt-sim.windup);
      sim.windup=Math.max(0,sim.windup-dt);
      if (!sim.windup) sim.vy=sim.launchSpeed;
    }
    sim.jump=Math.max(0,sim.jump+sim.vy*airTime-.5*9.81*airTime*airTime);
    sim.vy=sim.jump>0 || (!sim.windup && !airTime) ? sim.vy-9.81*airTime : 0;
    active.userData.crouch=sim.windup ? Math.sin(Math.PI*(1-sim.windup/.085)) : 0;
    active.userData.jumpPhase=sim.jump>0 ? T.MathUtils.clamp((1-sim.vy/sim.launchSpeed)*.5,0,1) : 0;
    sim.interact = Math.max(0, sim.interact - dt);
    if (save.sailing) {
      sim.motor.velocity.set(0,0);
      const distance=advanceRowing(sim.rowing,-z,x,dt,tide.heightAt(pos.x,pos.z));
      sim.speed=sim.rowing.speed;
      sim.heading=moveHull(pos,sim.heading,sim.rowing.heading,distance,colliders);
      sim.rowing.heading=sim.heading;
      if(Math.abs(distance)>.001 && Math.hypot(pos.x-previousX,pos.z-previousZ)<Math.abs(distance)*.18)
        sim.rowing.speed*=Math.exp(-dt*8);
      sim.boatPos.copy(pos);
      sim.facing = sim.heading;
      moving = Math.abs(sim.speed) > .15;
    } else {
      sim.rowing.speed=sim.rowing.yawRate=sim.rowing.port=sim.rowing.starboard=sim.rowing.phase=0;
      sim.rowing.cycling=false;sim.speed=0;
      const dx=x*Math.cos(input.yaw)+z*Math.sin(input.yaw);
      const dz=-x*Math.sin(input.yaw)+z*Math.cos(input.yaw);
      const speed=(running ? 3.45 : 1.55)*(save.brother==='Joel' ? .91 : 1);
      moveCharacter(pos,sim.motor,dx,dz,speed,dt,colliders,sim.jump>.01);
      if (Math.hypot(pos.x-previousX,pos.z-previousZ)>.0005)
        sim.facing=Math.atan2(pos.x-previousX,pos.z-previousZ);
    }
    const traveled=Math.hypot(pos.x-previousX,pos.z-previousZ);
    moving=traveled>dt*.06;
    if (!save.sailing && !sim.jump) {
      const contact=advanceGait(active,save.brother,traveled,dt);
      if (wasAirborne) {active.userData.landing=1;sound('land');}
      else footfall(contact);
    }
    if (!save.sailing) {
      followTrail(sim,dt,colliders);
      makeSpace(sim.buddy,pos,colliders,.41);
    }
    else { sim.trail.length=0; sim.buddy.copy(pos);sim.followMotor.velocity.set(0,0); }
    sim.clock += dt;
    if (sim.clock > .32) {
      sim.clock = 0;
      const distance = currentTarget ? cmp(pos, currentTarget) : 0,
        near = !!currentTarget && distance < 1.72;
      const prop=!save.sailing && !near && apt.physics.nearest(active.position);
      useGame.setState({
        propPrompt:apt.physics.carried ? 'Set down '+apt.physics.carried.name : prop ? 'Pick up '+prop.name : '',
        near,
        distance: Math.round(distance * 10) / 10,
        atSwitch,
        bearing: currentTarget ? Math.round((Math.atan2(currentTarget.x - pos.x, pos.z - currentTarget.z) * 180 / Math.PI + 360) % 360) : 0,
        room: pos.x < -3.8 ? 'Bedroom' : pos.x > 3.8 ? 'Kitchen' : 'Living room'
      });
      if (cmp(pos, {
        x: sim.lastPos[0],
        z: sim.lastPos[1]
      }) > .7) {
        sim.lastPos = [pos.x, pos.z];
        s.patchSave({
          pos: sim.lastPos
        });
      }
    }
  }
  sim.height = T.MathUtils.damp(sim.height, save.light * .3, 1.5, dt);
  const height = sim.height;
  tide.update(t, height, pos.x, pos.z, dt, sim.open, moving, paused ? 0 : dt);
  for(const person of [active,buddy,mother.current,father.current]) {
    if(person) person.userData.tideHeight=tide.heightAt(person.position.x,person.position.z);
  }
  dusts.update(t, level >= 4);
  fish.update(t, level,tide.heightAt);
  apt.buoyant.forEach((g, i) => {
    const lift = Math.max(0, tide.heightAt(g.position.x,g.position.z) - .34);
    g.position.y = lift * (.65 + .1 * Math.sin(t * 1.3 + i));
    g.rotation.z = lift * .035 * Math.cos(t + i);
  });
  apt.rocker.rotation.x=T.MathUtils.damp(apt.rocker.rotation.x,save.light>0 ? -.30:.30,12,dt);
  boat.visible = level >= 3 || save.free;
  const waterline=tide.heightAt(sim.boatPos.x,sim.boatPos.z);
  boat.position.set(sim.boatPos.x,Math.max(-.025,waterline-.085)+Math.sin(t*2.1)*.012,sim.boatPos.z);
  const strokePitch=save.sailing ? (sim.rowing.port+sim.rowing.starboard)*.010*Math.sin(2*Math.PI*sim.rowing.phase) : 0;
  boat.rotation.set(Math.sin(t*1.4)*.009+strokePitch,sim.heading,Math.cos(t*1.7)*.018+sim.rowing.yawRate*.022,'YXZ');
  tide.setBoat(boat);
  const staged=s.modal==='cinematic' || s.modal==='sequence';
  const locks=boat.userData.locks;
  for(const lock of locks) {
    poseOar(lock.oar,lock,sim.rowing,save.sailing && !staged);
    const localTide=tide.heightAt(lock.tip.x,lock.tip.z);
    const wet=save.sailing && !staged && localTide>.05 && lock.tip.y<localTide;
    if(wet && !lock.wet && !paused) {
      sound(lock.side<0 ? 'paddle-left' : 'paddle-right');
      tide.bladeEntry(lock.tip.x,lock.tip.z);
    }
    lock.wet=wet;
  }
  active.userData.rowLocks=save.sailing && !staged ? locks : null;
  buddy.userData.rowLocks=null;
  active.userData.rowPhase=save.sailing && !staged ? sim.rowing.phase : null;
  buddy.userData.rowPhase=null;
  if (staged) {
    stageScene({Toto:toto.current, Joel:joel.current, Mother:mother.current, Father:father.current},camera,height,dt,[...solids,...hull]);
    marker.current.visible=false;
    bounce.current.position.set(camera.position.x-.85,camera.position.y+.82,camera.position.z+.28);
    bounce.current.intensity=1.28;
    sun.current.intensity=2;
    return;
  }
  if (camera.fov!==59) {camera.fov=59;camera.updateProjectionMatrix();}
  active.visible=buddy.visible=true;
  const ground = save.sailing ? boat.position.y + .21 : Math.max(0, height - .65) + sim.jump;
  active.position.set(pos.x, ground, pos.z);
  if (!paused && !save.sailing) turn(active,sim.facing,dt,6.4);
  active.userData.carry=!!apt.physics.carried;
  buddy.userData.carry=false;
  apt.physics.onImpact=impactSound;
  if(!paused) apt.physics.step(dt,{pos,facing:active.rotation.y,handHeight:ground+(save.brother==='Toto' ? .82 : .73),
    vx:(pos.x-previousX)/Math.max(dt,.001), vz:(pos.z-previousZ)/Math.max(dt,.001),
    pushX:save.sailing ? Math.sin(sim.heading)*sim.speed : x*Math.cos(input.yaw)+z*Math.sin(input.yaw),
    pushZ:save.sailing ? Math.cos(sim.heading)*sim.speed : -x*Math.sin(input.yaw)+z*Math.cos(input.yaw),
    tide:tide.heightAt,boat:boatPresent ? boat : null,
    people:people.map(p=>({x:p.x,y:p===pos ? ground : Math.max(0,height-.65),z:p.z}))});
  apt.lighting.update();
  if (save.sailing) active.userData.clip='Boat';
  else if (sim.jump>.001) active.userData.clip='Jump';
  else if (sim.interact>0 && !moving) active.userData.clip='Interact';
  else if (!moving && !paused) active.userData.clip='Idle';
  if (save.sailing) {
    active.position.set(0,seatHeight,rowerSeat);boat.localToWorld(active.position);
    active.quaternion.copy(boat.quaternion);active.rotateY(Math.PI);
    buddy.position.set(0,seatHeight,passengerSeat);boat.localToWorld(buddy.position);
    buddy.quaternion.copy(boat.quaternion);
    buddy.userData.clip = 'Boat';
  } else {
    if(active.userData.wasAboard) {
      active.rotation.set(0,sim.facing,0);buddy.rotation.set(0,sim.facing,0);
    }
    buddy.position.set(sim.buddy.x, Math.max(0, height - .65), sim.buddy.z);
    if (!paused) {
      const dx=sim.buddy.x-companionX, dz=sim.buddy.z-companionZ, traveled=Math.hypot(dx,dz);
      turn(buddy,traveled>.0005 ? Math.atan2(dx,dz) : Math.atan2(pos.x-sim.buddy.x,pos.z-sim.buddy.z),dt,5.8);
      const contact=advanceGait(buddy,save.brother==='Toto' ? 'Joel' : 'Toto',traveled,dt);
      footfall(contact,.65,sim.buddy.x-pos.x,sim.buddy.z-pos.z,input.yaw);
    }
  }
  active.userData.wasAboard=buddy.userData.wasAboard=save.sailing;
  for (const [role,person] of [['Mother',mother.current],['Father',father.current]]) {
    if (!person) continue;
    person.visible=level===0 || level===7;
    if (person.visible) {
      const contact=updateParent(person,role,sim.household[role],pos,paused ? 0 : dt,colliders,Math.max(0,height-.65));
      footfall(contact,.65,person.position.x-pos.x,person.position.z-pos.z,input.yaw);
    }
  }
  for (const person of [active, mother.current, father.current]) {
    if (!person?.visible) continue;
    const target = person === active ? buddy.position : active.position;
    const desired = Math.atan2(target.x-person.position.x, target.z-person.position.z) - person.rotation.y;
    const relative = Math.atan2(Math.sin(desired), Math.cos(desired));
    person.userData.lookYaw = person.userData.clip === 'Run' || Math.abs(relative)>1.85 ? 0 : T.MathUtils.clamp(relative,-.29,.29);
  }
  marker.current.visible = !!currentTarget && (level !== 5 || save.step === 0 || cmp(pos, currentTarget) < 2.6);
  if (currentTarget) {
    marker.current.position.set(currentTarget.x, 1.7 + height * .55 + Math.sin(t * 2.1) * .105, currentTarget.z);
    marker.current.rotation.y = t * .7;
  }
  const closeUp = T.MathUtils.clamp((2.8-input.zoom)/1.5,0,1);
  const eyeHeight = save.brother === 'Toto' ? 1.26 : 1.10;
  const focus = sim.focus.set(pos.x, ground + T.MathUtils.lerp(.91,eyeHeight,closeUp) - (save.sailing ? .38 : 0), pos.z),
    len = input.zoom,
    dir = sim.desired.set(Math.sin(input.yaw) * Math.cos(input.pitch), Math.sin(input.pitch), Math.cos(input.yaw) * Math.cos(input.pitch));
  const cameraWalls = colliders.filter(o => o.w < .25 || o.d < .25);
  let clear = .22;
  for (let l = .22; l < len; l += .13) {
    const bx = focus.x + dir.x * l,
      bz = focus.z + dir.z * l;
    if (blocked(bx, bz, cameraWalls, .12)) break;
    clear = l;
  }
  sim.look.copy(focus).addScaledVector(dir, clear);
  sim.look.y = Math.min(4.55, sim.look.y + sim.entry.w * .35);
  camera.position.lerp(sim.look, 1 - Math.exp(-dt * 9));
  camera.lookAt(focus);
  apt.collectibles.shell.visible = !save.treasures.includes('Garden shell');
  apt.collectibles.compass.visible = !save.treasures.includes('Pocket compass');
  if (level >= 4 && !paused && Math.floor(t * 0.64) !== Math.floor((t - dt) * 0.64)) sound('bubble');
  bounce.current.position.set(.5,1.4,0);
  bounce.current.intensity = 2.2 + height * 7;
  sun.current.intensity = level === 6 ? 1.1 : 2;
  if (s.settings.quality === 'Auto') {
    sim.slow += raw > .043 ? 1 : -.35;
    sim.slow = Math.max(0, sim.slow);
    if (sim.slow > 90 && sim.auto > .55) {
      sim.auto -= .15;
      setDpr(sim.auto * s.settings.scale);
      sim.slow = 0;
    }
  }
}
