import * as T from 'three';

function shellGeometry(){
  const pts=[],uv=[],color=[],idx=[],rays=84,rings=19;
  for(let j=0;j<=rings;j++) for(let i=0;i<=rays;i++){
    const t=j/rings,a=(i/rays-.5)*2.58,flute=(1+Math.cos(a*49))/2;
    const r=(.032+.155*t)*(1+.029*t**4*flute);
    const x=Math.sin(a)*r,z=.075-Math.cos(a)*r*1.05;
    const y=.012+.049*Math.sin(Math.PI*t)*Math.cos(a*.85)+.011*t*flute+.0017*Math.sin(t*90);
    pts.push(x,y,z);uv.push(i/rays,t);
    const c=new T.Color().setRGB(.77+.18*flute,.47+.32*flute,.35+.33*flute);
    color.push(c.r,c.g,c.b);
    if(i&&j){const k=j*(rays+1)+i;idx.push(k-rays-2,k,k-rays-1,k-rays-2,k-1,k);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}

export function keepsakes({block,ball,round,shape,decor,walnut,cream}) {
  const brass=new T.MeshStandardMaterial({color:'#bc9456',metalness:.74,roughness:.33});
  const steel=new T.MeshStandardMaterial({color:'#9da9a7',metalness:.78,roughness:.24});
  const dark='#46392d';
  function rail(g,a,b,r,material=brass) {
    const start=new T.Vector3(...a),end=new T.Vector3(...b),axis=end.clone().sub(start);
    const center=start.addScaledVector(axis,.5);
    const mesh=round(center.x,center.y,center.z,r,axis.length(),r,material,g);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
  }
  function rim(g,x,y,z,r,t,material=brass,sweep=Math.PI*2) {
    return shape(new T.TorusGeometry(r,t,8,64,sweep),x,y,z,1,1,1,material,g);
  }
  function screw(g,x,y,z,r) {
    ball(x,y,z,r,r*.65,r*.40,brass,g);
    block(x,y,z+r*.38,r*1.20,r*.15,r*.10,dark,g).rotation.z=Math.PI/5;
  }
  function portrait(g,tabletop) {
    const front=new T.Group();front.name='Courtyard photograph';front.position.set(0,1.15,0);
    front.rotation.set(-.12,Math.PI-.25,0,'YXZ');g.add(front);
    block(0,0,0,.60,.408,.037,walnut,front);
    block(0,0,.021,.555,.372,.012,cream,front);
    const photo=decor.picture('family-portrait');
    if(photo.isMaterial) {photo.roughness=.43;photo.envMapIntensity=.35;}
    shape(new T.PlaneGeometry(.514,.343),0,0,.029,1,1,1,photo,front);
    for(const sign of [-1,1]){
      block(sign*.281,0,.028,.009,.379,.006,brass,front);
      block(0,sign*.186,.028,.57,.009,.006,brass,front);
    }
    block(0,-.094,-.070,.046,.237,.018,walnut,front).rotation.x=.46;
    front.updateWorldMatrix(true,true);
    front.position.y+=tabletop-new T.Box3().setFromObject(front,true).min.y;
  }
  function compass(g) {
    round(0,0,0,.143,.05,.143,brass,g);
    const dial=shape(new T.CircleGeometry(.133,64),0,.027,0,1,1,1,decor.picture('compass-dial'),g);
    dial.rotation.x=-Math.PI/2;
    rim(g,0,.032,0,.138,.008).rotation.x=Math.PI/2;
    rim(g,0,.020,.163,.028,.006).rotation.x=Math.PI/2;
    const spindle=new T.Group();g.add(spindle);g.userData.needle=spindle;
    for(const side of [-1,1]){
      const face=new T.Shape();
      face.moveTo(-.012,0);face.lineTo(0,.108*side);face.lineTo(.012,0);face.closePath();
      const needle=shape(new T.ShapeGeometry(face),0,.037,0,1,1,1,side>0?'#91382d':steel,spindle);
      needle.material.side=T.DoubleSide;needle.rotation.set(-Math.PI/2,0,.34);
    }
    round(0,.043,0,.012,.011,.012,brass,g);
  }
  function sextant(g) {
    round(0,-.125,0,.073,.013,.058,dark,g);
    round(0,-.114,0,.060,.010,.048,brass,g);
    round(0,-.088,0,.019,.045,.019,brass,g);
    const frame=new T.Group();g.add(frame);frame.rotation.z=.32;g.userData.frame=frame;
    const cy=.12,r=.216,start=-Math.PI*.71,sweep=Math.PI*.435;
    rim(frame,0,cy,0,r,.012,brass,sweep).rotation.z=start;
    for(const a of [start,start+sweep*.48,start+sweep]){
      rail(frame,[0,cy,0],[Math.cos(a)*r,cy+Math.sin(a)*r,0],.008);
    }
    for(let i=0;i<=32;i++){
      const a=start+sweep*i/32,rad=r-(i%4===0?.018:.010);
      rail(frame,[rad*Math.cos(a),cy+rad*Math.sin(a),.011],[r*Math.cos(a),cy+r*Math.sin(a),.011],.0015,steel);
    }
    rail(frame,[.08,.085,0],[-.13,.045,0],.018,dark);
    rail(frame,[.09,.087,0],[.052,.080,0],.022);
    block(-.094,.05,0,.041,.046,.017,steel,frame);
    block(0,cy+.016,0,.044,.046,.018,steel,frame);
    screw(frame,0,cy,.017,.014);
    rail(frame,[.049,-.045,-.020],[.079,.049,-.020],.019,walnut);
  }
  function chest(g) {
    block(0,-.108,0,.48,.022,.31,walnut,g);
    block(0,-.091,0,.444,.010,.274,'#67473c',g);
    for(const sign of [-1,1]){
      block(sign*.231,-.007,0,.018,.20,.31,walnut,g);
      block(0,-.007,sign*.146,.445,.20,.018,walnut,g);
    }
    const lid=new T.Group();
    lid.position.set(0,.093,-.156);
    g.add(lid);g.userData.lid=lid;
    block(0,.020,.156,.49,.07,.322,walnut,lid);
    for(const side of [-1,1]){
      block(side*.174,-.002,-.161,.026,.183,.012,brass,g);
      block(side*.174,.057,.156,.026,.009,.33,brass,lid);
      block(side*.174,-.002,.161,.026,.183,.012,brass,g);
      block(side*.174,.020,.317,.026,.069,.012,brass,lid);
      screw(g,side*.174,-.067,.171,.009);
      screw(lid,side*.174,.019,.327,.009);
    }
    block(0,.069,.163,.057,.070,.015,brass,g);
    ball(0,.067,.174,.006,.009,.003,dark,g);
  }
  function shell(g){
    const nacre=new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,roughness:.34,iridescence:.36,iridescenceIOR:1.35});
    shape(shellGeometry(),0,0,0,1,1,1,nacre,g).rotation.x=-.43;
  }
  return {portrait,compass,sextant,chest,shell,screw,brass,rail,rim};
}
