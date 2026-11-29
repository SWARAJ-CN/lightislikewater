import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {touchPoint} from '../mechanics/handContact.js';

const ocean='#4f8996', coral='#a75539', pine='#426452', canvas='#d8b47e', brass='#b49a60', ink='#383735';

// A radial patch follows the sphere instead of floating a flat map in front of it.
function landPatch(lon,lat,points,radius) {
  const project=(longitude,latitude)=>{
    const a=longitude*Math.PI/180,b=latitude*Math.PI/180;
    return [radius*Math.cos(b)*Math.sin(a),radius*Math.sin(b),radius*Math.cos(b)*Math.cos(a)];
  };
  const vertices=[...project(lon,lat)],indices=[];
  // Add intermediate rings so the interior also follows the globe's curvature.
  for(let r=1;r<=8;r++) {
    for(let i=0;i<points.length;i++) {
      const [x,y]=points[i];
      vertices.push(...project(lon+(x-lon)*r/8,lat+(y-lat)*r/8));
      const a=1+(r-1)*points.length+i,b=1+(r-1)*points.length+(i+1)%points.length;
      if(r===1) indices.push(0,a,b);
      else indices.push(a-points.length,a,b,b,b-points.length,a-points.length);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  geo.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(vertices.length/3*2),2));
  return geo;
}

function makeGlobe(desk,{groupAt,block,round,shape,merge,objects}) {
  const stand=groupAt(desk,.12,.84,-.14);
  round(0,.019,0,.107,.038,.107,ink,stand);
  round(0,.053,0,.045,.05,.045,brass,stand);
  const tilted=groupAt(stand,0,.248,0);
  tilted.rotation.x=.33;
  shape(new T.TorusGeometry(.177,.006,7,48),0,0,0,1,1,1,brass,tilted).rotation.y=Math.PI/2;
  block(0,0,0,.015,.368,.015,brass,tilted);
  merge(tilted);
  const sphere=groupAt(tilted);
  sphere.name='Spinning globe';
  shape(new T.SphereGeometry(.156,42,26),0,0,0,1,1,1,ocean,sphere);
  // Ordered coastlines of the Americas, Africa, Eurasia and Australia.
  const coasts=[
    [-98,43,[[-166,67],[-135,70],[-110,72],[-95,63],[-64,60],[-56,45],[-77,36],[-82,23],[-89,21],[-84,10],[-104,24],[-119,33],[-131,53]]],
    [-59,-13,[[-80,9],[-63,12],[-49,3],[-35,-6],[-42,-20],[-53,-32],[-68,-55],[-73,-43],[-74,-22],[-81,-5]]],
    [19,4,[[-17,19],[-9,31],[4,37],[22,32],[32,31],[42,12],[51,11],[40,-11],[31,-28],[18,-35],[12,-19],[9,-2],[-8,5]]],
    [73,46,[[-9,37],[4,44],[-4,49],[16,57],[22,70],[49,68],[72,74],[106,74],[139,69],[171,63],[148,48],[130,43],[119,29],[108,15],[102,6],[92,22],[78,8],[71,23],[57,25],[51,17],[36,30],[24,40]]],
    [134,-25,[[112,-22],[121,-15],[132,-12],[140,-17],[144,-11],[153,-28],[146,-39],[133,-32],[116,-35]]],
    [-43,73,[[-55,60],[-45,63],[-20,77],[-30,82],[-54,81],[-63,75]]]
  ];
  const land=new T.MeshStandardMaterial({color:'#d0bd80',roughness:.88,side:T.DoubleSide});
  for(const [lon,lat,outline] of coasts) {
    // Subdivide the longer coast edges to avoid long chords disappearing below the sea.
    const boundary=outline.flatMap(([x,y],i)=>{
      const [nx,ny]=outline[(i+1)%outline.length], n=Math.max(1,Math.ceil(Math.max(Math.abs(nx-x),Math.abs(ny-y))/6));
      return Array.from({length:n},(_,j)=>[x+(nx-x)*j/n,y+(ny-y)*j/n]);
    });
    shape(landPatch(lon,lat,boundary,.1568),0,0,0,1,1,1,land,sphere);
  }
  merge(sphere);merge(stand);
  let spin=0;
  objects.addAction('study-globe',desk,{label:()=> 'Spin the globe',contact:touchPoint(stand,.145,.25,0),reach:1.06,
    onUse(){spin=4.2;return {hint:'Continents turn beneath the brass meridian.',sound:'globe-spin'};}});
  return dt=>{if(spin>.012){sphere.rotation.y+=spin*dt;spin*=Math.exp(-1.1*dt);}};
}

