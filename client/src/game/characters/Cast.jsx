import React, { useEffect, useMemo } from 'react';
import { AnimationMixer, Euler, LoopOnce, MathUtils, Quaternion, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { useFrame } from '@react-three/fiber';
import {expressionAt} from '../audio/dialogue.js';
import { useGame } from '../../store/game.js';

import {armForOar,holdOar} from './oarGrip.js';
import {enrich} from './materials.js';
import {restClips} from './restClips.js';
import {restPalms,restoreRestPalms,supportBedPalm} from './restHands.js';
import {touchRig,restoreTouch,poseTouch} from './touchPose.js';
import {groundFeet, plantFeet, restoreLegPose, supportRestFeet} from './groundFeet.js';
import {height} from '../mechanics/locomotion.js';

const shapeNames=['JawOpen','LipRound','LipWide','BrowLift'];
const isGait = name => name === 'Walk' || name === 'Run';
const isRest = name => ['Sit','Sleep','SitDown','LieDown'].includes(name);

function createRig(source) {
  const model = clone(source.scene);
  const mixer = new AnimationMixer(model);
  const phase = source.scene.children.find(node => node.isSkinnedMesh)?.name || '';
  const clips = phase === 'Toto' || phase === 'Joel' ? [...source.animations, ...restClips(model)] : source.animations;
  const actions = Object.fromEntries(clips.map(clip => [clip.name, mixer.clipAction(clip)]));
  const groups=Object.fromEntries(Object.entries(actions).map(([name,action])=>[name,[action]]));
  // Blend toward the actor's relaxed stance for shorter steps, including the arms.
  const shortStep = mixer.clipAction(actions.Idle.getClip().clone());
  const strides = [actions.Walk, actions.Run];
  groups.Walk=groups.Run=[...strides,shortStep];
  groups.Jump=[...groups.Walk,actions.Jump];
  const lids = [], face = [], materials = [], shoeTrim = [];
  model.traverse(node => {
    if (!node.isMesh) return;
    // The head supplies the shadow silhouette for the fine strands and eyelid margins.
    const fibreLayer = node.name === 'Combed_hair' || node.name === 'Layered_locks';
    node.castShadow = !fibreLayer && node.name !== 'Eyes' && node.name !== 'Eyelids';
    node.receiveShadow = true;
    node.frustumCulled = false;
    node.material = enrich(node.material, materials);
    if (node.material.name === 'Waxed cord and thread' || node.material.name === 'Burnished eyelets') {
      shoeTrim.push(node);
      node.castShadow = false;
    }
    if (node.morphTargetDictionary?.JawOpen!==undefined) face.push(node);
    if (node.morphTargetDictionary?.Blink !== undefined) lids.push(node);
  });

  const eyes=model.getObjectByName('Eyes');
  if (eyes) {
    // The iris map can track an interlocutor independently of the head and lids.
    eyes.material.map=eyes.material.map.clone();
  }

  for (const name of ['Interact', 'Jump']) {
    actions[name].setLoop(LoopOnce, 1);
    actions[name].clampWhenFinished = true;
  }

  const spine=model.getObjectByName('Spine');
  const carryJoints=[];
  for (const [side,sign] of [['Left',1],['Right',-1]]) {
    for (const [name,pitch,yaw,roll] of [['UpperArm',-.48,-sign*.16,-sign*.49],['Forearm',-.88,-sign*.23,-sign*.12]]) {
      const bone=model.getObjectByName(side+name);
      carryJoints.push({bone,base:bone.quaternion.clone(),pose:new Quaternion().setFromEuler(new Euler(pitch,yaw,roll))});
    }
  }
  const feet=groundFeet(model);
  const arms=['Left','Right'].map(side=>({...armForOar(model,side),knee:model.getObjectByName(side+'Shin')}));
  const hips=model.getObjectByName('Hips');
  const neck=model.getObjectByName('Neck');
  const offset = [...phase].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 67 / 67;
  actions.Idle.time = offset * actions.Idle.getClip().duration;
  actions.Idle.play();
  return {
    locks:model.getObjectByName('Layered_locks'),hair:model.getObjectByName('Combed_hair'),arms,bedPalms:actions.LieDown ? restPalms(model,arms) : null,carryJoints,carryBlend:0,model, mixer, actions, lids, face, eyes, spine, hips, materials, baseSpine:spine.quaternion.clone(), eyeAim:0, role:phase, cues:new Float32Array(4), head: model.getObjectByName('Head'), active: 'Idle',
    groups,strides,shortStep,feet,touch:touchRig(model,feet),actorHeight:height[phase],
    shoeTrim,hairPoint:new Vector3(),hairPrevious:null,hairClock:offset*6,hairYaw:0,
    blinkTime: offset * 2.9, blinkPeriod: 3.9 + offset, gaze: 0, gazePitch: 0, eyePitch: 0,
    neck, baseNeck: neck.quaternion.clone(),
    clock: offset * 31, seed: offset * Math.PI * 2, drift: new Float32Array(4), shift: 0, effortLean:0,
    hairVel: new Float32Array(3), hairGoals: new Float32Array(3),
    aimEuler: new Euler(), aimRotation: new Quaternion(), baseHead: model.getObjectByName('Head')?.quaternion.clone()
  };
}

export function Actor({source, handle, position}) {
  const rig = useMemo(() => createRig(source), [source]);
  useEffect(() => () => {
    rig.mixer.stopAllAction();
    rig.mixer.uncacheRoot(rig.model);
    const skeletons = new Set();
    rig.model.traverse(node => { if (node.isSkinnedMesh) skeletons.add(node.skeleton); });
    skeletons.forEach(skeleton => skeleton.dispose());
    rig.materials.forEach(material => material.dispose());
    rig.eyes?.material.map.dispose();
  }, [rig]);

  useFrame(({camera}, elapsed) => {
    const actor = handle.current;
    if (!actor?.visible) return;
    restoreTouch(rig.touch);
    const camDist = camera.position.distanceTo(rig.head.getWorldPosition(rig.hairPoint));
    for (const part of rig.shoeTrim) part.visible = camDist < 8;
    if (rig.hair) {
      rig.hair.visible = camDist < 8;
      if (rig.hair.visible) rig.hair.material.alphaTest = .34 + .58 * MathUtils.smoothstep(camDist, 5.8, 8);
    }
    if (rig.locks) {
      rig.locks.visible=camDist<12;
      rig.locks.morphTargetInfluences[3]=MathUtils.smoothstep(camDist,7.5,11.8);
    }
    const {modal, openingPaused} = useGame.getState();
    const dt = modal && (!['intro', 'sequence', 'departure', 'cinematic', 'complete','opening'].includes(modal) || modal==='opening' && openingPaused) ? 0 : Math.min(elapsed, .06);
    rig.clock += dt;
    const desired=actor.userData.clip || 'Idle';
    const phase=actor.userData.restPhase;
    const transferring=isRest(desired) && phase!==undefined && phase<1;
    const name=transferring ? (desired==='Sleep' ? 'LieDown' : 'SitDown') : desired;
    const action = rig.actions[name];
    const moving = isGait(name);
    const locomotion = rig.actions;
    const entering=rig.groups[name], leaving=rig.groups[rig.active];
    if (entering !== leaving) {
      const resting = isRest(name) || isRest(rig.active);
      const blendTime = resting ? .11 : name === 'Jump' ? .055 : rig.active === 'Jump' ? .095 : .16;
      if (name === 'Boat') {
        // Boarding places the actor on the bench this frame.
        rig.mixer.stopAllAction();
        action.reset().setEffectiveWeight(1).play();
      } else {
        for (const clip of leaving) if (!entering.includes(clip)) clip.fadeOut(blendTime);
        for (const clip of entering) if (!leaving.includes(clip)) clip.reset().setEffectiveWeight(1).fadeIn(blendTime).play();
      }
    }
    rig.active = name;
    const jump=name==='Jump';
    if (moving || jump) {
      const runBlend = actor.userData.runBlend ?? (name === 'Run' ? 1 : 0);
      // The last running step carries into toe release. Recover the same
      // distance-driven stride as soon as the landing leg takes the load.
      let strideWeight=1;
      if (jump) {
        const phase=actor.userData.jumpPhase || 0;
        const inFlight=MathUtils.smoothstep(phase,0,.20)*(1-MathUtils.smoothstep(phase,.78,1));
        strideWeight=MathUtils.smoothstep(actor.userData.pace || 0,.32,2.45)*(1-.94*inFlight);
        action.weight=1-strideWeight;
        action.timeScale=0;
        action.time=phase*action.getClip().duration;
      }
      const strideScale=actor.userData.strideScale ?? 1;
      rig.shortStep.weight=strideWeight*(1-strideScale);
      for (const gait of rig.strides) {
        gait.timeScale = 0;
        gait.time = (actor.userData.phase || 0) * gait.getClip().duration;
        // weight multiplies the action's own fade from an idle or jump.
        gait.weight = strideWeight*strideScale*(gait === locomotion.Run ? runBlend : 1 - runBlend);
      }
    } else if(transferring) {
      action.timeScale=0;
      action.time=phase*action.getClip().duration;
    } else if(name==='Boat') {
      action.timeScale=0;
      action.time=(actor.userData.rowPhase ?? .5)*action.getClip().duration;
    } else action.timeScale=1;
    if (rig.head) rig.head.quaternion.copy(rig.baseHead);
    rig.neck.quaternion.copy(rig.baseNeck);
    rig.spine.quaternion.copy(rig.baseSpine);
    rig.hips.position.x -= rig.shift;
    restoreRestPalms(rig.bedPalms);
    restoreLegPose(rig.feet);
    for(const joint of rig.carryJoints) joint.bone.quaternion.copy(joint.base);
    rig.mixer.update(dt);
    rig.carryBlend=MathUtils.damp(rig.carryBlend,actor.userData.carry && !modal ? 1 : 0,12,dt);
    for(const joint of rig.carryJoints) {
      joint.base.copy(joint.bone.quaternion);
      joint.bone.quaternion.slerp(joint.pose,rig.carryBlend);
    }
    rig.baseSpine.copy(rig.spine.quaternion);
    // A standing figure still breathes and shifts its weight; without it the
    // idle loop reads as a freeze between strides.
    const still = name === 'Idle' ? 1 : 0;
    const sway = Math.sin(rig.clock * .43 + rig.seed) * still, breath = Math.sin(rig.clock * 1.15 + rig.seed * 1.6) * still;
    rig.shift = sway * .003;
    rig.hips.position.x += rig.shift;
    const staged = modal === 'opening' || modal === 'departure' || modal === 'sequence' || modal === 'cinematic';
    const turning = !staged && (moving || still) ? actor.userData.turnRate || 0 : 0;
    // Shoulders lead the hips into the new heading. Faster changes of ground
    // velocity need more inward lean than a pivot on the spot.
    const shoulderLead = MathUtils.clamp(turning*.032,-.14,.14);
    const bank = moving ? MathUtils.clamp(turning*(actor.userData.pace || 0)*.014,-.135,.135) : 0;
    const stride = moving ? actor.userData.strideScale ?? 1 : 0;
    const sprint = actor.userData.runBlend || 0;
    const load = stride*(.042+.070*sprint) + (moving ? actor.userData.lean || 0 : 0);
    rig.effortLean = moving || still ? MathUtils.damp(rig.effortLean,load,11,dt) : 0;
    const armSwing = Math.cos((actor.userData.phase || 0)*2*Math.PI)*stride*(.043+.032*sprint);
    const pillow=desired==='Sleep' && actor.userData.restPillowRise
      ? MathUtils.clamp((actor.userData.restPillowRise-.10)*2.6,-.075,.085)*MathUtils.smoothstep(phase ?? 1,.87,.99) : 0;
    rig.aimRotation.setFromEuler(rig.aimEuler.set(rig.effortLean+breath*.008+pillow,
      shoulderLead+armSwing, sway*.018-bank));
    rig.spine.quaternion.multiply(rig.aimRotation);
    plantFeet(rig.feet,actor,staged ? '' : name,rig.actorHeight,dt);
    if(isRest(name)) {
      supportRestFeet(rig.feet,actor);
      supportBedPalm(rig.bedPalms,actor);
    }
    if(name==='Boat') {
      for(const [index,arm] of rig.arms.entries()) {
        const grip=actor.userData.rowLocks?.[index].grip;
        if(grip) holdOar(arm,actor,grip);
        else {
          const rest=arm.knee.getWorldPosition(arm.restPoint);
          rest.y+=.055;
          holdOar(arm,actor,rest);
        }
      }
    }
    if (rig.head) rig.baseHead.copy(rig.head.quaternion);
    rig.baseNeck.copy(rig.neck.quaternion);

    rig.blinkTime = (rig.blinkTime + dt) % rig.blinkPeriod;
    // Real lids snap shut and float open; some people blink in pairs.
    const bt = rig.blinkTime;
    let blink = 0;
    if (bt < .17) blink = bt < .06 ? (bt / .06) ** 1.3 : Math.cos((bt - .06) / .11 * Math.PI / 2) ** 1.4;
    else if (bt < .38 && rig.seed > 4.9) blink = Math.sin(Math.PI * (bt - .17) / .21) ** 1.8 * .55;
    const asleep = desired==='Sleep' ? MathUtils.smoothstep(phase ?? 1,.84,.97) : 0;
    for (const lid of rig.lids) lid.morphTargetInfluences[lid.morphTargetDictionary.Blink] = Math.max(blink, asleep);
    const speaking=expressionAt(rig.role,rig.cues);
    const watch = 1 - asleep;
    const yaw = (actor.userData.lookYaw || 0) * watch;
    const pitch = (actor.userData.lookPitch || 0) * watch;
    rig.gaze = MathUtils.damp(rig.gaze, yaw * .68, 5.2, dt);
    rig.gazePitch = MathUtils.damp(rig.gazePitch, pitch * .63, 4.7, dt);
    if (rig.eyes) {
      // The pupils acquire their target first; the slower head turn then catches up.
      const fixation = .0018 * Math.sin(Math.floor(rig.clock*.54)*2.7 + rig.seed) * watch;
      rig.eyeAim = MathUtils.damp(rig.eyeAim, .10*MathUtils.clamp(yaw-rig.gaze,-.34,.34) + fixation, 24, dt);
      rig.eyePitch = MathUtils.damp(rig.eyePitch, .40*MathUtils.clamp(pitch-rig.gazePitch,-.22,.22), 24, dt);
      rig.eyes.material.map.offset.set(-rig.eyeAim, rig.eyePitch);
    }
    // Idle faces are never perfectly still, but the drift has to stay below
    // the threshold of attention or the cast reads as twitchy instead of alive.
    const calm = speaking ? 0 : 1;
    rig.drift[1]=calm*.006*Math.sin(rig.clock*.63+rig.seed);
    rig.drift[2]=calm*.007*Math.sin(rig.clock*.91+rig.seed*1.7);
    rig.drift[3]=calm*.018*Math.sin(rig.clock*.09+rig.seed*3);
    // Keep the lips sealed through the quiet floor of the recorded cues.
    // The split lip seam and its inner lining must start opening together.
    const jaw = Math.max(actor.userData.snack?.jaw || 0, MathUtils.clamp((rig.cues[0] - .065) / .935, 0, 1));
    for (const mesh of rig.face) {
      for (let i=0;i<shapeNames.length;i++) {
        const key=mesh.morphTargetDictionary[shapeNames[i]];
        const target = i === 0 ? jaw : MathUtils.clamp(rig.cues[i] + rig.drift[i], 0, 1);
        mesh.morphTargetInfluences[key]=MathUtils.damp(mesh.morphTargetInfluences[key],target,24,dt);
      }
      if (mesh.name==='OralAperture') mesh.visible=mesh.morphTargetInfluences[mesh.morphTargetDictionary.JawOpen]>.0001;
    }
    if (rig.head) {
      // Share the turn between the neck and skull so the jaw travels with the throat.
      rig.aimRotation.setFromEuler(rig.aimEuler.set(-.34*rig.gazePitch,.40*rig.gaze,0));
      rig.neck.quaternion.multiply(rig.aimRotation);
      const nod = speaking ? 0 : Math.sin(rig.clock*.31+rig.seed*1.3)*.005, tilt = speaking ? 0 : Math.sin(rig.clock*.23+rig.seed)*.004;
      rig.aimRotation.setFromEuler(rig.aimEuler.set(-.66*rig.gazePitch+(speaking ? -.026*rig.cues[0] : 0)+nod, .60*rig.gaze, (speaking ? .016*rig.cues[3] : 0)+tilt));
      rig.head.quaternion.multiply(rig.aimRotation);
    }
    if(!isRest(name) && name!=='Boat' && !staged) poseTouch(rig.touch,actor,actor.userData.contact,actor.userData.heldProp,actor.userData.placement,actor.userData.snack);
    if(modal==='departure' && actor.userData.departureHand) poseTouch(rig.touch,actor,actor.userData.departureHand);
    const hair=rig.hair;
    if((hair?.visible || rig.locks?.visible) && hair?.morphTargetInfluences && dt>0) {
      const point=rig.head.getWorldPosition(rig.hairPoint);
      const last=rig.hairPrevious ??= point.clone();
      const dx=point.x-last.x,dz=point.z-last.z,yaw=actor.rotation.y;
      const continuous=Math.hypot(dx,dz)<.5;
      const localX=continuous ? (dx*Math.cos(yaw)-dz*Math.sin(yaw))/dt : 0;
      const localZ=continuous ? (dx*Math.sin(yaw)+dz*Math.cos(yaw))/dt : 0;
      const turn=continuous ? Math.sin(yaw-rig.hairYaw)/dt : 0;
      const surface=actor.userData.tideHeight ?? 0;
      const wet=MathUtils.smoothstep(surface-point.y,-.18,.12);
      const current=wet+.40*(1-wet)*MathUtils.smoothstep(surface,.28,1.05);
      rig.hairClock+=dt*(2.2+Math.min(4.5,Math.hypot(localX,localZ)));
      const wave=Math.sin(rig.hairClock),weights=hair.morphTargetInfluences;
      // Hair never lies fully dead against the skull: a slow root breeze keeps
      // Float, Sway and Trail breathing while the figure stands still.
      const ease=1-current;
      const breeze=.5+.5*Math.sin(rig.hairClock*.31+rig.seed);
      const goals=rig.hairGoals;
      goals[0]=MathUtils.clamp(current*(.74+.16*wave)+.09*Math.min(2,Math.abs(localZ))+ease*(.16+.14*breeze),0,1);
      goals[1]=MathUtils.clamp(-localX*.42-turn*.24+wave*(.1+current*.35)+ease*.17*Math.sin(rig.hairClock*.62+rig.seed*1.7),-1,1);
      goals[2]=MathUtils.clamp(-localZ*.34+current*.30*Math.cos(rig.hairClock*.73)+ease*.13*Math.sin(rig.hairClock*.47+rig.seed*2.3),-1,1);
      // Underdamped springs: locks swing through their goals and settle,
      // which damping alone can never express. Water weight stiffens them.
      const stiff=26-9*current, drag=5.4-1.6*current;
      for(let i=0;i<3;i++) {
        rig.hairVel[i]=rig.hairVel[i]*(1-Math.min(1,drag*dt))+(goals[i]-weights[i])*stiff*dt;
        weights[i]=MathUtils.clamp(weights[i]+rig.hairVel[i]*dt,-1,1);
        if(rig.locks?.visible)rig.locks.morphTargetInfluences[i]=weights[i]*(1-rig.locks.morphTargetInfluences[3]);
      }
      last.copy(point);rig.hairYaw=yaw;
    } else if(!hair?.visible) {rig.hairPrevious=null;rig.hairVel[0]=rig.hairVel[1]=rig.hairVel[2]=0;}
  });
  return <group ref={handle} position={position}><primitive object={rig.model} dispose={null}/></group>;
}
