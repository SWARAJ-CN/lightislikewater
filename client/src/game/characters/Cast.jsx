import React, { useEffect, useMemo } from 'react';
import { AnimationMixer, Euler, LoopOnce, MathUtils, Quaternion, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { useFrame } from '@react-three/fiber';
import {expressionAt} from '../audio/dialogue.js';
import { useGame } from '../../store/game.js';

import {armForOar,holdOar} from './oarGrip.js';

const shapeNames=['JawOpen','LipRound','LipWide','BrowLift'];
const isGait = name => name === 'Walk' || name === 'Run';

function createRig(source) {
  const model = clone(source.scene);
  const mixer = new AnimationMixer(model);
  const actions = Object.fromEntries(source.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  const lids = [], face = [];
  model.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.frustumCulled = false;
    if (node.morphTargetDictionary?.JawOpen!==undefined) face.push(node);
    if (node.morphTargetDictionary?.Blink !== undefined) lids.push(node);
  });

  const eyes=model.getObjectByName('Eyes');
  if (eyes) {
    // The iris map can track an interlocutor independently of the head and lids.
    eyes.material=eyes.material.clone();
    eyes.material.map=eyes.material.map.clone();
  }

  for (const name of ['Interact', 'Jump']) {
    actions[name].setLoop(LoopOnce, 1);
    actions[name].clampWhenFinished = true;
  }

  const spine=model.getObjectByName('Spine');
  const impactJoints=[];
  for (const side of ['Left','Right']) {
    for (const [part,bend] of [['Thigh',-.18],['Shin',.36],['Foot',-.18]]) {
      const bone=model.getObjectByName(side+part);
      impactJoints.push({bone,bend,base:bone.quaternion.clone()});
    }
  }
  const carryJoints=[];
  for (const [side,sign] of [['Left',1],['Right',-1]]) {
    for (const [name,pitch,yaw,roll] of [['UpperArm',-.48,-sign*.16,-sign*.49],['Forearm',-.88,-sign*.23,-sign*.12]]) {
      const bone=model.getObjectByName(side+name);
      carryJoints.push({bone,base:bone.quaternion.clone(),pose:new Quaternion().setFromEuler(new Euler(pitch,yaw,roll))});
    }
  }
  const hips=model.getObjectByName('Hips');
  const phase = source.scene.children.find(node => node.isSkinnedMesh)?.name || '';
  const offset = [...phase].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 67 / 67;
  actions.Idle.time = offset * actions.Idle.getClip().duration;
  actions.Idle.play();
  return {
    hair:model.getObjectByName('Combed_hair'),arms:['Left','Right'].map(side=>({...armForOar(model,side),knee:model.getObjectByName(side+'Shin')})),carryJoints,carryBlend:0,model, mixer, actions, lids, face, eyes, spine, hips, baseHeight:hips.position.y, impactJoints, baseSpine:spine.quaternion.clone(), eyeAim:0, role:phase, cues:new Float32Array(4), head: model.getObjectByName('Head'), active: 'Idle',
    hairPoint:new Vector3(),hairPrevious:null,hairClock:offset*6,hairYaw:0,
    blinkTime: offset * 2.9, blinkPeriod: 3.9 + offset, gaze: 0,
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
    if (rig.eyes) {rig.eyes.material.map.dispose();rig.eyes.material.dispose();}
  }, [rig]);

  useFrame(({camera}, elapsed) => {
    const actor = handle.current;
    if (!actor?.visible) return;
    if(rig.hair) rig.hair.visible=camera.position.distanceToSquared(actor.position)<27;
    const {modal, openingPaused} = useGame.getState();
    const dt = modal && (!['intro', 'sequence', 'cinematic', 'complete','opening'].includes(modal) || modal==='opening' && openingPaused) ? 0 : Math.min(elapsed, .06);
    const name = actor.userData.clip || 'Idle';
    const action = rig.actions[name];
    if (rig.active !== name) {
      const previous = rig.actions[rig.active];
      const gaitPhase = previous.time / previous.getClip().duration;
      // Boarding snaps the root to a bench. End every fading land action
      // in the same frame so a trailing stride cannot swing through the hull.
      if (name==='Boat') rig.mixer.stopAllAction();
      action.reset();
      if (isGait(rig.active) && isGait(name)) action.time = gaitPhase * action.getClip().duration;
      action.play();
      if(name!=='Boat') action.crossFadeFrom(previous, .16, false);
      rig.active = name;
    }
    if (isGait(name)) {
      for (const gait of ['Walk','Run']) {
        rig.actions[gait].timeScale=0;
        rig.actions[gait].time=(actor.userData.phase || 0)*rig.actions[gait].getClip().duration;
      }
    } else if(name==='Boat') {
      action.timeScale=0;
      action.time=(actor.userData.rowPhase ?? .5)*action.getClip().duration;
    } else if (name==='Jump') {
      action.timeScale=0;
      action.time=(actor.userData.jumpPhase || 0)*action.getClip().duration;
    } else action.timeScale=1;
    if (rig.head) rig.head.quaternion.copy(rig.baseHead);
    for (const joint of rig.impactJoints) joint.bone.quaternion.copy(joint.base);
    rig.hips.position.y=rig.baseHeight;
    rig.spine.quaternion.copy(rig.baseSpine);
    for(const joint of rig.carryJoints) joint.bone.quaternion.copy(joint.base);
    rig.mixer.update(dt);
    rig.carryBlend=MathUtils.damp(rig.carryBlend,actor.userData.carry && !modal ? 1 : 0,12,dt);
    for(const joint of rig.carryJoints) {
      joint.base.copy(joint.bone.quaternion);
      joint.bone.quaternion.slerp(joint.pose,rig.carryBlend);
    }
    rig.baseSpine.copy(rig.spine.quaternion);
    const moving=isGait(name);
    const landing=name==='Boat' ? 0 : actor.userData.landing || 0;
    actor.userData.landing=landing*Math.exp(-dt*9);
    const compression=name==='Boat' ? 0 : Math.max(actor.userData.crouch || 0,landing);
    rig.baseHeight=rig.hips.position.y;
    rig.hips.position.y-=.014*compression;
    for (const joint of rig.impactJoints) {
      joint.base.copy(joint.bone.quaternion);
      if (compression>.001) joint.bone.rotateX(compression*joint.bend);
    }
    rig.aimRotation.setFromEuler(rig.aimEuler.set((moving ? actor.userData.lean || 0 : 0)+landing*.14,
      0,moving ? MathUtils.clamp(-(actor.userData.turnRate || 0)*.013,-.075,.075) : 0));
    rig.spine.quaternion.multiply(rig.aimRotation);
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

    rig.blinkTime = (rig.blinkTime + dt) % rig.blinkPeriod;
    const blink = rig.blinkTime < .16 ? Math.sin(Math.PI * rig.blinkTime / .16) ** 1.5 : 0;
    for (const lid of rig.lids) lid.morphTargetInfluences[lid.morphTargetDictionary.Blink] = blink;
    const speaking=expressionAt(rig.role,rig.cues);
    if (rig.eyes) {
      const glance=(actor.userData.lookYaw || 0)*.038+.0033*Math.sin(Math.floor(rig.blinkTime*1.25)*4.7);
      rig.eyeAim=MathUtils.damp(rig.eyeAim,glance,18,dt);
      rig.eyes.material.map.offset.x=-rig.eyeAim;
    }
    for (const mesh of rig.face) {
      for (let i=0;i<shapeNames.length;i++) {
        const key=mesh.morphTargetDictionary[shapeNames[i]];
        mesh.morphTargetInfluences[key]=MathUtils.damp(mesh.morphTargetInfluences[key],rig.cues[i],24,dt);
      }
      if (mesh.name==='OralAperture') mesh.visible=mesh.morphTargetInfluences[0]>.065;
    }
    if (rig.head) {
      rig.gaze = MathUtils.damp(rig.gaze, actor.userData.lookYaw || 0, 3, dt);
      rig.aimRotation.setFromEuler(rig.aimEuler.set(speaking ? -.026*rig.cues[0] : 0, rig.gaze, speaking ? .016*rig.cues[3] : 0));
      rig.head.quaternion.multiply(rig.aimRotation);
    }
    const hair=rig.hair;
    if(hair?.visible && hair.morphTargetInfluences && dt>0) {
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
      rig.hairClock+=dt*(1.7+Math.min(3,Math.hypot(localX,localZ)));
      const wave=Math.sin(rig.hairClock),weights=hair.morphTargetInfluences;
      const damping=7-current*3.5;
      weights[0]=MathUtils.damp(weights[0],current*(.74+.16*wave)+.09*Math.min(2,Math.abs(localZ)),damping,dt);
      weights[1]=MathUtils.damp(weights[1],MathUtils.clamp(-localX*.23-turn*.13+wave*(.07+current*.35),-1,1),damping,dt);
      weights[2]=MathUtils.damp(weights[2],MathUtils.clamp(-localZ*.26+current*.30*Math.cos(rig.hairClock*.73),-1,1),damping,dt);
      last.copy(point);rig.hairYaw=yaw;
    } else if(!hair?.visible) rig.hairPrevious=null;
  });
  return <group ref={handle} position={position}><primitive object={rig.model} dispose={null}/></group>;
}