// Rows of stitched fabric. Counter-clockwise winding faces the outside of the
// satchel; the same UVs follow the bend when its flap is lifted.
function sewnSurface(rows) {
  const points=[],indices=[],uv=[],columns=rows[0].length;
  rows.forEach((row,j)=>row.forEach((p,i)=>{
    points.push(...p);uv.push(i/(columns-1),1-j/(rows.length-1));
    if(i && j) {
      const d=j*columns+i,a=d-columns-1,b=a+1,c=d-1;
      indices.push(a,c,b,b,c,d);
    }
  }));
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

// Let the apartment batch stationary desk accessories with their parent.
function flatten(part) {
  for(const child of [...part.children]) part.parent.attach(child);
  part.removeFromParent();
}

// A low slatted rack fits entirely between the desk legs. Its feet carry the
// load to the floor, and the satchel can be opened beneath the desktop.
function schoolbag(desk,id,x,deskFront,dye,{groupAt,block,round,shape,merge,objects,walnut,decor}) {
  const rack=groupAt(desk,x,0,deskFront+.219);
  rack.rotation.y=Math.PI;
  rack.name=id+' rack';
  const shelfTop=.113, baseDepth=.197;
  for(const sx of [-.23,.23]) {
    for(const sz of [-.16,.16]) block(sx,.039,sz,.046,.078,.046,walnut,rack);
    block(sx,.082,0,.044,.028,.384,walnut,rack);
  }
  for(let n=-2;n<=2;n++) block(0,shelfTop-.009,n*.078,.522,.018,.071,walnut,rack);
  merge(rack);
  const bag=groupAt(rack,0,shelfTop+baseDepth,0);
  bag.name=id;
  const cloth=decor.surface('linen',dye,.19,.45);
  const binding=decor.surface('linen','#c7a47a',.16,.35);
  const strap=(points,r,color,node)=>shape(
    new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),12,r,6,false),0,0,0,1,1,1,color,node);
  function packRing(y,w,d,lip) {
    return Array.from({length:49},(_,i)=>{
      const a=-i*Math.PI/24, c=Math.cos(a),s=Math.sin(a);
      const side=Math.sign(s)*Math.abs(s)**.58,front=Math.sign(c)*Math.abs(c)**.58;
      return [w*side, y-lip*Math.max(front,0)**3, d*front-.003*Math.cos(3*a)*Math.abs(side)];
    });
  }
  const shellRows=[packRing(-baseDepth,.139,.065,0),packRing(-.178,.158,.079,0),
    packRing(-.106,.171,.089,0),packRing(.025,.177,.092,0),packRing(.111,.167,.083,.025),
    packRing(.162,.155,.073,.051)];
  shape(sewnSurface(shellRows),0,0,0,1,1,1,cloth,bag);
  const lip=shellRows.at(-1);
  shape(sewnSurface([lip,packRing(.157,.149,.068,.051),packRing(-.166,.138,.058,0)]),
    0,0,0,1,1,1,ink,bag);
  block(0,-.190,0,.275,.014,.126,cloth,bag);
  // Shoulder straps settle against the back panel of the upright satchel.
  for(const side of [-1,1]) {
    strap([[side*.086,.15,-.058],[side*.102,.12,-.091],[side*.11,-.09,-.112],[side*.077,-.16,-.063]],.010,binding,bag);
    const seam=shellRows.map(row=>[...row[side>0?37:11]]);
    seam[0][1]+=.004;
    strap(seam,.0034,binding,bag);
  }
  shape(mergeVertices(new RoundedBoxGeometry(.248,.127,.059,2,.022)),0,-.085,.094,1,1,1,cloth,bag);
  strap([[-.107,-.062,.115],[-.08,-.057,.123],[.062,-.056,.124],[.108,-.061,.115]],.0038,brass,bag);
  shape(new T.TorusGeometry(.009,.0026,6,16),.082,-.068,.125,.65,1,1,brass,bag);
  block(-.034,-.084,.124,.070,.025,.003,'#d2bfa1',bag);
  for(const [y,width] of [[-.080,.040],[-.087,.027]]) block(-.042,y,.1257,width,.0014,.0006,ink,bag);
  for(let i=0;i<12;i++) block(-.096+i*.017,-.129,.123,.007,.0015,.002,binding,bag);
  round(.168,.016,-.008,.034,.125,.034,ink,bag);
  round(.168,.083,-.008,.033,.014,.033,brass,bag);
  shape(mergeVertices(new RoundedBoxGeometry(.065,.137,.085,2,.018)),.169,-.044,-.010,1,1,1,cloth,bag);
  strap([[-.058,.150,-.061],[-.045,.205,-.065],[.041,.205,-.065],[.058,.150,-.061]],.010,binding,bag);
  for(let j=0;j<3;j++) {
    const book=groupAt(bag,-.013*j,.078+j*.009,-.022+j*.026);
    book.rotation.z=(j-1)*.04;
    const width=.24-j*.022,cover=[pine,canvas,coral][j];
    block(0,0,0,width-.003,.109,.018,'#d9c9ac',book);
    for(const z of [-.01,.01]) block(0,0,z,width,.114,.002,cover,book);
    block(-width/2+.001,0,0,.003,.114,.021,cover,book);
    flatten(book);
  }
  const flap=groupAt(bag,0,.160,-.064);
  const flapRows=[[.144,0,0],[.158,.011,.024],[.165,.015,.082],
    [.170,.008,.125],[.172,-.006,.147],[.169,-.033,.159],[.155,-.076,.165]]
    .map(([w,y,z],j)=>Array.from({length:17},(_,i)=>{
      const u=i/8-1,edge=u*u;
      return [u*w,y-.007*edge+(j===6?.018*edge*edge:0),z-.021*(j/6)*edge*edge];
    }));
  // The returned face of the flap is visible when the child lifts it.
  const lining=flapRows.map(row=>row.map(([x,y,z])=>[x,y-.003,z-.002])).reverse();
  shape(sewnSurface(flapRows),0,0,0,1,1,1,cloth,flap);
  shape(sewnSurface(lining),0,0,0,1,1,1,binding,flap);
  for(const i of [0,16]) strap(flapRows.map(row=>row[i]),.0025,binding,flap);
  strap(flapRows.at(-1),.0025,binding,flap);
  block(0,-.066,.166,.037,.062,.006,binding,flap);
  for(const sign of [-1,1]) {
    block(sign*.017,-.066,.171,.004,.027,.004,brass,flap);
    block(0,-.066+sign*.012,.171,.035,.004,.004,brass,flap);
  }
  block(0,-.066,.174,.003,.022,.004,brass,flap);
  merge(flap);merge(bag);
  let open=false;
  const who=id==='toto-schoolbag'?'Toto':'Joel';
  objects.addAction(id,desk,{label:()=> (open?'Close ':'Open ')+who+'’s schoolbag',
    contact:touchPoint(flap,0,-.066,.174),reach:1.04,
    onUse(){open=!open;return {hint:open?'Exercise books and a pencil case fill the satchel.':'The brass clasp clicks shut.',sound:'bag-clasp'};}});
  return dt=>{const to=open?-1.94:0;if(Math.abs(flap.rotation.x-to)>.001) flap.rotation.x=T.MathUtils.damp(flap.rotation.x,to,8,dt);};
}

