import {MathUtils, Quaternion, Raycaster, Vector3} from 'three';

const prompts={
  orange:'Eat the orange', apple:'Eat the apple', pear:'Eat the pear',
  cheese:'Eat the cheese', 'fish fry':'Eat the fish fry'
};

// Find a point on the current edible surface. A bitten orange exposes its
// flesh below the old rind, and a piece of fish gets smaller after a bite.
function surface(node,axis,mesh=node) {
  const origin=node.localToWorld(axis.clone().multiplyScalar(.5));
  const toward=node.getWorldPosition(new Vector3()).sub(origin).normalize();
  node.updateWorldMatrix(true,true);
  const hit=new Raycaster(origin,toward,0,1).intersectObject(mesh,true).find(h=>h.object.visible && h.object.parent.visible);
  if(hit) return node.worldToLocal(hit.point);
  // The last crescent of cheese can lie entirely to one side of the centre ray.
  const nearest=new Vector3(), point=new Vector3(), offset=new Vector3();
  let score=Infinity;
  mesh.traverseVisible(part=>{
    const vertices=part.geometry?.attributes.position;
    if(!vertices) return;
    for(let i=0;i<vertices.count;i++){
      part.getVertexPosition(i,point);
      node.worldToLocal(part.localToWorld(point));
      const along=point.dot(axis);
      const d=offset.copy(point).addScaledVector(axis,-along).length()-.12*along;
      if(d<score){score=d;nearest.copy(point);}
    }
  });
  return nearest;
}

function sampleServing(snack) {
  const {node}=snack.food;
  // Exclude the stem and leaf when selecting an edible contact.
  const body=snack.food.biteSurface || node.children.find(child=>child.isMesh);
  const fruit=['orange','pear','apple'].includes(snack.food.name);
  const flesh=fruit && body ? body : node;
  snack.biteLocal=surface(node,snack.axis,flesh);
  snack.gripLocal=surface(node,snack.supportAxis,flesh);
}

// A serving stays in the apartment hierarchy so the apartment owns its resources.
export function takeFood(actor,food,contact,root) {
  const center=food.node.getWorldPosition(new Vector3());
  root.attach(food.node);
  const axis=food.name==='cheese' ? new Vector3(-1,0,0) : food.name==='fish fry' ? new Vector3(0,0,-1) : new Vector3(0,1,0);
  const rotation=actor.getWorldQuaternion(new Quaternion()).invert().multiply(food.node.getWorldQuaternion(new Quaternion()));
  const snack={
    axis,supportAxis:new Vector3(contact.side===0 ? .36 : -.36,-1,.14).normalize(),
    rotation, eatingAngle:new Quaternion().setFromUnitVectors(axis,new Vector3(0,0,-1)),
    orientation:new Quaternion(),parentRotation:new Quaternion(),biteOffset:new Vector3(),
    food,side:contact.side,start:actor.worldToLocal(center.clone()), center,
    fromGrip:actor.worldToLocal(contact.point.clone()).sub(actor.worldToLocal(center.clone())),
    grip:new Vector3(),mouth:new Vector3(),point:new Vector3(),peelPoint:new Vector3(),
    phase:'pickup',time:0,lift:0,weight:1,jaw:0,count:0,atLips:false
  };
  sampleServing(snack);
  actor.userData.snack=snack;
  return snack;
}

export function eatPrompt(snack) {
  return snack.phase==='carry' ? prompts[snack.food.name] : '';
}

export function startEating(snack) {
  if(snack.phase!=='carry') return;
  snack.phase=snack.food.onPrepare && !snack.prepared ? 'peel' : 'raise';snack.time=0;snack.atLips=false;
}

// The animation solver reports contact with the animated lip seam. A clock
// alone cannot consume a serving if the hand is still travelling to the face.
export function advanceEating(snack,dt) {
  snack.time+=dt;
  const t=snack.time, phase=snack.phase;
  if(phase==='pickup' && t>=.44) snack.phase='carry';
  if(phase==='peel') {
    if(snack.peelTouch && !snack.prepared) {
      snack.food.onPrepare();sampleServing(snack);
      snack.prepared=true;snack.time=0;
    } else if(snack.prepared && t>.50) {
      snack.phase='raise';snack.time=0;
    } else if(!snack.prepared && t>1.5) {
      snack.phase='carry';snack.time=0;
    }
  }
  if(phase==='raise') {
    snack.lift=MathUtils.smoothstep(t,0,.49);
    snack.jaw=.79*MathUtils.smoothstep(t,.20,.45);
    if(snack.lift===1 && snack.atLips) {
      snack.count++;
      snack.putAway=snack.food.onBite?.(snack.count,snack.food.bites)==='rind';
      snack.phase='chew';snack.time=0;
      if(snack.count===snack.food.bites) snack.food.node.visible=snack.putAway;
      else sampleServing(snack);
      return 'bite';
    }
    if(t>1.5) {snack.phase='lower';snack.time=0;}
  }
  if(phase==='chew' || phase==='lower') {
    snack.lift=1-MathUtils.smoothstep(t,.05,.48);
    snack.jaw=phase==='chew' ? .46*(.5+.5*Math.cos(t*23))*(1-MathUtils.smoothstep(t,.62,.87)) : 0;
    if(snack.count===snack.food.bites) {
      snack.weight=1-MathUtils.smoothstep(t,snack.putAway ? .70 : .22,snack.putAway ? .88 : .69);
      if(snack.putAway && t>=.70) snack.food.node.visible=false;
    }
    if(t>.89) {
      if(snack.count===snack.food.bites) return 'finished';
      snack.phase=phase==='lower' ? 'carry' : 'raise';
      snack.time=0;snack.atLips=false;
    }
  }
}
