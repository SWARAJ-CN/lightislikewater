import {CanvasTexture, CubicBezierCurve3, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TubeGeometry, Vector3} from 'three';
import {asset} from '../../services/assets.js';
import {touchPoint} from '../mechanics/handContact.js';
import {intersectBoxes} from '../mechanics/footprint.js';
import {createTelevisionAudio} from '../audio/tvAudio.js';
import {paintProgramme, tvChannels} from './tvProgrammes.js';

export function fitTelevision({furniture, groupAt, block, ball, round, merge, objects, walnut}) {
  const cabinet = furniture(1.68,4.86,2.02,.55,false,.785);
  cabinet.name = 'Television console';
  const wood = '#543e32', graphite = '#22252a', rubber = '#36383c', brass = '#b49b70';
  const aluminium = new MeshStandardMaterial({color:'#555752',metalness:.66,roughness:.38});
  for (const x of [-.87,.87]) for (const z of [-.16,.16]) block(x,.12,z,.08,.23,.08,wood,cabinet);
  block(0,.25,0,1.99,.095,.50,walnut,cabinet);
  block(0,.743,0,2.02,.085,.55,walnut,cabinet);
  block(0,.49,.20,1.93,.43,.05,wood,cabinet);
  for (const x of [-.955,.21,.955]) block(x,.48,0,.064,.46,.50,walnut,cabinet);
  block(.58,.495,-.199,.695,.405,.025,'#352923',cabinet);
  for (let i=0;i<16;i++) block(.258+i*.043,.492,-.215,.031,.416,.022,wood,cabinet);
  const jackets=['#535e55','#987762','#555b6c','#a49574','#795e59'];
  for (let i=0;i<10;i++) {
    const h=.23+(i%3)*.033;
    block(-.85+i*.064,.297+h/2,-.05,.054,h,.24,jackets[i%5],cabinet);
    block(-.85+i*.064,.339,-.172,.045,.013,.006,brass,cabinet);
  }
  for (const x of [-.14,.105]) for (const z of [-.12,.074]) round(x,.301,z,.012,.008,.012,rubber,cabinet);
  block(-.017,.342,-.025,.32,.074,.28,graphite,cabinet);
  block(-.017,.345,-.166,.293,.062,.007,aluminium,cabinet);
  block(-.038,.348,-.171,.15,.018,.004,'#192728',cabinet);
  round(.10,.346,-.173,.015,.009,.015,graphite,cabinet).rotation.x=Math.PI/2;
  // The two forked feet seat the panel on the walnut top. The cable travels
  // down the back of the set to the wall socket behind the console.
  for (const side of [-1,1]) {
    const mount = new Vector3(side*.58,1.085,.148);
    for (const [spread,z] of [[.088,-.105],[.032,.239]]) {
      const toe = new Vector3(side*(.58+spread),.799,z);
      const direction = mount.clone().sub(toe);
      const leg = block(0,0,0,.022,direction.length(),.019,aluminium,cabinet);
      leg.position.copy(toe).lerp(mount,.5);
      leg.quaternion.setFromUnitVectors(new Vector3(0,1,0),direction.normalize());
      block(toe.x,.792,toe.z,.069,.013,.043,rubber,cabinet);
    }
  }
  const leads = new CubicBezierCurve3(new Vector3(-.30,1.21,.162),new Vector3(-.37,1.16,.309),
    new Vector3(-.13,.88,.313),new Vector3(-.08,.38,.285));
  cabinet.add(new Mesh(new TubeGeometry(leads,18,.0038,6,false),new MeshStandardMaterial({color:'#292827',roughness:.91})));
  block(-.08,.38,.286,.078,.078,.021,'#b3aa95',cabinet);
  block(-.08,.38,.270,.030,.031,.023,rubber,cabinet);
  block(0,1.54,.135,1.849,1.06,.053,'#141719',cabinet);
  block(0,1.027,.103,1.83,.023,.012,graphite,cabinet);
  block(0,1.017,.098,.068,.004,.004,aluminium,cabinet);
  ball(.849,1.023,.096,.0021,.0018,.0018,'#a9b691',cabinet);
  const display = document.createElement('canvas');
  display.width=768;display.height=432;
  const context=display.getContext('2d');
  const texture=new CanvasTexture(display);
  texture.colorSpace=SRGBColorSpace;
  texture.generateMipmaps=false;texture.minFilter=LinearFilter;
  const screen=new Mesh(new PlaneGeometry(1.816,1.0215),new MeshBasicMaterial({map:texture,toneMapped:false}));
  screen.name='Malayalam television screen';
  // Keep the dynamic surface separate from the apartment's static geometry batching.
  const panel=groupAt(cabinet,0,1.54,.101);
  panel.add(screen);screen.rotation.y=Math.PI;
  const screenPoint=panel.getWorldPosition(new Vector3());
  const soundPath={x:0,z:0,w:.012,d:0,angle:0};
  const remote=groupAt(cabinet,-.25,.786,-.180);
  remote.name='Television remote';remote.rotation.y=-.17;
  block(0,.012,0,.083,.024,.185,graphite,remote);
  block(0,.023,0,.075,.007,.178,rubber,remote);
  for(let i=0;i<9;i++)ball((i%3-1)*.018,.029,.025+Math.floor(i/3)*.016,.0055,.0025,.004,'#a7a8a5',remote);
  block(0,.014,-.093,.036,.010,.003,'#283035',remote);
  ball(-.024,.029,-.067,.008,.003,.005,'#ad514c',remote);
  for(const [x,color] of [[-.023,'#a86255'],[-.008,'#8f9a63'],[.007,'#bfa86c'],[.022,'#708a98']]){
    block(x,.028,-.049,.011,.004,.006,color,remote);
  }
  merge(remote);
  const audio=createTelevisionAudio();
  let index=0,time=0,sinceDraw=0,depressed=null,release=0,disposed=false;
  const canDraw=typeof context?.createLinearGradient==='function' && typeof context?.ellipse==='function';
  const photos=new Map();
  function draw() {
    if(!canDraw)return;
    for (const file of tvChannels[index].plates || []) {
      if (photos.has(file) || typeof Image==='undefined') continue;
      const image=new Image();
      photos.set(file,image);
      image.onload=()=>{if(!disposed && tvChannels[index].plates?.includes(file))draw();};
      image.src=asset('/interior/'+file+'.webp');
    }
    context.setTransform(display.width/512,0,0,display.height/288,0,0);
    paintProgramme(context,index,time,photos);
    texture.needsUpdate=true;
  }
  draw();
  if (canDraw) document.fonts?.load('600 16px "Noto Malayalam"','കൈരളി').then(()=>{if(!disposed)draw();}).catch(()=>{});
  function button(id,x,z,label,action) {
    const key=groupAt(remote,x,.029,z);
    block(0,0,0,.029,.006,.015,'#9a9f9c',key);
    if(id==='guide')block(0,.0035,0,.015,.002,.003,graphite,key);
    else {
      for(const d of [-1,1]){
        const notch=block(d*.003,.0035,0,.009,.002,.002,graphite,key);
        notch.rotation.y=d*(id==='next'?-.55:.55);
      }
    }
    merge(key);
    objects.addAction('tv-'+id,cabinet,{
      label:()=>label,reach:1.14,hold:.23,contact:touchPoint(key,0,.005,0),onUse:()=>{
        if(depressed)depressed.position.y=.029;
        depressed=key;release=.19;key.position.y=.026;
        return action();
      }
    });
  }
  function tune(direction) {
    index=(index+direction+tvChannels.length)%tvChannels.length;
    time=0;sinceDraw=0;draw();
    return {hint:tvChannels[index].name+' · '+tvChannels[index].title,sound:'tap'};
  }
  button('next',-.019,-.015,'Next TV channel',()=>tune(1));
  button('previous',.019,-.015,'Previous TV channel',()=>tune(-1));
  button('guide',0,.006,'Open TV guide',()=>({television:tvChannels[index].id,sound:'tap'}));
  return {screenPoint,get channel(){return tvChannels[index];},
    update(dt,listener,settings,paused,dialogue=false,listenerYaw=0,obstacles=[]) {
      const hidden=typeof document!=='undefined' && document.hidden;
      const distance=Math.hypot(listener.x-screenPoint.x,listener.z-screenPoint.z);
      soundPath.x=(screenPoint.x+listener.x)/2;
      soundPath.z=(screenPoint.z+listener.z)/2;
      soundPath.d=distance;
      soundPath.angle=Math.atan2(listener.x-screenPoint.x,listener.z-screenPoint.z);
      const throughWall=obstacles.some(box=>!box.support && box.h>1.65 && intersectBoxes(soundPath,box));
      const gain=.93/(1+.029*distance*distance)*(throughWall?.24:1)*(dialogue?.25:1);
      const pan=.68*((screenPoint.x-listener.x)*Math.cos(listenerYaw)-(screenPoint.z-listener.z)*Math.sin(listenerYaw))/Math.max(1.2,distance);
      const frozen=paused || hidden;
      const nextTime=frozen?time:time+dt;
      time=audio.update(tvChannels[index].id,gain,Boolean(frozen || settings?.muted || settings?.volume===0),nextTime,throughWall,pan) ?? nextTime;
      if(!frozen){
        sinceDraw+=dt;
        if(depressed && (release-=dt)<=0){depressed.position.y=.029;depressed=null;}
        const interval=1/(throughWall || distance>8?3:distance>4 || settings?.quality==='Low'?12:24);
        if(sinceDraw>=interval){sinceDraw%=interval;draw();}
      }
    },
    dispose() {
      disposed=true;
      for(const image of photos.values())image.onload=null;
      photos.clear();audio.dispose();texture.dispose();
    }
  };
}