function toyRailway(tools) {
  const {furniture,groupAt,block,round,shape,ball,merge,objects,walnut}=tools;
  const shelf=furniture(-5.49,4.73,1.70,.61,false,.72);
  shelf.name='Toy railway shelf';
  for(const y of [.12,.44,.72]) block(0,y,0,1.68,.049,.59,walnut,shelf);
  for(const x of [-.82,.82]) block(x,.41,0,.055,.68,.59,pine,shelf);
  for(let i=0;i<5;i++) {
    const x=-.53+i*.092, h=.19+(i%3)*.03;
    block(x,.468+h/2,0,.07,h,.26,[coral,pine,ocean][i%3],shelf);
    block(x,.53,-.134,.051,.016,.005,canvas,shelf);
  }
  // A teddy on the lower shelf, beside the brothers' wooden building blocks.
  const bear=groupAt(shelf,.040,.041,-.052);
  bear.scale.set(.90,.72,.90);
  ball(.40,.267,-.03,.11,.124,.083,canvas,bear);
  ball(.40,.398,-.047,.096,.083,.074,canvas,bear);
  for(const side of [-1,1]) {
    ball(.4+side*.075,.453,-.046,.043,.045,.030,canvas,bear);
    ball(.4+side*.029,.409,-.112,.009,.010,.006,ink,bear);
    ball(.4+side*.096,.274,-.046,.039,.076,.039,canvas,bear).rotation.z=side*.23;
    ball(.4+side*.075,.178,-.062,.058,.032,.059,canvas,bear);
  }
  ball(.4,.382,-.115,.042,.026,.018,'#f1dbab',bear);
  ball(.4,.390,-.133,.015,.010,.005,ink,bear);
  merge(bear);
  for(let i=0;i<7;i++) block(-.61+(i%4)*.122,.1965+(i>3?.104:0),-.02+(i%2)*.038,.105,.104,.11,[pine,coral,ocean,canvas][i%4],shelf);
  const path=(angle,inset=0)=>[Math.cos(angle)*(.625+inset), Math.sin(angle)*(.176+inset)];
  for(const inset of [-.042,.042]) {
    const knots=Array.from({length:36},(_,i)=>{const [x,z]=path(i/36*Math.PI*2,inset);return new T.Vector3(x,.764,z);});
    shape(new T.TubeGeometry(new T.CatmullRomCurve3(knots,true),80,.009,5,true),0,0,0,1,1,1,brass,shelf);
  }
  for(let i=0;i<28;i++) {
    const a=i/28*Math.PI*2,[x,z]=path(a);
    block(x,.751,z,.037,.015,.135,ink,shelf).rotation.y=Math.atan2(-.176*Math.cos(a),-.625*Math.sin(a));
  }
  const engine=groupAt(shelf);
  engine.name='Wind-up locomotive';
  block(0,.060,0,.167,.033,.097,coral,engine);
  round(-.024,.107,0,.034,.098,.034,pine,engine).rotation.z=Math.PI/2;
  block(.052,.116,0,.051,.074,.078,coral,engine);
  block(.055,.161,0,.070,.012,.091,ink,engine);
  round(-.044,.150,0,.014,.048,.014,ink,engine);
  round(-.044,.176,0,.018,.008,.018,brass,engine);
  round(.008,.148,0,.011,.022,.011,brass,engine);
  for(const x of [-.056,-.002]) round(x,.107,0,.035,.005,.035,brass,engine).rotation.z=Math.PI/2;
  for(const side of [-1,1]) {
    for(const x of [-.049,.052]) {
      const wheel=round(x,.035,side*.043,.025,.009,.025,ink,engine);
      wheel.rotation.x=Math.PI/2;
      ball(x,.035,side*.048,.008,.008,.004,brass,engine);
    }
    block(.05,.126,side*.040,.027,.024,.003,canvas,engine);
    block(.002,.035,side*.053,.105,.006,.003,brass,engine);
    round(-.085,.061,side*.029,.011,.015,.011,ink,engine).rotation.z=Math.PI/2;
  }
  merge(engine);merge(shelf);
  // The key is fixed at the front edge so the player needn't chase the train.
  const key=groupAt(shelf,.29,.7445,-.255);
  round(0,.03,0,.011,.06,.011,brass,key);
  for(const side of [-1,1]) shape(new T.TorusGeometry(.019,.005,6,12),side*.019,.055,0,1,1,1,brass,key);
  merge(key);
  let angle=-Math.PI/2,speed=0;
  const place=()=>{
    const [x,z]=path(angle);
    engine.position.set(x,.766,z);
    engine.rotation.y=Math.atan2(.176*Math.cos(angle),.625*Math.sin(angle));
  };
  place();
  objects.addAction('wind-toy-train',shelf,{label:()=> 'Wind the toy railway',contact:touchPoint(key,0,.056,0),reach:1.12,
    onUse(){speed=3.3;return {hint:'The little locomotive sets off around the brass rails.',sound:'toy-wind'};}});
  return dt=>{if(speed>.017){angle+=speed*dt;speed*=Math.exp(-.26*dt);place();key.rotation.y+=dt*speed*.45;}};
}

