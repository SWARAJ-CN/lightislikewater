import * as T from 'three';
import {beginDepartureView} from './departureView.js';
import { useGame } from '../../store/game.js';
import { gameActivity } from '../../services/activityEvents.js';
import { input } from '../controls/input.js';
import { createOrbit, followOrbit } from '../camera/orbit.js';
import {motor,moveCharacter,turn,advanceGait,beginJump,advanceJump,followTrail,household,updateParent,makeSpace} from '../mechanics/locomotion.js';
import {stageScene} from '../characters/staging.js';
import {lookAtFamily,lookAtPoint} from '../characters/gaze.js';
import {createFamilyTalk} from '../mechanics/familyTalk.js';
import {parentWithinReach, startRest, leaveRest, poseRest} from '../mechanics/householdActions.js';
import {roomChoices,selectedChoice,useStoryObject,animateKeepsakes,storyContact} from '../mechanics/roomActions.js';
import {advanceHandContact,beginHandContact,clearHandContact,reachableHand} from '../mechanics/handContact.js';
import {pickupGrip} from '../mechanics/propPlacement.js';
import {takeFood,startEating,eatPrompt,advanceEating} from '../mechanics/eating.js';
import {restParentHand} from '../mechanics/parentHands.js';
import {incidentalLines} from '../../../../shared/game-data/scenes.js';
import { sound,movementSound,impactSound } from '../audio/sound.js';
import { blocked,freeSpot,clearPath } from '../mechanics/collision.js';
import {boatFootprint,doorFootprint,hullBlocked,moveHull,intersectBoxes} from '../mechanics/footprint.js';
import { objective, targetPoint, checkTask } from '../mechanics/interactions.js';
import { chapters, landmarks, parentsAtHome } from '../../../../shared/game-data/chapters.js';
import {advanceRowing,rowingState,poseOar,rowerSeat,passengerSeat,seatHeight} from '../mechanics/rowing.js';
const get = useGame.getState;
const cmp = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
export function simulation(s) {
  const rowing = rowingState();
  return {
    p: new T.Vector3(s.pos[0], 0, s.pos[1]),
    buddy: new T.Vector3(s.pos[0] + .75, 0, s.pos[1] - .6),
    facing: s.sailing ? rowing.heading + Math.PI : .28,
    speed: 0, rowing,
    motor:motor(), followMotor:motor(), trail:[],
    household:{Mother:household('Mother'),Father:household('Father')},
    rest:null,snack:null, familyTalk:createFamilyTalk(),selectedObject:null,
    boxOpen:false,compassTime:0,sextantTime:0,latchTime:0,
    jump:0, jumpState:'grounded', jumpTime:0, jumpPhase:0, swapOnLanding:false,
    t: 0,
    height: s.light * .28,
    heading: rowing.heading,
    lastBoatViewHeading: null,
    interact: 0,
    boatPos: new T.Vector3(s.sailing ? s.pos[0] : 0, 0, s.sailing ? s.pos[1] : 1.75),
    open: s.level > 0 || s.step >= 2,
    clock: 0,
    lastPos: s.pos,
    focus: new T.Vector3(),
    orbit: createOrbit(input.zoom), questPoint:new T.Vector3(),
    entry: {
      w: 1
    }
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
  level
}, raw) {
  if (!toto.current || !joel.current || !marker.current) return;
  const s = get(),
    save = s.save,
    paused = !!s.modal,
    dt = Math.min(raw, .10),
    active = save.brother === 'Toto' ? toto.current : joel.current,
    buddy = save.brother === 'Joel' ? toto.current : joel.current;
  if(s.modal==='departure') {
    if(!sim.departureView) {
      sim.departureView=beginDepartureView({apt,tide,fish,boat,dusts,camera,sim,marker:marker.current,
        sun:sun.current,bounce:bounce.current,actors:{Toto:toto.current,Joel:joel.current,Mother:mother.current,Father:father.current}});
    }
    sim.departureView.render(globalThis.document?.hidden ? 0 : dt);
    return;
  }
  if(sim.departureView) {
    sim.departureView.restore();sim.departureView=null;
  }
  const withParents=parentsAtHome(save);
  const pos = sim.p,
    t = sim.t += paused ? dt * .18 : dt,
    keys = s.settings.keys,
    held = k => input.held.has(keys[k]);
  const movementYaw=input.yaw+sim.orbit.yawCorrection;
  function playContact(event, role, actor, point, strength) {
    if (!event) return;
    // Sample the floor under the striking shoe. A foot can be on the rug
    // while the character centre or the other foot is still on parquet.
    const side = event === 'left' ? .10 : event === 'right' ? -.10 : 0;
    const x = point.x + side*Math.cos(actor.rotation.y);
    const z = point.z - side*Math.sin(actor.rotation.y);
    movementSound(event, {
      role, strength, pace: actor.userData.pace || 0, run: actor.userData.runBlend || 0,
      force: sim.launchSpeed, floor: apt.floorAt(x,z),
      depth: tide.heightAt(x,z)-Math.max(0,sim.height-.65),
      dx: x-pos.x, dz: z-pos.z, yaw: movementYaw
    });
  }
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
    return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,w:b.x-a.x,d:b.z-a.z,bottom:a.y,top:b.y,smallProp:true};
  });
  const playerBody=sim.rest?.position || pos;
  const people=save.sailing ? [] : [playerBody,sim.buddy];
  if(withParents) people.push(sim.household.Mother.point,sim.household.Father.point);
  const occupied=b=>people.some(p=>blocked(p.x,p.z,[b],.245)) || hull.some(part=>intersectBoxes(part,b)) || loose.some(item=>intersectBoxes(item,b));
  // Sweep the leaf and panel in short steps so neither can close through a body.
  const targetAngle=T.MathUtils.damp(apt.door.rotation.y,sim.open ? -1.5 : 0,6,dt);
  const delta=targetAngle-apt.door.rotation.y,steps=Math.max(1,Math.ceil(Math.abs(delta)/.035));
  for(let i=0;i<steps;i++) {
    const next=apt.door.rotation.y+delta/steps;
    if(occupied(doorFootprint(apt.door,next))) break;
    apt.door.rotation.y=next;
  }
  const panelAt=x=>({...apt.panelCollider,x,z:apt.panel.position.z+.085,d:.36,h:2.84,isPanel:true});
  const nextPanel=T.MathUtils.damp(apt.panel.position.x,passageOpen ? 4.7 : 7.48,3,dt);
  if(!occupied({...panelAt((apt.panel.position.x+nextPanel)/2),w:2.83+Math.abs(nextPanel-apt.panel.position.x)})) apt.panel.position.x=nextPanel;
  const keepsakes=Object.values(apt.collectibles).filter(g=>g.visible && g.userData.collider).map(g=>g.userData.collider);
  const solids=[...apt.obstacles,...keepsakes,{...doorFootprint(apt.door),h:2.72,isDoor:true},panelAt(apt.panel.position.x)];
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
  const hint = message => useGame.setState({hint: message});
  const speak = line => useGame.setState({line, hint: ''});
  const task=objective(save);
  const manualQuest=task && !task.sailing && !task.board ? storyContact(task.target,apt,pos,level) : null;
  const currentTarget=manualQuest ? manualQuest(sim.questPoint) : targetPoint(save,sim.boatPos);
  const canBoardHere=()=>boatPresent && (save.sailing ||
    cmp(pos,sim.boatPos)<1.8 && clearPath(pos,sim.boatPos,solids,.15));
  const standingHeight=Math.max(0,sim.height-.65);
  function approachFor(resolve,id) {
    return reachableHand(pos,resolve,colliders,save.brother,standingHeight,id);
  }
  const questNearby=()=>!sim.snack && !apt.physics.carried && !!currentTarget && cmp(pos,currentTarget)<=1.72 &&
    (!manualQuest || sim.jumpState==='grounded' && !save.sailing && !!approachFor(manualQuest,task.target));
  const switchPoint=storyContact('switch',apt,pos);
  const atSwitch=!sim.snack && cmp(pos,landmarks.switch)<1.65;
  function optionsHere() {
    if(sim.snack) return [];
    const choices=roomChoices(sim,apt,save,colliders,questNearby() ? task?.target : null);
    return choices.flatMap(option=>{
      if(!option.contact) return [option];
      const approach=approachFor(option.contact,option.id);
      return approach ? [{...option,approach}] : [];
    });
  }
  function pickupHere() {
    if(sim.snack || save.sailing || apt.physics.carried || sim.jumpState!=='grounded') return null;
    return apt.physics.nearest(active.position,item=>!!approachFor(pickupGrip(item,pos)));
  }
  function putDown(then) {
    const prop=apt.physics.carried;
    const started=apt.physics.setDown(active.position,active.rotation.y,()=>{
      gameActivity('interaction',save,'release:'+prop.name);
      useGame.setState({propPrompt:''});
      sim.afterPlacement=then;
    },save.brother);
    if(!started) hint('There is no room to set this down.');
  }
  function withHand(resolve, effect, id, approach, hold) {
    if (!resolve) {effect();return;}
    approach ??= approachFor(resolve,id);
    if (!approach) {
      hint('Move closer to touch it.');
      return;
    }
    sim.motor.velocity.set(0,0);
    beginHandContact(sim,active,resolve,approach,effect,hold);
  }
  function finishQuest(task) {
    if (get().save.level!==level || get().save.step!==save.step) return;
    if (level===5 && task.target==='star') {
      gameActivity('interaction',save,'star');s.open('sextant');sound('ui');return;
    }
    if (task.target==='door') sim.open=true;
    if (task.target==='bed') sim.boxOpen=level!==7;
    if (task.board) pos.copy(sim.boatPos);
    s.finishStep();
    if (task.target==='door' || task.target==='passage') sound('door-open');
    else if (task.board) {sound('board');s.patchSave({pos:[pos.x,pos.z]});}
    else if(task.scene!=='departure') sound(save.step===chapters[level].tasks.length-1 ? 'complete' : task.target==='switch' ? 'switch' : 'collect');
  }
  function saveFloorPoint() {
    if (sim.lastPos[0]===pos.x && sim.lastPos[1]===pos.z) return;
    sim.lastPos = [pos.x,pos.z];
    s.patchSave({pos:sim.lastPos});
  }
  function getUp() {
    if (sim.rest.leaving) return true;
    const occupants = [sim.buddy];
    if (withParents) occupants.push(sim.household.Mother.point, sim.household.Father.point);
    const ok = leaveRest(sim, active, colliders, occupants);
    if (ok) {
      saveFloorPoint();
      gameActivity('interaction', save, sim.rest.site.kind === 'sleep' ? 'wake' : 'stand');
      sim.clock = 1;
    } else hint('There is no room to stand up here.');
    return ok;
  }
  if (sim.familyTalk.active) {
    const role = sim.familyTalk.active.parent;
    sim.familyTalk.update(withParents && !save.sailing && parentWithinReach(sim, role, level, colliders, 2));
  }
  if (sim.rest && !paused) {
    if (!moving) sim.rest.waitForRelease = false;
    if (moving && !sim.rest.waitForRelease && !sim.rest.leaving) getUp();
  }
  if (sim.swapOnLanding && sim.jumpState==='grounded' && !paused) {
    input.actions.unshift('swap');
    sim.swapOnLanding=false;
  }
  if(sim.afterPlacement && !apt.physics.placing && !paused) {
    input.actions.unshift(sim.afterPlacement);
    sim.afterPlacement=null;
  }
  for (let a of input.actions.splice(0)) {
    if (paused) break;
    if(apt.physics.placing) continue;
    if(sim.snack) {
      if(a==='interact' || a==='household') {
        if(sim.jumpState==='grounded' && sim.snack.phase==='carry') {
          sim.motor.velocity.set(0,0);startEating(sim.snack);sim.clock=1;
        }
        continue;
      }
      if(a!=='jump' || sim.snack.phase!=='carry') {
        if(['swap','board'].includes(a)) hint('Finish your snack first.');
        continue;
      }
    }
    if(sim.contact) {
      if (a==='jump' || a==='swap') clearHandContact(sim);
      else if(sim.contact.committed && (a.startsWith('use:') || ['more','less','interact','household'].includes(a))) clearHandContact(sim);
      else continue;
    }
    if (sim.rest) {
      if (['interact','household','jump','swap','use:home:stand','use:home:wake'].includes(a) && getUp() && a === 'swap') sim.rest.swap = true;
      continue;
    }
    if (a==='cycleObject') {
      const choices=optionsHere(), current=selectedChoice(sim,choices);
      if (choices.length>1) sim.selectedObject=choices[(choices.indexOf(current)+1)%choices.length].key;
      sim.clock=1;
      continue;
    }
    if (a === 'swap') {
      sim.familyTalk.cancel();
      if (sim.jumpState!=='grounded') {sim.swapOnLanding=true;continue;}
      if(apt.physics.carried) {putDown('swap');continue;}
      if (!save.sailing) {
        const bx=sim.buddy.x, bz=sim.buddy.z;
        sim.buddy.copy(pos); pos.set(bx,0,bz);
        sim.trail.length=0;
        sim.motor.velocity.set(0,0);sim.followMotor.velocity.set(0,0);
        sim.facing=buddy.rotation.y;
      }
      const brother = save.brother==='Toto' ? 'Joel' : 'Toto';
      s.patchSave({brother,pos:[pos.x,pos.z]});
      gameActivity('brother_changed',save,brother);
      sound('ui');
      return;
    }
    if (a === 'jump' && !save.sailing) {
      sim.familyTalk.cancel();
      beginJump(sim,save.brother,sim.motor.velocity.length());
      continue;
    }
    if (a === 'more' || a === 'less') {
      if(apt.physics.carried || sim.jumpState!=='grounded' || save.sailing) continue;
      if (!atSwitch) {
        hint('Move beside the brass light switch to adjust the tide.');
        continue;
      }
      if (!save.free && (level === 0 || level === 1 && save.step === 0)) {
        hint('Inspect the switch first.');
        continue;
      }
      const light = Math.max(0, Math.min(4, save.light + (a === 'more' ? 1 : -1)));
      withHand(switchPoint,()=>{
        s.patchSave({light});
        if (light!==save.light) gameActivity('light_changed',save,light);
        sound('switch');
      });
      continue;
    }
    if (a==='interact' && canBoardHere() && (!currentTarget || cmp(pos,currentTarget)>1.72) &&
        !apt.physics.carried && (save.sailing || !pickupHere())) a='board';
    if (a === 'board') {
      if (level < 3 && !save.free) {
        hint('Find the little boat in Chapter IV.');
        continue;
      }
      if (canBoardHere()) {
        sim.familyTalk.cancel();
        if(apt.physics.carried) {putDown('board');continue;}
        if(save.sailing) {
          const shoreline=[...solids,...hull,...loose],exit=freeSpot(sim.boatPos,shoreline,.27,-sim.heading,solids);
          if(!exit) {hint('There is no room to disembark here.');continue;}
          const companion=freeSpot(sim.boatPos,[...shoreline,{...exit,w:.52,d:.52}],.24,Math.PI-sim.heading,solids);
          if(!companion) {hint('There is no room to disembark here.');continue;}
          pos.set(exit.x,0,exit.z);sim.buddy.set(companion.x,0,companion.z);
          sim.trail.length=0;
        } else pos.copy(sim.boatPos);
        s.patchSave({
          sailing: !save.sailing,pos:[pos.x,pos.z]
        });
        gameActivity('boat_changed',save,!save.sailing);
        speak(save.sailing ? incidentalLines.disembark : incidentalLines.board);
        sound('board');
        return;
      } else hint('Walk up to the boat to board.');
      continue;
    }
    if (a === 'interact' || a === 'household' || a.startsWith('use:')) {
      const questInReach=questNearby();
      const looseProp = pickupHere();
      if (a !== 'interact' || (!questInReach && !looseProp && !apt.physics.carried)) {
        const choices=optionsHere();
        const option = a.startsWith('use:') ? choices.find(c=>c.key===a.slice(4)) : selectedChoice(sim,choices);
        if (option) {
          if (option.site) {
            startRest(sim, option.site, active, moving, option.route, save.brother);
            saveFloorPoint();
            gameActivity('interaction', save, option.site.kind);
          } else if (option.role) {
            sim.motor.velocity.set(0, 0);
            sim.familyTalk.start(option.role, save.brother, level);
            gameActivity('interaction', save, 'talk:' + option.role);
          } else if (option.kind==='household') sim.familyTalk.cancel();
          else {
            withHand(option.contact,()=>{
              const result=option.kind==='furnishing' ? apt.objects.use(option.id,save) : useStoryObject(option.id,sim,apt,save);
              if (result) {
                if (result.line) speak(result.line);
                if (result.hint) hint(result.hint);
                if (result.sound) sound(result.sound);
                if(result.food) {
                  sim.snack=takeFood(active,result.food,sim.contact,apt.root);
                  clearHandContact(sim);
                  sim.familyTalk.cancel();
                  sim.clock=1;
                }
                if(result.television) useGame.setState({tvKey:result.television,modal:'television'});
                if (result.light!==undefined) {
                  s.patchSave({light:result.light});
                  gameActivity('light_changed',save,result.light);
                }
                gameActivity('interaction',save,result.event || option.id);
              }
            },option.id,option.approach,option.hold);
          }
          sim.clock = 1;
          break;
        }
        if (a !== 'interact') continue;
      }
      sim.familyTalk.cancel();
      if (apt.physics.carried) {
        putDown();
        continue;
      }
      if (questInReach) {
        const check = checkTask(save, pos, currentTarget);
        if (!check.ok) {
          hint(check.message);
          continue;
        }
        const task = objective(save);
        if (task.board && !clearPath(pos,sim.boatPos,solids,.15)) {hint('Walk up to the boat to board.');continue;}
        withHand(manualQuest,()=>finishQuest(task),task.target);
        if(get().save.level!==level || get().modal==='departure' || task.board) return;
        break;
      } else if (looseProp) {
        withHand(pickupGrip(looseProp,pos),()=>{
          if(apt.physics.lift(looseProp)) {
            gameActivity('interaction',save,'pickup:'+looseProp.name);
            useGame.setState({propPrompt:'Set down '+looseProp.name});
          }
        });
      } else hint('Follow the floating gold star to your objective.');
    }
  }
  if (!paused) {
    if (sim.contact) {
      const outcome=advanceHandContact(sim,active,dt,colliders,moving || sim.rest || save.sailing);
      if(outcome==='blocked' || outcome==='missed') hint('Move closer to touch it.');
      if (get().save.level!==level) return;
    }
    apt.objects.update(dt);
    apt.kitchenFood.update(dt);
    apt.study.update(dt);
    animateKeepsakes(sim,apt,dt);
    if(sim.snack) {
      const event=advanceEating(sim.snack,dt);
      if(event==='bite') sound(['fish fry','cheese'].includes(sim.snack.food.name) ? 'soft-bite' : 'fruit-bite');
      if(event==='finished') {
        gameActivity('interaction',save,'eat:'+sim.snack.food.name);
        sim.snack=null;active.userData.snack=null;sim.clock=1;
      } else if(sim.snack.phase!=='carry') {
        x=z=0;moving=false;
      }
    }
    if (sim.rest || apt.physics.placing) {
      x = z = 0;
      moving = false;
    }
    if (save.sailing) {sim.jumpState='grounded';sim.jump=0;}
    const jumpEvent=advanceJump(sim,dt);
    if (jumpEvent==='takeoff') gameActivity('jump',save);
    active.userData.jumpPhase=sim.jumpPhase;
    sim.interact = Math.max(0, sim.interact - dt);
    if (save.sailing) {
      sim.motor.velocity.set(0,0);
      // The rowing brother looks toward hull-local -Z. W and stick-up already have that sign.
      const distance=advanceRowing(sim.rowing,z,x,dt,tide.heightAt(pos.x,pos.z));
      sim.speed=sim.rowing.speed;
      sim.heading=moveHull(pos,sim.heading,sim.rowing.heading,distance,colliders);
      sim.rowing.heading=sim.heading;
      if(Math.abs(distance)>.001 && Math.hypot(pos.x-previousX,pos.z-previousZ)<Math.abs(distance)*.18)
        sim.rowing.speed*=Math.exp(-dt*8);
      sim.boatPos.copy(pos);
      sim.facing = sim.heading + Math.PI;
      moving = Math.abs(sim.speed) > .15;
    } else if (!sim.rest && !sim.contact && !apt.physics.placing) {
      sim.rowing.speed=sim.rowing.yawRate=sim.rowing.port=sim.rowing.starboard=sim.rowing.phase=0;
      sim.rowing.cycling=false;sim.speed=0;
      const dx=x*Math.cos(movementYaw)+z*Math.sin(movementYaw);
      const dz=-x*Math.sin(movementYaw)+z*Math.cos(movementYaw);
      const speed=(running ? 3.45 : 1.55)*(save.brother==='Joel' ? .91 : 1);
      const airborne=sim.jumpState==='airborne';
      let drive=1;
      if (moving) {
        sim.facing=Math.atan2(dx,dz);
        if (!airborne) {
          // Plant and turn before pushing off into a sharp change of direction.
          const alignment=Math.cos(sim.facing-active.rotation.y);
          drive=.24+.76*T.MathUtils.smoothstep(alignment,-.35,.85);
        }
      }
      moveCharacter(pos,sim.motor,moving ? dx : 0,moving ? dz : 0,speed*drive,dt,colliders,airborne);
      if (airborne && sim.motor.velocity.lengthSq()>.20) sim.facing=Math.atan2(sim.motor.velocity.x,sim.motor.velocity.y);
    }
    const traveled=Math.hypot(pos.x-previousX,pos.z-previousZ);
    moving=!sim.rest && traveled>dt*.06;
    const heelStrike=save.sailing || sim.rest ? null : advanceGait(active,save.brother,traveled,dt);
    playContact(jumpEvent || (sim.jumpState==='grounded' && heelStrike), save.brother, active, pos, 1);
    if (!save.sailing) {
      followTrail(sim,dt,colliders);
      makeSpace(sim.buddy,sim.rest?.position || pos,colliders,.41);
    }
    else { sim.trail.length=0; sim.buddy.copy(pos);sim.followMotor.velocity.set(0,0); }
    sim.clock += dt;
    if (sim.clock > .16) {
      sim.clock = 0;
      const distance = currentTarget ? cmp(pos, currentTarget) : 0,
        near = !sim.rest && questNearby();
      const prop=!sim.rest && !near && pickupHere();
      const options=sim.rest?.leaving ? [] : optionsHere(), choice=selectedChoice(sim,options);
      useGame.setState({
        propPrompt:sim.snack ? eatPrompt(sim.snack) : apt.physics.carried ? 'Set down '+apt.physics.carried.name : prop ? 'Pick up '+prop.name :
          !sim.rest && !near && canBoardHere() ? (save.sailing ? 'Leave boat' : 'Board') : '',
        householdPrompt:choice?.label || '',householdKey:choice?.key || '',
        choiceIndex:choice ? options.indexOf(choice)+1 : 0, choiceCount:options.length,
        near,
        distance: Math.round(distance * 10) / 10,
        atSwitch:atSwitch && !apt.physics.carried && !save.sailing && sim.jumpState==='grounded' && !!approachFor(switchPoint,'switch'),
        bearing: currentTarget ? Math.round((Math.atan2(currentTarget.x - pos.x, pos.z - currentTarget.z) * 180 / Math.PI + 360) % 360) : 0,
        room: pos.x < -3.8 ? 'Bedroom' : pos.x > 3.8 ? 'Kitchen' : 'Living room'
      });
      if (cmp(pos, {
        x: sim.lastPos[0],
        z: sim.lastPos[1]
      }) > .7) {
        saveFloorPoint();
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
  apt.tv.update(dt,pos,s.settings,paused,!!s.line || !!sim.familyTalk.active,movementYaw,solids);
  if(sim.snack) sim.snack.food.node.visible=!staged && (sim.snack.count<sim.snack.food.bites || sim.snack.putAway && sim.snack.time<.70);
  if (staged) {
    stageScene({Toto:toto.current, Joel:joel.current, Mother:mother.current, Father:father.current},camera,height,dt,[...solids,...hull]);
    marker.current.visible=false;
    bounce.current.position.set(camera.position.x-.85,camera.position.y+.82,camera.position.z+.28);
    bounce.current.intensity=1.28;
    sun.current.intensity=2;
    return;
  }
  active.visible=buddy.visible=true;
  const ground = save.sailing ? boat.position.y + .21 : Math.max(0, height - .65) + sim.jump;
  active.position.set(pos.x, ground, pos.z);
  if (!paused && !save.sailing && !sim.rest && (!sim.familyTalk.active || moving)) turn(active,sim.facing,dt,sim.jumpState==='airborne' ? 3.5 : 8);
  const previousPlacement=apt.physics.placing;
  apt.physics.onImpact=impactSound;
  if(!paused) apt.physics.step(dt,{pos,facing:active.rotation.y,handHeight:ground+(save.brother==='Toto' ? .82 : .73),
    vx:(pos.x-previousX)/Math.max(dt,.001), vz:(pos.z-previousZ)/Math.max(dt,.001),
    pushX:sim.rest ? 0 : save.sailing ? Math.sin(sim.heading)*sim.speed : x*Math.cos(movementYaw)+z*Math.sin(movementYaw),
    pushZ:sim.rest ? 0 : save.sailing ? Math.cos(sim.heading)*sim.speed : -x*Math.sin(movementYaw)+z*Math.cos(movementYaw),
    tide:tide.heightAt,boat:boatPresent ? boat : null,
    restSupport:sim.rest?.site.support,restPose:sim.rest,
    people:people.map(p=>({x:p.x,y:p===playerBody ? (sim.rest?.position.y ?? ground) : Math.max(0,height-.65),z:p.z}))});
  if(previousPlacement && !apt.physics.placing && apt.physics.carried) hint('There is no room to set this down.');
  active.userData.placement=apt.physics.placing;
  buddy.userData.placement=null;
  active.userData.heldProp=apt.physics.carried;
  buddy.userData.heldProp=null;
  active.userData.carry=!!apt.physics.carried;
  buddy.userData.carry=false;
  apt.lighting.update();
  if (save.sailing) active.userData.clip='Boat';
  else if (sim.jumpState!=='grounded') active.userData.clip='Jump';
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
      const role=save.brother==='Toto' ? 'Joel' : 'Toto';
      const contact=advanceGait(buddy,role,traveled,dt);
      playContact(contact,role,buddy,sim.buddy,.65);
    }
  }
  active.userData.wasAboard=buddy.userData.wasAboard=save.sailing;
  const resting = sim.rest;
  if (resting) {
    const contact=poseRest(sim,active,ground,paused ? 0 : dt);
    playContact(contact,save.brother,active,active.position,1);
  }
  for (const [role,person] of [['Mother',mother.current],['Father',father.current]]) {
    if (!person) continue;
    person.visible=withParents;
    if (person.visible && sim.familyTalk.active?.parent === role) {
      const state = sim.household[role];
      state.motor.velocity.set(0, 0);
      person.userData.clip = 'Idle';
      person.userData.contact=null;
      if (!paused) {
        makeSpace(state.point, pos, colliders, .43);
        turn(person, Math.atan2(pos.x - state.point.x, pos.z - state.point.z), dt, 4);
        if (!moving) {
          sim.facing = Math.atan2(state.point.x - pos.x, state.point.z - pos.z);
          turn(active, sim.facing, dt, 5);
        }
      }
      person.position.set(state.point.x, Math.max(0,height-.65), state.point.z);
    } else if (person.visible) {
      const contact=updateParent(person,role,sim.household[role],active.position,paused ? 0 : dt,colliders,Math.max(0,height-.65));
      const state=sim.household[role];
      if(role==='Father' && state.watching) {
        person.userData.clip='Idle';person.userData.contact=null;
      } else restParentHand(person,role,state,apt,active.position,paused ? 0 : dt);
      playContact(contact,role,person,person.position,.65);
    }
  }
  const cooking=mother.current?.visible && mother.current.userData.contact;
  if(!paused && apt.cooking.update(dt,!!(cooking?.cooking && cooking.touched))) {
    const gain=Math.max(0,1-cmp(pos,mother.current.position)/5.5);
    if(gain>.02) sound('fish-sizzle',gain);
  }
  const sibling = save.brother === 'Toto' ? 'Joel' : 'Toto';
  const parent = sim.familyTalk.active?.parent;
  const partner = parent === 'Mother' ? mother.current : parent === 'Father' ? father.current : buddy;
  if (sim.contact) lookAtPoint(active,save.brother,sim.contact.point);
  else if(sim.snack) lookAtPoint(active,save.brother,sim.snack.center);
  else if (partner) lookAtFamily(active, save.brother, partner, parent || sibling);
  lookAtFamily(buddy, sibling, active, save.brother);
  for(const [person,role] of [[mother.current,'Mother'],[father.current,'Father']]) {
    if(!person?.visible) continue;
    if(person.userData.contact) lookAtPoint(person,role,person.userData.contact.point);
    else if(role==='Father' && sim.household.Father.watching && parent!=='Father') lookAtPoint(person,role,apt.tv.screenPoint,apt.tv.screenPoint.y,true,10);
    else lookAtFamily(person,role,active,save.brother);
  }
  marker.current.visible = !!currentTarget && (level !== 5 || save.step === 0 || cmp(pos, currentTarget) < 2.6);
  if (currentTarget) {
    marker.current.position.set(currentTarget.x, 1.7 + height * .55 + Math.sin(t * 2.1) * .105, currentTarget.z);
    marker.current.rotation.y = t * .7;
  }
  sim.orbit.zoom=T.MathUtils.damp(sim.orbit.zoom,input.zoom,10,dt);
  const closeUp = T.MathUtils.clamp((2.8-sim.orbit.zoom)/1.5,0,1);
  const eyeHeight = save.brother === 'Toto' ? 1.26 : 1.10;
  const focus = sim.focus.set(pos.x,ground-.36*sim.jump+T.MathUtils.lerp(.91,eyeHeight,closeUp)-(save.sailing ? .38 : 0),pos.z);
  if (resting) {
    focus.copy(active.position);
    const amount = active.userData.restPhase ?? 0;
    const asleep = resting.site.kind==='sleep';
    const seatedEye = (asleep ? .20 : .40)*eyeHeight;
    focus.y += T.MathUtils.lerp(.91, seatedEye, amount);
    if (asleep) {
      const offset=amount*(.20+.19*closeUp);
      focus.x-=Math.sin(active.rotation.y)*offset;
      focus.z-=Math.cos(active.rotation.y)*offset;
    }
  }
  if (save.sailing) {
    // Start behind the rowing seat, then keep the player's orbit offset through each turn.
    if (sim.lastBoatViewHeading === null) input.yaw = sim.heading;
    else input.yaw += sim.heading - sim.lastBoatViewHeading;
    sim.lastBoatViewHeading = sim.heading;
  } else sim.lastBoatViewHeading = null;
  followOrbit(sim.orbit,camera,focus,input.yaw,input.pitch,sim.entry.w,dt,
    resting ? colliders.filter(box => box.support !== resting.site.support) : colliders);
  apt.collectibles.shell.visible = !save.treasures.includes('Garden shell');
  apt.collectibles.compass.visible = !save.treasures.includes('Pocket compass');
  if (level >= 4 && !paused && Math.floor(t * 0.64) !== Math.floor((t - dt) * 0.64)) sound('bubble');
  bounce.current.position.set(.5,1.4,0);
  bounce.current.intensity = 2.2 + height * 7;
  sun.current.intensity = level === 6 ? 1.1 : 2;
}
