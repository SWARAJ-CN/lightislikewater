import {MathUtils,Vector3} from 'three';

const clamp=MathUtils.clamp;
const driveEnd=.48;
const lockHeight=.47, hullDraft=.085, bladeLength=1.04;

function bladeDepth(phase,effort) {
  const entry=MathUtils.smoothstep(phase,0,.09);
  const exit=1-MathUtils.smoothstep(phase,.39,.52);
  return entry*exit*MathUtils.smoothstep(Math.abs(effort),0,.11);
}
const bladePitch=depth=>.045+.62*depth;

function purchase(phase,effort) {
  const tipBelowWater=bladeLength*Math.sin(bladePitch(bladeDepth(phase,effort)))-lockHeight+hullDraft;
  return MathUtils.smoothstep(tipBelowWater,0,.12);
}
export const rowerSeat=.28;
export const passengerSeat=-.62;
export const seatHeight=.19;

export function rowingState() {
  return {phase:0,cycling:false,port:0,starboard:0,speed:0,yawRate:0,heading:Math.PI};
}

// A sculling pair can pull together, back water together, or oppose one another to turn.
export function advanceRowing(row,forward,steer,dt,depth) {
  const port=clamp(forward-steer,-1,1),starboard=clamp(forward+steer,-1,1);
  const effort=Math.max(Math.abs(port),Math.abs(starboard));
  const wet=MathUtils.smoothstep(depth,.035,.20);
  let distance=0;
  const steps=Math.max(1,Math.ceil(dt*120)), h=dt/steps;
  for(let i=0;i<steps;i++) {
    if(effort>.06) row.cycling=true;
    row.port=MathUtils.damp(row.port,port,11,h);
    row.starboard=MathUtils.damp(row.starboard,starboard,11,h);
    if(row.cycling) {
      row.phase+=h*(.59+.21*effort);
      if(row.phase>=1) {
        row.phase%=1;
        if(effort<=.06) {row.phase=0;row.cycling=false;}
      }
    }
    const drive=row.cycling && row.phase<driveEnd ? Math.sin(Math.PI*row.phase/driveEnd) : 0;
    const portPull=row.port*purchase(row.phase,row.port);
    const starboardPull=row.starboard*purchase(row.phase,row.starboard);
    const thrust=(portPull+starboardPull)*.5*drive*7.8*wet;
    row.speed+=(thrust-row.speed*(.59+.30*Math.abs(row.speed)+3*(1-wet)))*h;
    const torque=(portPull-starboardPull)*drive*9.4*wet;
    row.yawRate+=(torque-row.yawRate*6.6)*h;
    row.heading+=row.yawRate*h;
    distance+=row.speed*h;
  }
  return distance;
}

export function makeRowlocks() {
  return [-1,1].map(side=>({side,grip:new Vector3(),tip:new Vector3(),wet:false}));
}

export function poseOar(oar,lock,row,aboard) {
  const side=lock.side, effort=side<0 ? row.port : row.starboard;
  if(aboard) {
    oar.position.set(side*.49,lockHeight,.205);
    const drive=row.phase<driveEnd;
    const fraction=drive ? row.phase/driveEnd : (row.phase-driveEnd)/(1-driveEnd);
    const sweep=.46*Math.cos(Math.PI*fraction)*(drive ? 1 : -1)*effort;
    const dipped=bladeDepth(row.phase,effort);
    oar.rotation.set(bladePitch(dipped),Math.atan2(side*Math.cos(sweep),Math.sin(sweep)),side*(1-dipped)*1.40,'YXZ');
  } else {
    oar.position.set(side*.31,.36,.04);
    oar.rotation.set(.035,side*.07,Math.PI/2,'YXZ');
    lock.wet=false;
  }
  oar.updateWorldMatrix(true,false);
  lock.grip.set(0,0,-.39).applyMatrix4(oar.matrixWorld);
  lock.tip.set(0,0,bladeLength).applyMatrix4(oar.matrixWorld);
}
