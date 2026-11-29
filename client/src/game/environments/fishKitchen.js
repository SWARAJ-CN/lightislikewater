import * as T from 'three';
import {touchPoint} from '../mechanics/handContact.js';

// Cross-cut kingfish has a dark skin band, two lobes of flesh and an exposed
// backbone. Vertex colours put the turmeric and toasted edges on the geometry.
function fishSlice(parent,x,y,z,{groupAt,ball,round,shape,merge}) {
  const slice=groupAt(parent,x,y,z),positions=[],colors=[],indices=[];
  const rings=[[.07,.037],[.44,.039],[.80,.035],[.96,.030],[1,.023],[.99,.006],[.89,0],[.04,.003]];
  const tones=['#d8a469','#c6884d','#bc6938','#70482d','#70715b','#42473e','#a76333','#be8044'].map(c=>new T.Color(c));
  const count=46;
  for(const [row,[r,h]] of rings.entries()) for(let k=0;k<count;k++) {
    const a=k*2*Math.PI/count, c=Math.cos(a),v=Math.sin(a);
    const notch=.68*Math.exp(-12*c*c)*Math.max(0,v);
    const grain=.04*Math.cos(3*a+.4)+.021*Math.cos(7*a+1.3);
    positions.push(r*(.098*c*(1+.15*v+grain)),h+.0013*r*Math.sin(a*4),r*.063*v*(1-notch+grain));
    const color=tones[row].clone().multiplyScalar(.91+.12*Math.sin(k*12.1+row*.7));
    colors.push(color.r,color.g,color.b);
    if(row<rings.length-1) {
      const n=row*count+k,b=row*count+(k+1)%count;
      indices.push(n,b,n+count,b,b+count,n+count);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  shape(geo,0,0,0,1,1,1,new T.MeshStandardMaterial({vertexColors:true,roughness:.72}),slice);
  round(0,.038,-.004,.011,.003,.008,'#ebd59e',slice);
  round(0,.040,-.004,.004,.001,.003,'#a77647',slice);
  // Rays of muscle around the backbone and charred masala caught in the cuts.
  for(const side of [-1,1]) for(let j=0;j<3;j++) {
    const x=.021+j*.020;
    const points=[new T.Vector3(side*(x-.009),.039,-.036),new T.Vector3(side*(x+.005),.039-j*.0007,-.017),new T.Vector3(side*(x+.009),.038,0),new T.Vector3(side*(x+.002),.038,.024)];
    shape(new T.TubeGeometry(new T.CatmullRomCurve3(points),7,.0015+j*.00025,5,false),0,0,0,1,1,1,j%2?'#693e28':'#edbd81',slice);
  }
  for(let k=0;k<28;k++) {
    const a=k*2.4,r=.25+.62*((k*.618)%1),xx=.098*Math.cos(a)*r,zz=.059*Math.sin(a)*r;
    const spice=ball(xx,.039-r*r*.0065,zz,.003+(k%3)*.002,.0018,.0018,k%3===0?'#583724':'#c58c53',slice);
    spice.rotation.y=.65*Math.sign(xx)*Math.sin(a)+k*.13;
  }
  merge(slice);
  return slice;
}

export function fitFishStove(tools) {
  const {furniture,block,ball,round,shape,groupAt,merge,objects,walnut,stone,gold}=tools;
  const stove=furniture(8.49,1.84,.80,1.16,false,.88);
  stove.name='Fish fry stove';
  stove.scale.z=.88;
  block(0,.44,0,.78,.82,1.28,'#596b64',stove);
  block(-.405,.46,0,.032,.59,1.14,'#34483f',stove);
  block(-.427,.46,-.08,.014,.37,.75,'#283531',stove);
  block(-.463,.747,-.08,.052,.032,.70,'#b9a17b',stove);
  block(0,.875,0,.84,.055,1.32,stone,stove);
  block(.14,.914,-.11,.46,.025,.50,'#292f31',stove);
  for(const off of [-.43,.43]) {
    const knob=round(-.414,.795,off,.044,.040,.044,'#c6aa7f',stove);
    knob.rotation.z=Math.PI/2;
  }
  const pan=groupAt(stove,.012,.92,-.13);
  round(0,.006,0,.162,.026,.162,'#803f21',pan);
  const wall=[[0,.011],[.153,.011],[.18,.020],[.207,.070],[.211,.082],[.202,.083],[.174,.039],[.151,.030],[0,.03]].map(([r,y])=>new T.Vector2(r,y));
  shape(new T.LatheGeometry(wall,36),0,0,0,1,1,1,'#313430',pan);
  round(0,.032,0,.167,.003,.167,new T.MeshStandardMaterial({color:'#70532a',roughness:.25,metalness:.11}),pan);
  block(.087,.084,-.202,.046,.023,.117,'#74786d',pan).rotation.y=-.28;
  block(.139,.097,-.331,.048,.038,.172,walnut,pan).rotation.y=-.28;
  for(const [x,z] of [[-.095,.042],[.101,.029],[.11,-.095],[-.042,-.108]]) {
    ball(x,.038,z,.026,.004,.009,'#52622b',pan).rotation.y=x*11;
  }
  merge(pan);
  const turningFish=fishSlice(pan,-.056,.034,.020,tools);
  const secondFish=fishSlice(pan,.067,.034,-.031,tools);
  secondFish.rotation.y=.32;

  // The blade and grip share their pivot, so the hand follows the utensil
  // while its blade slips under the near slice and rolls it back into the oil.
  const turner=groupAt(pan,turningFish.position.x,turningFish.position.y,turningFish.position.z);
  const blade=block(-.021,-.001,0,.091,.008,.067,'#939c91',turner);
  blade.rotation.z=-.07;
  for(const z of [-.018,0,.018]) block(-.024,.004,z,.052,.002,.004,'#515753',turner);
  block(-.122,.030,0,.146,.009,.015,'#a5aa9b',turner).rotation.z=-.35;
  block(-.254,.075,0,.16,.026,.034,'#6a4029',turner).rotation.z=-.26;
  for(const x of [-.212,-.294]) round(x,.088+(-x-.21)*.25,0,.005,.003,.005,'#d4ba84',turner);
  merge(turner);
  const grip=touchPoint(turner,-.273,.084,0);

  const bubbles=groupAt(pan);
  for(let i=0;i<11;i++) {
    const a=i*2.39996, r=.09+(i%4)*.018;
    ball(Math.sin(a)*r,.036,Math.cos(a)*r,.007,.003,.006,'#edd598',bubbles);
  }
  merge(bubbles);
  const tray=groupAt(stove,-.189,.91,.467);
  tray.name='Cool serving plate';
  round(0,.014,0,.174,.027,.168,'#d6c5a0',tray);
  round(0,.027,0,.158,.009,.151,'#eae1c3',tray);
  for(let i=0;i<3;i++) {
    const leaf=ball(.061+i*.020,.035,.064-i*.01,.025,.003,.009,'#5a6e39',tray);
    leaf.rotation.y=-.70+i*.35;
  }
  // A lime wedge and overlapping red-onion rings sit beside the garnish.
  const onion=new T.MeshStandardMaterial({color:'#c28c91',roughness:.55});
  for(let i=0;i<3;i++) {
    const ring=shape(new T.TorusGeometry(.024+i*.002,.0028,6,22),.084+i*.009,.037+i*.002,.071-i*.014,1,1,.90,onion,tray);
    ring.rotation.x=Math.PI/2;
  }
  ball(.070,.038,.105,.032,.017,.018,'#78913f',tray);
  ball(.071,.047,.104,.029,.009,.015,'#bec577',tray);
  merge(tray);
  const servings=[];
  for(const [x,z,yaw] of [[-.050,.038,-.43],[.042,-.044,-.26]]) {
    const piece=fishSlice(tray,x,.035,z,tools);
    piece.rotation.y=yaw;
    servings.push(piece);
  }
  const pick=out=>{const piece=servings[0];return piece ? piece.localToWorld(out.set(-.047,.035,.024)) : tray.getWorldPosition(out);};
  Object.defineProperty(pick,'node',{get:()=>servings[0] || tray});
  objects.addAction('serve-fish',stove,{
    label:()=> 'Taste the fish fry', contact:pick,reach:1.14,hold:.35,
    enabled:()=>servings.length>0,
    onUse:()=>{
      const fillet=servings.shift();
      return {hint:'A crisp piece from the serving plate.',sound:'china',food:{
        node:fillet,name:'fish fry',radius:.078,bites:2,
        onBite(bite,total){fillet.scale.setScalar(Math.max(.12,1-bite/total));}
      }};
    }
  });

  // A hand press bolts to the cool edge of the counter. Its beak overhangs
  // the serving plate, keeping the children's hands away from the hot hob.
  const press=groupAt(stove,-.228,.911,.290);
  round(0,.016,0,.065,.028,.053,'#59685b',press);
  round(.013,.105,0,.019,.176,.019,'#616654',press);
  block(.021,.170,.061,.038,.017,.143,'#6b7563',press);
  ball(0,.161,.116,.060,.028,.056,'#a2ab88',press);
  block(0,.150,.173,.018,.013,.037,'#a2ab88',press).rotation.x=.18;
  ball(0,.177,.116,.043,.027,.040,'#749137',press);
  ball(0,.195,.116,.038,.011,.036,'#c5cc76',press);
  block(.056,.202,.116,.022,.060,.022,'#6b7563',press);
  const lever=groupAt(press,.055,.218,.116);
  round(0,0,0,.016,.040,.016,gold,lever).rotation.x=Math.PI/2;
  const arm=block(-.108,.023,0,.216,.014,.019,'#a9b296',lever);
  arm.rotation.z=-.16;
  ball(-.057,-.003,0,.040,.014,.039,'#8b977d',lever);
  block(-.205,.041,0,.067,.028,.032,walnut,lever).rotation.z=-.16;
  merge(lever);merge(press);
  const drips=Array.from({length:3},(_,i)=>{
    const bead=ball(0,.145,.189,.004,.008,.004,'#d9c77c',press);
    bead.visible=false;
    return bead;
  });
  let squeeze=0,atStove=false;
  objects.addAction('season-fish',stove,{
    label:()=> 'Help Mother squeeze the lime',reach:1.08,hold:.73,
    contact:touchPoint(lever,-.210,.057,0),
    enabled:()=>atStove && squeeze===0 && servings.length>0,
    onUse(){squeeze=.0001;return {hint:'Drops of lime fall onto the fish fry.',sound:'lime-press'};}
  });
  function updatePress(dt) {
    if(!squeeze) return;
    squeeze+=dt;
    const down=T.MathUtils.smoothstep(squeeze,0,.27)*(1-T.MathUtils.smoothstep(squeeze,.62,1.0));
    lever.rotation.z=.40*down;
    drips.forEach((bead,i)=>{
      const age=squeeze-.19-i*.115;
      bead.visible=age>=0 && age<.32;
      if(bead.visible) {
        bead.position.y=.143-.097*(age/.32)**2;
        bead.position.z=.186+.050*age/.32;
      }
    });
    if(squeeze>=1) squeeze=0;
  }

  const toCook=[turningFish,secondFish], home=new T.Vector3(), toPlate=new T.Vector3();
  let piece=toCook.shift(), time=0,elapsed=0,orientation=0,pulse=0,mode='fry';
  home.copy(piece.position);
  // Work in pan coordinates. The actual slice on the blade becomes the plated
  // serving, including the final slice if the family has eaten everything.
  pan.worldToLocal(tray.localToWorld(toPlate.set(-.040,.035,.026)));
  function park(dt) {
    if(piece) {
      piece.position.lerp(home,1-Math.exp(-14*dt));
      piece.rotation.x=T.MathUtils.damp(piece.rotation.x,0,11,dt);
    }
    turner.position.lerp(home,1-Math.exp(-13*dt));
    turner.rotation.z=T.MathUtils.damp(turner.rotation.z,0,12,dt);
    turner.rotation.x=T.MathUtils.damp(turner.rotation.x,0,12,dt);
  }
  return {stove,grip,turner,turningFish,get hasWork(){return Boolean(piece) || mode==='return';},update(dt,working) {
    if(dt<=0) return false;
    atStove=working;
    updatePress(dt);
    if(!piece && mode!=='return') {
      if(turner.position.distanceToSquared(home)>.000001) park(dt);
      return false;
    }
    if(!working) {
      if(time || mode!=='fry') {mode='fry';time=0;orientation=0;}
      park(dt);return false;
    }
    elapsed+=dt;time+=dt;pulse+=dt;
    if(mode==='fry') {
      const t=Math.min(1,time/2.65), arc=T.MathUtils.smoothstep(t,.34,.74),lift=Math.sin(arc*Math.PI);
      turner.position.set(home.x-.009+.023*Math.sin(t*Math.PI*2),.044+lift*.074,home.z+.01*Math.cos(t*Math.PI*2));
      turner.rotation.z=-.18*lift;
      turner.rotation.x=.68*Math.sin(arc*Math.PI*2);
      piece.rotation.x=orientation+arc*Math.PI;
      piece.position.y=home.y+lift*.13+.019*(1-Math.cos(piece.rotation.x));
      if(t===1) {
        orientation=(orientation+Math.PI)%(Math.PI*2);
        time=0;
        if(servings.length===0) mode='plate';
      }
    } else {
      const serving=mode==='plate';
      const t=Math.min(1,time/(serving?1.34:.92)), f=T.MathUtils.smoothstep(t,0,1);
      const offset=serving?f:1-f;
      turner.position.lerpVectors(home,toPlate,offset);
      turner.position.y+=.01+.14*Math.sin(Math.PI*f);
      if(serving) {
        piece.position.copy(turner.position);
        piece.rotation.x=orientation*(1-f);
        piece.position.y+=.019*(1-Math.cos(piece.rotation.x));
      }
      if(t===1) {
        time=0;
        if(serving) {
          tray.attach(piece);
          piece.position.set(-.040,.035,.026);piece.rotation.set(0,-.43,0);
          servings.push(piece);
          piece=toCook.shift();
          if(piece) home.copy(piece.position);
          mode='return';
        } else {orientation=0;mode='fry';}
      }
    }
    bubbles.scale.y=.64+.36*Math.sin(elapsed*21);
    if(pulse<1.42 || !piece) return false;
    pulse=0;
    return true;
  }};
}
