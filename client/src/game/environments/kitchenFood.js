import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {touchPoint} from '../mechanics/handContact.js';
import {createFoodModels} from './foodModels.js';
import {responses} from './furnishings.js';

function metal(color,roughness,metalness=0) {return new T.MeshStandardMaterial({color,roughness,metalness});}

export function fitKitchenFood(dining,sampleHeight,fridge,tools) {
  const {groupAt,shape,block,round,ball,merge,objects,dryStorage}=tools;
  const models=createFoodModels(tools);
  const glaze=metal('#32766e',.22), milk=metal('#e3d6b4',.26), brass=metal('#bf9556',.33,.60);
  const liner=metal('#dce8d3',.37), enamel=metal('#93b8aa',.27,.18), steel=metal('#94a6a2',.29,.66);
  const gasket='#354747';
  function bevel(parent,x,y,z,w,h,d,r,material) {
    const rounded=new RoundedBoxGeometry(w,h,d,2,r);
    const geo=mergeVertices(rounded);
    rounded.dispose();
    return shape(geo,x,y,z,1,1,1,material,parent);
  }
  function hoop(parent,y,r,t,material) {
    const rim=shape(new T.TorusGeometry(r,t,8,56),0,y,0,1,1,1,material,parent);
    rim.rotation.x=Math.PI/2;
  }
  function registerFood(id,support,food,label,point,available=()=>true,from) {
    const slot={taken:false,food,point};
    const enabled=()=>!slot.taken && available();
    objects.addAction(id,support,{label:()=>label,contact:point,enabled,from,hold:.14,reach:1.04,
      onUse(){
        if(!enabled()) return null;
        slot.taken=true;
        return {food,sound:'cloth'};
      }});
    return slot;
  }

  // A rigid foot ring rests on the highest point of the woven tablecloth.
  const contacts=Array.from({length:12},(_,i)=>{
    const a=i*Math.PI/6;
    return sampleHeight(-.09+.055*Math.cos(a),.225+.055*Math.sin(a));
  });
  const bowl=groupAt(dining,-.09,Math.max(...contacts)-.006*.63,.225);
  bowl.name='Glazed orange bowl';
  const dish=groupAt(bowl);
  dish.scale.setScalar(.63);
  const bowlProfile=[[.001,.018],[.071,.018],[.079,.006],[.094,.006],[.101,.021],
    [.141,.034],[.183,.059],[.213,.095],[.234,.128],[.233,.135],[.225,.135],
    [.213,.112],[.180,.076],[.142,.051],[.090,.033],[.001,.030]];
  shape(new T.LatheGeometry(bowlProfile.map(([r,y])=>new T.Vector2(r,y)),64),0,0,0,1,1,1,glaze,dish);
  hoop(dish,.132,.231,.005,milk);hoop(dish,.114,.224,.0023,brass);hoop(dish,.025,.101,.003,milk);
  for(let i=0;i<28;i++) {
    const a=i*Math.PI/14;
    const stroke=ball(.208*Math.sin(a),.093,.208*Math.cos(a),.003,.012,.003,milk,dish);
    stroke.rotation.set(.20*Math.cos(a),a,-.52);
  }
  merge(dish);
  const oranges=[];
  const next=()=>oranges.find(slot=>!slot.taken);
  // A top fruit rests in the hollow between the three on the bowl floor.
  const positions=[[0,.128,.004],[-.046,.066,.038],[.047,.066,.036],[0,.066,-.048]];
  for(const [i,[x,y,z]] of positions.entries()) {
    const food=models.create('orange',bowl,x,y,z);
    food.node.rotation.y=i*.71;
    const yaw=food.node.rotation.y;
    const point=touchPoint(food.node,-Math.sin(yaw)*food.radius,.003,Math.cos(yaw)*food.radius);
    const slot=registerFood('orange-'+(i+1),dining,food,'Take an orange',point,()=>next()===slot);
    oranges.push(slot);
  }
  const rollPoint=out=>(next() || oranges[0]).point(out);
  Object.defineProperty(rollPoint,'node',{get:()=>(next() || oranges[0]).food.node});
  let rolling=null;
  objects.addAction('fruit-bowl',dining,{label:()=>responses.fruit[0][0],contact:rollPoint,
    enabled:()=>Boolean(next()),hold:.28,reach:1.15,onUse(){
      const slot=next();
      if(!slot) return null;
      if(!rolling || rolling.slot!==slot) rolling={slot,time:0,angle:slot.food.node.rotation.z};
      else rolling.time=0;
      return {hint:responses.fruit[0][1],sound:responses.fruit[0][2]};
    }});

  // A built-in two-bay refrigerator. Its insulated door slides across the
  // sealed freezer bay on recessed tracks, keeping the aisle and handle clear.
  fridge.name='Kitchen refrigerator';
  const fixed=groupAt(fridge), door=groupAt(fridge,-.305,0,-.317);
  door.name='Sliding refrigerator door';
  const w=1.28,left=-.609,right=.609;
  bevel(fixed,0,.103,0,1.18,.17,.64,.038,gasket);
  for(const x of [left,right]) bevel(fixed,x,1.105,0,.062,1.94,.70,.024,enamel);
  bevel(fixed,0,2.057,0,w,.09,.70,.032,enamel);
  bevel(fixed,0,.22,0,w,.18,.70,.04,enamel);
  block(0,1.15,.315,1.18,1.78,.07,liner,fixed);
  block(.009,1.16,0,.026,1.72,.58,liner,fixed);
  for(const y of [.40,.74,.975,1.235,1.61,1.94]) {
    block(-.30,y,0,.584,.016,.563,liner,fixed);
    block(-.30,y+.002,-.284,.584,.023,.012,steel,fixed);
    for(let i=0;i<6;i++) block(-.535+i*.086,y+.009,0,.004,.003,.535,'#b3c4bd',fixed);
  }
  // A bottle of milk and two preserve jars above the children's snack shelf.
  for(const [x,y,z,r,h,color,lid] of [[-.48,1.62,.02,.05,.22,'#ebe2c9','#697f70'],[-.29,1.62,.045,.061,.112,'#c67f42',brass],[-.15,1.62,.04,.051,.14,'#975a47',brass]]) {
    const lip=y+h;
    round(x,y+h*.50,z,r,h,r,color,fixed);
    round(x,lip+.008,z,r*.82,.017,r*.82,lid,fixed);
    block(x,y+h*.49,z-r*.96,r*1.20,h*.34,.004,milk,fixed);
  }
  for(const x of [-.50,-.22]) {
    bevel(fixed,x,.57,.005,.24,.19,.43,.022,'#b9cdc1');
    block(x,.59,-.212,.087,.012,.008,steel,fixed);
  }
  // Freezer face, ventilation slots and a mechanical temperature dial.
  bevel(fixed,.303,1.157,-.290,.576,1.70,.056,.026,enamel);
  for(let i=0;i<10;i++) block(-.46+i*.102,.222,-.349,.065,.012,.010,gasket,fixed);
  round(.411,1.80,-.325,.075,.018,.075,brass,fixed).rotation.x=Math.PI/2;
  round(.411,1.80,-.337,.061,.014,.061,milk,fixed).rotation.x=Math.PI/2;
  for(let i=0;i<8;i++) {
    const a=-1.18+i*.34;
    const mark=block(.411+Math.sin(a)*.047,1.80+Math.cos(a)*.047,-.348,.003,.011,.003,gasket,fixed);
    mark.rotation.z=-a;
  }
  block(.420,1.82,-.351,.006,.049,.005,'#964d37',fixed).rotation.z=-.42;
  for(const y of [.297,2.007]) block(0,y,-.324,1.19,.023,.068,steel,fixed);
  bevel(door,0,1.158,0,.604,1.718,.068,.032,enamel);
  // A continuous gasket around the sliding leaf and a vertical curved handle.
  for(const x of [-.283,.283]) block(x,1.16,.033,.020,1.674,.008,gasket,door);
  for(const y of [.325,1.991]) block(0,y,.033,.562,.015,.008,gasket,door);
  const handle=groupAt(door,-.227,1.06,-.07);
  for(const y of [-.096,.096]) bevel(handle,0,y,.012,.039,.027,.053,.009,brass);
  bevel(handle,0,0,-.014,.032,.235,.032,.012,steel);
  merge(handle);merge(door);merge(fixed);
  const handlePoint=touchPoint(handle,0,0,-.030);
  let travel=0, target=0;
  const ready=()=>travel===target;
  const inFront=from=>from.z<fridge.position.z-.40;
  objects.addAction('fridge-door',fridge,{label:()=>target ? 'Close the fridge' : 'Open the fridge',contact:handlePoint,
    enabled:ready,from:inFront,reach:1.05,hold:.20,onUse(){
      if(!ready()) return null;
      target=1-target;
      return target ? {hint:'Cool air rolls over the open shelf.',sound:'door-open'}
        : {hint:'The fridge door seals shut.',sound:'door-close'};
    }});
  const open=()=>ready() && target===1;
  const snacks=[
    ['apple','Take an apple',-.42,.983+.0375,-.222],
    ['pear','Take a pear',-.18,.983+.057,-.221],
    ['cheese','Take some cheese',-.36,.748+.014,-.217]
  ];
  for(const [name,label,x,y,z] of snacks) {
    const food=models.create(name,fridge,x,y,z);
    const grip=name==='cheese' ? touchPoint(food.node,.007,.002,-.024)
      : touchPoint(food.node,0,0,-food.radius*(name==='pear' ? .91 : 1));
    const at=grip(new T.Vector3()).sub(fridge.position);
    registerFood('fridge-'+name,fridge,food,label,grip,open,from=>{
      if(!inFront(from)) return false;
      // The hand must pass through the open bay, clear of the freezer panel and jamb.
      const depth=from.z-fridge.position.z;
      const weight=(-.35-at.z)/(depth-at.z);
      const entryX=T.MathUtils.lerp(at.x,from.x-fridge.position.x,weight);
      return entryX>-.586 && entryX<-.030;
    });
  }
  const low=fridge.localToWorld(new T.Vector3(-.634,.129,-.345));
  const high=fridge.localToWorld(new T.Vector3(.634,2.076,.346));
  dryStorage.push(new T.Box3(low,high));

  return {
    update(dt) {
      if(dt<=0) return;
      models.update(dt);
      if(!ready()) {
        const step=Math.min(Math.abs(travel-target),dt/.64);
        travel+=Math.sign(target-travel)*step;
        door.position.x=-.305+.609*T.MathUtils.smoothstep(travel,0,1);
      }
      if(rolling) {
        const {slot,angle}=rolling;
        rolling.time=Math.min(1,rolling.time+dt/.9);
        if(!slot.taken) slot.food.node.rotation.z=angle+.52*Math.sin(Math.PI*2*rolling.time)*Math.exp(-3.4*rolling.time);
        if(slot.taken || rolling.time===1) rolling=null;
      }
    },dispose:models.dispose
  };
}
