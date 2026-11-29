import {MeshStandardMaterial, PointLight} from 'three';
import {touchPoint} from '../mechanics/handContact.js';

export const entranceX = -2.65, thresholdZ = 5.25;
const width=1.46, high=2.48, landingDepth=3.74;

export function fitEntrance({root,wall,solid,groupAt,block,round,ball,merge,walnut,stone,plaster}) {
  const jamb=width/2, left=entranceX-jamb,right=entranceX+jamb;
  wall((-9+left)/2,thresholdZ,left+9,.15);
  wall((right+9)/2,thresholdZ,9-right,.15);
  // The player-facing entrance is closed during exploration. The cinematic
  // walks its own authored threshold while game movement and physics are paused.
  solid(entranceX,thresholdZ,width,.15);
  const frame=groupAt(root,entranceX,0,thresholdZ);
  const cream='#e4d6b9', trim='#bfa783', shadow='#4b3930', deep='#594438';
  const brass=new MeshStandardMaterial({color:'#bca36e',metalness:.64,roughness:.32});
  const iron=new MeshStandardMaterial({color:'#444d51',metalness:.52,roughness:.32});
  block(0,(high+4.9)/2,0,width,4.9-high,.15,plaster,frame);
  block(0,4.62,0,width+.10,.16,.25,cream,frame);
  for(const side of [-1,1]){
    block(side*(jamb+.007),high/2,0,.073,high,.232,deep,frame);
    block(side*(jamb+.048),high/2,-.095,.08,high+.085,.065,trim,frame);
    block(side*(jamb+.078),high/2,-.126,.018,high+.11,.024,cream,frame);
    block(side*(jamb+.045),.115,-.12,.14,.23,.09,deep,frame);
  }
  block(0,high+.032,0,width+.16,.095,.22,trim,frame);
  block(0,high+.097,-.087,width+.22,.061,.123,cream,frame);
  block(0,.012,0,width,.024,.155,brass,frame);
  const door=groupAt(frame,-jamb+.040,.012,0),leaf=width-.08;
  door.name='Apartment entrance door';
  block(leaf/2,1.218,0,leaf,2.432,.070,walnut,door);
  for(const side of [-1,1]) {
    for(const [y,h] of [[.56,.73],[1.65,1.14]]) for(const x of [leaf*.27,leaf*.73]) {
      block(x,y,side*.039,leaf*.36,h,.019,deep,door);
      block(x,y,side*.050,leaf*.32,h-.055,.020,walnut,door);
      for(const dx of [-1,1]) block(x+dx*leaf*.167,y,side*.059,.013,h-.046,.013,trim,door);
      for(const dy of [-1,1]) block(x,y+dy*(h/2-.021),side*.059,leaf*.344,.015,.013,trim,door);
    }
    round(leaf*.50,1.54,side*.055,.020,.032,.020,brass,door).rotation.x=Math.PI/2;
    round(leaf*.50,1.54,side*.073,.008,.004,.008,iron,door).rotation.x=Math.PI/2;
  }
  for(const y of [.26,1.19,2.18]) {
    round(0,y,-.049,.019,.121,.019,brass,door);
    block(.031,y,-.038,.060,.09,.012,brass,door);
  }
  const lockX=leaf-.091;
  block(lockX,1.04,-.044,.063,.172,.018,brass,door);
  const handle=groupAt(door,lockX,1.073,-.106);
  round(0,0,.037,.023,.075,.023,brass,handle).rotation.x=Math.PI/2;
  block(-.057,0,0,.123,.024,.029,brass,handle);
  ball(-.116,0,0,.016,.015,.017,brass,handle);
  round(lockX,1.000,-.057,.012,.012,.012,iron,door).rotation.x=Math.PI/2;
  const grip=touchPoint(handle,-.075,-.003,-.016);

  // The landing uses the apartment's real plaster, walnut and marble maps.
  // It is culled as a group as soon as the family departure finishes.
  const hall=groupAt(root,entranceX,0,thresholdZ);
  hall.name='Fifth-floor lift landing';hall.visible=false;
  const half=1.83, back=landingDepth, cabinHalf=.81;
  const green='#52645e', rail='#354942', ink='#202a29', bronze='#83694c';
  function piece(x,y,z,w,h,d,material,parent=hall){return block(x,y,z,w,h,d,material,parent);}
  piece(0,-.045,2.43,half*2,.09,4.91,stone);
  piece(0,2.98,2.43,half*2,.12,4.91,cream);
  for(const side of [-1,1]) {
    piece(side*half,1.48,2.43,.105,2.96,4.91,plaster);
    piece(side*(half-.055),.48,2.42,.028,.96,4.84,green);
    piece(side*(half-.072),.97,2.42,.054,.065,4.84,trim);
    piece(side*(half-.08),.073,2.42,.061,.14,4.84,rail);
    piece(side*(half-.06),2.82,2.42,.11,.112,4.84,cream);
    for(let z=.4;z<back;z+=.59)piece(side*(half-.074),.48,z,.030,.90,.022,rail);
    piece(side*1.43,.005,back/2,.026,.011,back,bronze);
    piece(side*1.37,.005,back/2,.016,.011,back,bronze);
    const bayWidth=half-cabinHalf;
    piece(side*(cabinHalf+bayWidth/2),1.45,back,bayWidth,2.90,.10,plaster);
    piece(side*(cabinHalf+bayWidth/2),.46,back-.056,bayWidth,.92,.024,green);
    piece(side*(cabinHalf+.057),1.16,back-.067,.104,2.32,.14,brass);
    piece(side*(cabinHalf+.125),1.18,back-.042,.046,2.36,.107,iron);
    const light=groupAt(hall,side*(half-.10),1.93,1.72);
    piece(0,0,0,.041,.248,.18,brass,light);
    ball(-side*.082,.032,0,.111,.123,.11,'#ffe0a1',light,true);
    merge(light);
  }
  piece(0,2.61,back,cabinHalf*2,.72,.11,plaster);
  piece(0,2.295,back-.079,1.79,.099,.146,brass);
  piece(0,2.380,back-.06,1.99,.074,.13,iron);
  piece(0,.014,back,1.69,.026,.16,brass);
  // A cut-brass floor numeral and an illuminated down arrow above the lift.
  piece(0,2.575,back-.074,.53,.252,.044,iron);
  for(const [x,y,w,h] of [[-.048,.066,.087,.011],[-.087,.034,.010,.068],[-.048,.004,.085,.012],[-.010,-.030,.010,.067],[-.048,-.061,.086,.012]])
    piece(-x,2.575+y,back-.101,w,h,.009,'#ffc284');
  for(const sign of [-1,1])piece(-.071+sign*.025,2.570,back-.101,.012,.075,.009,brass).rotation.z=sign*-.68;
  piece(1.055,1.135,back-.072,.116,.239,.032,brass);
  const button=round(1.055,1.137,back-.096,.035,.021,.035,'#e5bc75',hall);
  button.rotation.x=Math.PI/2;
  piece(1.055,1.050,back-.091,.050,.006,.004,iron);
  const elevatorLeaves=[];
  for(const side of [-1,1]){
    const panel=groupAt(hall,side*cabinHalf/2,0,back);
    panel.name=side<0?'Lift left door':'Lift right door';
    piece(0,1.12,0,cabinHalf-.009,2.218,.055,iron,panel);
    for(const z of [-.034,.034]){
      piece(0,1.12,z,cabinHalf-.048,2.151,.024,'#84735e',panel);
      for(const dx of [-.27,-.19,.19,.27])piece(dx,1.125,z*1.45,.013,1.91,.012,brass,panel);
      for(const dy of [.23,2.02])piece(0,dy,z*1.48,.53,.012,.012,brass,panel);
    }
    merge(panel);elevatorLeaves.push(panel);
  }
  piece(0,1.39,back+1.34,2.06,2.78,.08,walnut);
  piece(0,1.37,back+1.28,1.55,1.91,.035,bronze);
  piece(0,1.39,back+1.247,1.46,1.82,.026,'#7a7367');
  for(const side of [-1,1]){
    piece(side*.97,1.31,back+.70,.085,2.62,1.38,walnut);
    piece(side*.90,.9,back+.72,.042,.038,1.16,brass);
  }
  piece(0,.9,back+1.22,1.63,.041,.044,brass);
  piece(0,2.56,back+.67,2,.09,1.42,cream);
  block(0,2.507,back+.72,.84,.019,.62,'#ffe3b3',hall,true);
  const bulb=new PointLight('#ffe3ad',5.3,5.6,2);
  bulb.position.set(0,2.34,back+.54);hall.add(bulb);
  merge(handle);merge(door);
  return {hall,door,grip,elevatorLeaves,
    pose(open,latch,lift){
      hall.visible=true;
      door.rotation.y=1.52*open;
      handle.rotation.z=.37*latch;
      elevatorLeaves.forEach((leaf,i)=>{leaf.position.x=(i?1:-1)*(cabinHalf/2+lift*.83);});
    },
    reset(){
      this.pose(0,0,0);
      hall.visible=false;
    }
  };
}
