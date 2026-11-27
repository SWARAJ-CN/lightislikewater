import * as T from 'three';
import {hullCurve,hullShell,soleBoard} from './hull.js';
import {makeRowlocks,rowerSeat,passengerSeat} from './rowing.js';

// Profiles along the shaft retain a rounded throat and a thin, spoon-shaped blade.
function carvedOar(wood) {
  const stations=[[-.46,.023,.023],[-.45,.028,.028],[-.30,.025,.025],[-.20,.022,.022],
    [.07,.024,.024],[.56,.020,.021],[.65,.019,.034],[.74,.016,.073],
    [.93,.011,.097],[1.015,.009,.088],[1.043,.006,.063],[1.05,.004,.012]];
  const positions=[],colors=[],uv=[],indices=[], sides=12;
  const color=new T.Color();
  for(const [i,[z,thickness,width]] of stations.entries()) {
    for(let j=0;j<sides;j++) {
      const theta=j*2*Math.PI/sides;
      positions.push(Math.cos(theta)*thickness+(z>.65 ? .009*(1-Math.sin(theta)**2) : 0),Math.sin(theta)*width,z);
      color.set(z<-.29 ? '#d9bd9a' : '#fff1d2').multiplyScalar(.88+.12*Math.sin(4*theta+.22*z));
      colors.push(color.r,color.g,color.b);
      uv.push(j/sides,(z+.46)/1.51);
      if(i>0) {
        const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides;
        indices.push(a,b,a+sides,b,b+sides,a+sides);
      }
    }
  }
  for(let j=1;j<sides-1;j++){
    const end=(stations.length-1)*sides;
    indices.push(0,j+1,j,end,end+j,end+j+1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,map:wood,roughness:.39}));
}
export function makeBoat(wood=null) {
  if(wood) {
    wood.colorSpace=T.SRGBColorSpace;
    wood.wrapS=wood.wrapT=T.RepeatWrapping;
    wood.anisotropy=4;
  }

  const root=new T.Group(),spine=hullCurve,sections=spine.getPoints(40);
  const mesh=new T.Mesh(hullShell(),new T.MeshStandardMaterial({vertexColors:true,map:wood,roughness:.53}));
  mesh.name='Watertight hull';mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  for (const [z,width] of [[passengerSeat,.81],[rowerSeat,.89]]) {
    const seat = new T.Mesh(new T.BoxGeometry(width, .065, .26), new T.MeshStandardMaterial({
      color: '#e2c295',map:wood
    }));
    seat.position.set(0, .27, z);
    root.add(seat);
  }
  const gold = new T.MeshStandardMaterial({
    color: '#b68742',metalness:.71,roughness:.34
  });
  const rim=new T.MeshStandardMaterial({map:wood,color:'#af875e',roughness:.34});
  for (const side of [-1, 1]) {
    const p = sections.map(p=>new T.Vector3(p.x*side,p.y,p.z));
    const rail = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(p), 32, .031, 8, false), rim);
    root.add(rail);
  }
  for(const [station,direction] of [[sections[0],-1],[sections.at(-1),1]]) {
    const {x:w,y:h,z}=station;
    const arc=[[-w,0],[-w*.55,.020],[w*.55,.020],[w,0]].map(([x,offset])=>new T.Vector3(x,h,z+offset*direction));
    root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(arc),10,.031,10,false),rim));
    const stem=[new T.Vector3(0,.035,z),new T.Vector3(0,.14,z+direction*.018),new T.Vector3(0,h,z+direction*.023)];
    root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(stem),10,.014,7,false),gold));
  }
  for(const fraction of [.18,.26,.41,.59,.76,.84]) {
    const {x:w,y:h,z}=spine.getPoint(fraction);
    const ribs=[[-.97,h-.03],[-.83,.205],[-.54,.112],[0,.063],[.54,.112],[.83,.205],[.97,h-.03]];
    const path=new T.CatmullRomCurve3(ribs.map(([x,y])=>new T.Vector3(x*w,y,z)));
    root.add(new T.Mesh(new T.TubeGeometry(path,18,.013,5,false),rim));
  }
  for(const side of [-1,1]) for(const [spread,y] of [[.86,.20],[.57,.10]]) {
    const points=sections.map(p=>new T.Vector3(p.x*side*spread,y,p.z));
    root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),32,.009,5,false),rim));
  }
  const drillMarks=[];
  for(const side of [-1,1]) for(let i=2;i<39;i+=2) {
    const p=sections[i];
    for(const [width,y] of [[.86,.20],[.57,.10]])
      drillMarks.push(new T.Vector3(side*(p.x*width+.004),y,p.z));
  }
  const rivets=new T.InstancedMesh(new T.SphereGeometry(.008,8,6),gold,drillMarks.length);
  rivets.name='Copper plank fastenings';
  const place=new T.Object3D();
  drillMarks.forEach((p,i)=>{place.position.copy(p);place.scale.set(.52,1,1);place.updateMatrix();rivets.setMatrixAt(i,place.matrix);});
  root.add(rivets);
  // A triangular breasthook ties the two rails together at each stem.
  for(const [z,end,w,y,rise] of [[.88,1.35,.34,.38,.20],[-.92,-1.24,.30,.34,.13]]) {
    const outline=new T.Shape();
    outline.moveTo(-w,0);outline.lineTo(0,-(end-z));outline.lineTo(w,0);outline.closePath();
    const knee=new T.Mesh(new T.ExtrudeGeometry(outline,{depth:.023,bevelEnabled:false}),rim);
    knee.rotation.x=-Math.PI/2-Math.atan(rise/(end-z));knee.position.set(0,y,z);root.add(knee);
  }
  const ropeMat=new T.MeshStandardMaterial({color:'#aa8660',roughness:.94});
  const coil=[];
  for(let j=0;j<=120;j++) {
    const t=j/120,a=t*Math.PI*8,r=.031+.064*t;
    const z=.995+Math.sin(a)*r;
    coil.push(new T.Vector3(Math.cos(a)*r,.416+.425*(z-.88),z));
  }
  coil.push(new T.Vector3(.084,.48,1.03),new T.Vector3(.048,.503,1.085));
  root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(coil),132,.006,6,false),ropeMat));
  root.name='Rowboat';
  // Floorboards sit above the bilge and the rowlocks turn on brass pins in each rail.
  const timber=new T.MeshStandardMaterial({color:'#e5c49a',map:wood,roughness:.57});
  for(let lane=0;lane<6;lane++){
    const plank=new T.Mesh(soleBoard(lane),timber);
    plank.name='Fitted floorboard '+(lane+1);plank.receiveShadow=true;root.add(plank);
  }
  root.userData.locks=makeRowlocks();
  for(const lock of root.userData.locks) {
    const post=new T.Mesh(new T.CylinderGeometry(.020,.029,.17,10),gold);
    post.position.set(lock.side*.49,.39,.205);root.add(post);
    const fork=new T.Mesh(new T.TorusGeometry(.042,.009,8,18,Math.PI*1.43),gold);
    fork.position.set(lock.side*.49,.472,.205);fork.rotation.set(0,Math.PI/2,Math.PI*.785);
    root.add(fork);
    lock.oar=carvedOar(wood);
    lock.oar.name=lock.side<0 ? 'Port oar' : 'Starboard oar';
    lock.oar.castShadow=true;root.add(lock.oar);
  }
  return root;
}
export {school} from './carp.js';
