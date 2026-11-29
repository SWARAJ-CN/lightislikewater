import {AnimationClip, Euler, MathUtils, NumberKeyframeTrack, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack} from 'three';
import {armForOar, holdOar} from './oarGrip.js';
import {seatTransfer} from '../mechanics/restMotion.js';

const sides = [['Left',1],['Right',-1]];
const euler = new Euler();
const xyz = (x=0,y=0,z=0) => [x,y,z];

// Author the approach to the cushion in metres on the actual child's rig.
// Leg angles are sagittal angles relative to standing, so the knees can stay
// ahead of the hips as the pelvis tilts, and the soles can remain level.
export function restClips(model) {
  const joints=[];
  model.traverse(obj=>{if(obj.isBone) joints.push(obj);});
  const hips=model.getObjectByName('Hips');
  const bindHip=hips.position.clone(), bind=joints.map(joint=>joint.quaternion.clone());
  const headHeight=model.getObjectByName('Head').getWorldPosition(new Vector3()).y;
  const shorter=headHeight<1.1;
  const fingers=model.getObjectByName('Articulated_fingers');
  const seatedHip=headHeight*.082;
  const arms=sides.map(([side])=>armForOar(model,side));
  const wrist=new Vector3(), palm=new Quaternion(), pitchAxis=new Vector3(), tilt=new Quaternion();
  const torso=(hip,spine,chest,neck,head)=>({Hips:hip,Spine:spine,Chest:chest,Neck:neck,Head:head});

  function pose(y,torsoAngles,legs,armAngles,hands) {
    hips.position.set(bindHip.x,y,0);
    const angles={...torsoAngles};
    for(const [i,[side,sign]] of sides.entries()) {
      const [thigh,shin,foot,splay=.045]=legs[i];
      const [upper,elbow,roll]=armAngles[i];
      angles[side+'Thigh']=xyz(thigh-torsoAngles.Hips[0],sign*.035,-sign*splay);
      angles[side+'Shin']=xyz(shin);
      angles[side+'Foot']=xyz(foot-thigh-shin,sign*.025,sign*.04);
      angles[side+'Toe']=xyz();
      angles[side+'Clavicle']=xyz(.035*upper,0,-sign*.022);
      angles[side+'UpperArm']=xyz(upper,-sign*.075,-sign*roll);
      angles[side+'Forearm']=xyz(elbow,-sign*.10,-sign*.075);
      angles[side+'Hand']=xyz(.08,0,-sign*.04);
    }
    for(const bone of joints) bone.quaternion.setFromEuler(euler.set(...angles[bone.name], 'XYZ'));
    model.updateMatrixWorld(true);
    if(hands) for(let i=0;i<2;i++) {
      const arm=arms[i], target=hands[i];
      if(!target) continue;
      const [x,dy,z,heading=0,pitch=0] = target;
      wrist.set(x,dy,z);
      holdOar(arm,model,wrist);
      // Align the palm with the support after the elbow has found its bend.
      // The sculpted fingers point down and slightly out in bind pose.
      // Turn the back of the hand up before directing the fingertips along
      // the thigh or mattress. Wrist pitch alone leaves the palm on edge.
      const world=palm.setFromEuler(euler.set(0,heading-arm.outward*Math.PI/2,arm.outward*(shorter ? 1.26 : 1.30),'YXZ'));
      world.premultiply(tilt.setFromAxisAngle(pitchAxis.set(Math.cos(heading),0,-Math.sin(heading)),pitch));
      arm.hand.quaternion.copy(arm.lower.getWorldQuaternion(arm.parentRotation).invert()).multiply(world);
    }
    return {hips:hips.position.clone(), rotations:joints.map(b=>b.quaternion.clone())};
  }

  const relaxed=[[.04,-.22,.18],[.04,-.22,.18]];
  const stand=pose(bindHip.y,torso(xyz(),xyz(),xyz(-.01),xyz(),xyz()),[[0,.06,0],[0,.06,0]],relaxed);
  const gather=pose(bindHip.y-.067,torso(xyz(.045),xyz(.14),xyz(.095),xyz(-.11),xyz(-.03)),
    [[-.43,.75,0],[-.34,.68,-.025]],[[.055,-.55,.16],[.06,-.53,.15]]);
  // During transfer the root rises from the floor to the measured cushion.
  // Use the complementary pelvis drop so the surface cannot pull the child
  // vertically by a whole seat height at the end of the motion.
  function lowering(s) {
    return MathUtils.lerp(bindHip.y,seatedHip,seatTransfer(s));
  }
  const midway=pose(lowering(.46)+.012,torso(xyz(-.06),xyz(.21),xyz(.135),xyz(-.12),xyz(-.085)),
    [[-1.04,1.52,-.05],[-.97,1.45,-.03]],[[-.35,-.49,.26],[-.28,-.56,.29]]);
  const catchSeat=pose(seatedHip-.004,torso(xyz(-.07),xyz(.15),xyz(.085),xyz(-.08),xyz(-.04)),
    [[-1.52,1.58,-.11],[-1.49,1.71,-.07]],[[-.31,-.56,.25],[-.35,-.50,.24]],
    [[.184,.218,.195,-.04,.09],[-.184,.212,.175,.05,.09]]);
  function sitting(breath=0) {
    const reach=shorter ? .139 : .158;
    const lap=shorter ? .176 : .189;
    const arms=[[-.16,-.72,.39],[-.22,-.76,.40]];
    return pose(seatedHip,torso(xyz(-.055),xyz(.09),xyz(-.006+breath,.035,.016),xyz(-.025,-.018),xyz(.008,.024,-.015)),
      [[-1.55,1.52,-.065],[-1.53,1.59,-.09]],arms,
      [[.101,lap,reach,-.045,.065],[-.105,lap+.002,reach-.016,.055,.060]]);
  }
  const sit=sitting(), sitBreath=sitting(.015);
  // Free the hands from the lap before lifting a knee. The outside hand
  // takes weight first while the other moves back to the mattress.
  const releaseLap=pose(seatedHip+.006,torso(xyz(-.08,0,.012),xyz(.08),xyz(.01),xyz(.015),xyz(-.005)),
    [[-1.53,1.57,-.08],[-1.52,1.59,-.09]],[[-.3,-.65,.34],[-.25,-.60,.31]],
    [[.188,.234,.132,.18,.045],[-.189,.227,.125,-.18,.05]]);
  const braceArms=[[.12,-.44,.26],[.16,-.38,.30]];
  const braceHands=[[.201,.033,-.086,.19,-.08],[-.196,.034,-.096,-.23,-.06]];
  const brace=pose(seatedHip+.008,torso(xyz(-.38,.06,.15),xyz(-.17,.04,.18),xyz(.19,-.03,-.04),xyz(.09),xyz(.04,-.05)),
    [[-2.12,1.13,-.72],[-1.72,1.44,-.29]],braceArms,braceHands);
  const firstPush=pose(seatedHip+.018,torso(xyz(-.54,.05,.15),xyz(-.10,.05,.18),xyz(.20,-.04,-.05),xyz(.12),xyz(.07,.04)),
    [[-2.22,1.04,-.91],[-2.16,1.02,-.93]],braceArms,braceHands);
  const resetHand=pose(seatedHip+.007,torso(xyz(-.57,.035,.13),xyz(-.08,.035,.14),xyz(.19,-.02,-.03),xyz(.11),xyz(.052)),
    [[-2.20,.96,-.96],[-2.10,.99,-1.04]],braceArms,
    [[.218,.087,-.148,.23,-.03],[-.181,.034,-.105,-.18,-.05]]);
  const secondPush=pose(seatedHip+.004,torso(xyz(-.66,-.05,-.15),xyz(-.08,-.05,-.17),xyz(.21,.02,.04),xyz(.15),xyz(.07,-.045)),
    [[-2.17,.99,-1.01],[-2.14,.99,-1.04]],braceArms,
    [[.210,.034,-.162,.23,-.08],[-.196,.034,-.175,-.20,-.09]]);
  const shiftBack=pose(seatedHip+.014,torso(xyz(-.72,-.04,-.13),xyz(-.05,-.04,-.14),xyz(.19,.025,.04),xyz(.155),xyz(.058,.03)),
    [[-2.14,.88,-1.12],[-2.08,.90,-1.13]],braceArms,
    [[.21,.066,-.108,.19,-.11],[-.216,.074,-.19,-.22,-.06]]);
  const catchElbow=pose(seatedHip+.008,torso(xyz(-.74,.035,.042),xyz(.083),xyz(.171),xyz(.166),xyz(.061,-.045)),
    [[-2.11,.87,-1.08],[-2.01,.79,-1.12]],braceArms,
    [[.205,.122,-.108,.125,-.15],[-.189,.030,-.196,-.20,-.06]]);
  const elbow=pose(seatedHip+.017,torso(xyz(-1.01,0,-.065),xyz(.12),xyz(.19,.05,.04),xyz(.16),xyz(.06,-.07)),
    [[-2.01,.73,-1.11],[-1.93,.68,-1.07]],[[-.32,-.92,.4],[.05,-.63,.32]],
    [[.218,.244,-.108,-.03,-.12],[-.182,.035,-.20,-.18,-.025]]);
  const settle=pose(headHeight*(shorter ? .104 : .094),torso(xyz(-1.40,0,-.068),xyz(.08),xyz(.21,.045,.025),xyz(.127,.04),xyz(-.08,.16,-.04)),
    [[-1.88,.58,-1.17],[-1.84,.47,-1.25]],[[-.2,-1.17,.35],[-.06,-.5,.34]],
    [[.152,shorter ? .279 : .295,-.15,-.54,-.08],[-.178,.035,-.142,-.10,-.03]]);
  function sleeping(breath=0) {
    const hipHeight=headHeight*(shorter ? .103 : .092);
    return pose(hipHeight,torso(xyz(-1.515,0,-.055),xyz(.065),xyz((shorter ? .235 : .171)+breath,.028,.02),
      xyz(shorter ? .13 : .084,.035),xyz(-.19,.27,-.048)),
      [[-1.79,.51,-1.26],[-1.68,.28,-1.34]],[[-.18,-1.14,.29],[-.08,-.49,.33]],
      [[.110,shorter ? .242 : .254,-.186,-.96,-.04],[-.170,.030,-.111,-.10,.01]]);
  }
  const sleep=sleeping(), sleepBreath=sleeping(.012);

  function clip(name,keys) {
    const times=[],translations=[], rotations=joints.map(()=>[]);
    const q=new Quaternion(), p=new Vector3();
    // Ease into and out of each contact without overshooting the mattress.
    for(let i=0;i<keys.length-1;i++) {
      const [t0,a]=keys[i], [t1,b]=keys[i+1];
      for(let k=i===0 ? 0 : 1;k<=6;k++) {
        const u=k/6, w=MathUtils.smoothstep(u,0,1);
        times.push(MathUtils.lerp(t0,t1,u));
        p.lerpVectors(a.hips,b.hips,w).toArray(translations,translations.length);
        for(let j=0;j<joints.length;j++) q.slerpQuaternions(a.rotations[j],b.rotations[j],w).toArray(rotations[j],rotations[j].length);
      }
    }
    const curls = fingers ? sides.map(([side],i)=>{
      // A loaded palm opens. Fingers relax as the hand settles on the lap
      // or chest. These use the sculpted five-digit morphs from the GLB.
      const asleep=name==='Sleep', lying=name==='LieDown';
      const amounts=times.map(t=>lying ? (.05*(1-MathUtils.smoothstep(t,.26,.38))+
        (i === 0 ? .105 : .045)*MathUtils.smoothstep(t,.85,.99)) : asleep ? (i === 0 ? .105 : .045) : .045);
      return new NumberKeyframeTrack(fingers.name+'.morphTargetInfluences['+side+'Curl]',times,amounts);
    }) : [];
    return new AnimationClip(name,times.at(-1),[
      new VectorKeyframeTrack('Hips.position',times,translations),
      ...joints.map((joint,i)=>new QuaternionKeyframeTrack(joint.name+'.quaternion',times,rotations[i])),
      ...curls
    ]);
  }
  hips.position.copy(bindHip);
  joints.forEach((j,i)=>j.quaternion.copy(bind[i]));
  model.updateMatrixWorld(true);
  const sitKeys=[[0,stand],[.16,gather],[.46,midway],[.74,catchSeat],[1,sit]];
  const lieKeys=[...sitKeys.slice(0,-1).map(([t,p])=>[t*.32,p]),[.317,releaseLap],[.422,brace],[.49,firstPush],[.553,resetHand],[.615,secondPush],
    [.696,shiftBack],[.77,catchElbow],[.86,elbow],[.944,settle],[1,sleep]];
  return [clip('Sit',[[0,sit],[1.5,sitBreath],[3.8,sit]]),clip('Sleep',[[0,sleep],[2.2,sleepBreath],[5,sleep]]),
    clip('SitDown',sitKeys),clip('LieDown',lieKeys)];
}