export function furnishStudyRoom(firstDesk,tools) {
  const {table,block,round,ball,shape,groupAt,merge,walnut}=tools;
  const second=table(-8.27,1.34,.90,1.78,.76);
  second.name='Toto’s geography desk';
  // A small stool tucked beneath the top keeps the bedroom passage usable.
  block(.20,.40,.18,.38,.053,.38,walnut,second);
  for(const x of [.06,.34]) for(const z of [.04,.32]) block(x,.192,z,.039,.384,.039,pine,second);
  const desktop=.8395;
  for(let i=0;i<3;i++) {
    const book=groupAt(second,-.16,desktop+i*.034,.47);
    book.rotation.y=(i-1)*.07;
    const cover=[coral,canvas,pine][i];
    block(0,.017,0,.299,.026,.368,'#e2d7bc',book);
    for(const y of [.002,.032]) block(0,y,0,.31,.004,.38,cover,book);
    block(-.1525,.017,0,.005,.031,.377,cover,book);
    flatten(book);
  }
  const cup=groupAt(second,-.17,desktop,-.62);
  const profile=[[0,0],[.046,0],[.053,.006],[.057,.148],[.055,.152],[.050,.149],[.046,.014],[0,.014]];
  shape(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),24),0,0,0,1,1,1,pine,cup);
  for(let i=0;i<6;i++) {
    const a=i*2.4,pencil=groupAt(cup,.024*Math.sin(a),.016,.024*Math.cos(a));
    const length=.202+(i%3)*.012;
    pencil.rotation.z=.11*Math.cos(a);pencil.rotation.x=.09*Math.sin(a);
    round(0,length/2,0,.006,length,.006,[coral,brass,ocean][i%3],pencil);
    shape(new T.ConeGeometry(.006,.020,6),0,length+.01,0,1,1,1,canvas,pencil);
    shape(new T.ConeGeometry(.0019,.006,6),0,length+.019,0,1,1,1,ink,pencil);
    flatten(pencil);
  }
  flatten(cup);
  const board=groupAt(second,-.427,1.54,.09);
  for(const z of [-.49,.49]) {
    block(-.006,-.47,z,.028,.47,.040,walnut,board);
    block(.010,-.689,z,.077,.023,.078,brass,board);
  }
  block(0,0,0,.038,.49,1.24,walnut,board);
  block(.021,0,0,.010,.45,1.20,'#a77d52',board);
  for(let i=0;i<3;i++) {
    const note=groupAt(board,.032,.009+(i%2)*.019,-.39+i*.36);
    note.rotation.x=(i-1)*.095;
    block(0,0,0,.005,.28,.259,['#e2d2a8','#c8d7cc','#dccbb9'][i],note);
    ball(.007,.117,0,.007,.010,.010,[coral,brass,pine][i],note);
    if(i===1) {
      for(let n=0;n<6;n++) block(.005,-.099+n*.037,0,.002,.003,.215,'#829c91',note);
      for(let n=0;n<5;n++) block(.005,0,-.109+n*.054,.002,.196,.003,'#829c91',note);
      for(const [y,z] of [[.029,.026],[-.048,-.080],[.067,.08]]) block(.007,y,z,.002,.013,.03,coral,note);
    } else {
      for(let n=0;n<5;n++) block(.005,.065-n*.034,.024*Math.cos(n+i),.002,.004,.156-n*.009,ink,note);
      block(.006,.086,-.012,.002,.009,.14,i===0?ocean:coral,note);
    }
    flatten(note);
  }
  flatten(board);
  const updates=[makeGlobe(second,tools),toyRailway(tools),
    schoolbag(firstDesk,'joel-schoolbag',-.69,-.40,'#d58f69',tools),
    schoolbag(second,'toto-schoolbag',0,-.89,'#98b18b',tools)];
  return {update(dt){if(dt>0) for(const tick of updates) tick(dt);}};
}
