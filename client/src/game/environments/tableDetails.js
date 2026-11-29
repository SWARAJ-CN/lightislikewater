import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {boxUV} from './interior.js';

// Four tapered legs and a mortised apron carry the eased edge of the tabletop.
export function buildWoodTable(parent, w, d, h, {block, shape, walnut}) {
  const timber = walnut.isMaterial ? walnut : '#765139';
  const top = h + .0795, thickness = .046, underside = top - thickness;
  const raw = new RoundedBoxGeometry(w, thickness, d, 2, .009);
  const board = mergeVertices(raw);
  raw.dispose();
  if (walnut.userData?.tileMetres) boxUV(board, new T.Vector3(1,1,1), walnut.userData.tileMetres);
  shape(board,0,top-thickness/2,0,1,1,1,timber,parent);
  const dx = w/2-.081, dz = d/2-.081, apron = Math.min(.083, h*.105);
  for (const sign of [-1,1]) {
    block(0,underside-apron/2,sign*dz,2*dx,apron,.027,timber,parent);
    block(sign*dx,underside-apron/2,0,.027,apron,2*dz,timber,parent);
    for (const side of [-1,1]) {
      const leg = new T.BoxGeometry(.072,underside,.072);
      const pos = leg.attributes.position;
      for (let i=0;i<pos.count;i++) {
        if (pos.getY(i)<0) pos.setXYZ(i,pos.getX(i)*.58,pos.getY(i),pos.getZ(i)*.58);
      }
      leg.computeVertexNormals();
      if (walnut.userData?.tileMetres) boxUV(leg, new T.Vector3(1,1,1), walnut.userData.tileMetres);
      shape(leg,sign*dx,underside/2,side*dz,1,1,1,timber,parent);
    }
  }
}

export function writingPad(desk, {groupAt, block, shape, merge, objects, cream}) {
  // Leave a separate footprint for the compass and a clear pencil stroke
  // between the front lip of the desk and the book behind it.
  const pad=groupAt(desk,.14,.9335,-.285);
  block(0,-.002,0,.34,.004,.172,cream,pad);
  merge(pad);
  const outline=[
    [-.116,-.013], [.104,-.013], [.068,.039], [-.073,.039], [-.116,-.013],
    [-.033,-.013], [-.033,-.073], [.051,-.014]
  ].map(([x,z])=>new T.Vector3(x,.002,z));
  const path=new T.CurvePath();
  for(let i=1;i<outline.length;i++) path.add(new T.LineCurve3(outline[i-1],outline[i]));
  const geometry=new T.BufferGeometry().setFromPoints(path.getSpacedPoints(70));
  const drawing=new T.Line(geometry,new T.LineBasicMaterial({color:'#41464a'}));
  drawing.name='Boat pencil sketch';
  pad.add(drawing);
  const pencil=groupAt(pad);
  // The pivot is the graphite point. The ferrule and eraser lift the back
  // of the pencil just enough to let its tip rest against the paper.
  const shaft=groupAt(pencil);
  shaft.rotation.x=Math.PI/2-.045;
  shape(new T.ConeGeometry(.0015,.004,8),0,.002,0,1,1,1,'#393936',shaft).rotation.z=Math.PI;
  shape(new T.CylinderGeometry(.0043,.0015,.012,6),0,.010,0,1,1,1,'#cba578',shaft);
  shape(new T.CylinderGeometry(.0043,.0043,.113,6),0,.0725,0,1,1,1,'#ad802c',shaft);
  shape(new T.CylinderGeometry(.0045,.0045,.009,12),0,.1335,0,1,1,1,'#aaa59a',shaft);
  shape(new T.CylinderGeometry(.0042,.0043,.008,12),0,.142,0,1,1,1,'#a36353',shaft);
  merge(shaft);
  objects.add('desk-sketch','deskSketch',desk,pad.position.x,pad.position.z,amount=>{
    geometry.setDrawRange(0,Math.round(amount*70)+1);
    pencil.position.copy(path.getPointAt(amount));
    pencil.rotation.y=-.3+amount*.5;
  }).touch(pencil,0,.014,.050);
}

// Capture only the bare support. Later table settings mustn't become part of
// the height field when placing another object on the same table.
export function sampleTabletop(table, fallbackHeight) {
  if (!table.getObjectByName('dining_table')) return () => fallbackHeight;
  table.updateWorldMatrix(true,true);
  const surfaces=[...table.children],point=new T.Vector3();
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  return (x,z)=>{
    ray.ray.origin.copy(table.localToWorld(point.set(x,fallbackHeight+.35,z)));
    const hit=ray.intersectObjects(surfaces,true)[0];
    return hit ? table.worldToLocal(hit.point).y : fallbackHeight;
  };
}

export function tableNapkin(dining, sampleHeight, {groupAt, objects, fabric}) {
  const height=sampleHeight(.53,.12);
  const cloth=groupAt(dining,.53,height,.12);
  const linen=fabric.isMaterial ? fabric.clone() : new T.MeshStandardMaterial({roughness:.93});
  linen.color.set('#efdfc4');
  linen.side=T.DoubleSide;
  linen.vertexColors=true;
  // The two coloured selvage stripes follow the same flexible surface as the weave.
  const xs=[0,.014,.029,.044,.062,.080,.099,.112,.114,.118,.120,.126,.128,.130,.132,.144,.160];
  const zs=[-.114,-.101,-.075,-.044,-.016,.016,.046,.071,.090,.103,.114];
  const relief = sign=>xs.flatMap(x=>zs.map(z=>sampleHeight(.53+sign*x,.12+z)-height));
  const folded=relief(1), unfolded=relief(-1);
  function panel(parent) {
    const coords=[],colors=[],uv=[],indices=[];
    for (let i=0;i<xs.length;i++) {
      const x=xs[i], stripe=(x>=.114 && x<=.118) || (x>=.128 && x<=.130);
      const tone=new T.Color(stripe?'#506f69':'#ffffff');
      for (let j=0;j<zs.length;j++) {
        const z=zs[j], k=coords.length/3;
        coords.push(x,folded[k]+.0013+.0007*Math.sin(z*64+x*21),z);
        colors.push(tone.r,tone.g,tone.b);
        uv.push(x/.35,z/.35);
        if(i<xs.length-1 && j<zs.length-1)
          indices.push(k,k+1,k+zs.length,k+1,k+zs.length+1,k+zs.length);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,linen);
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return geo;
  }
  panel(cloth);
  const fold=groupAt(cloth);
  fold.name='Napkin fold';
  const sheet=panel(fold), positions=sheet.attributes.position;
  const corner=xs.indexOf(.120)*zs.length+zs.indexOf(.090);
  const pinch=out=>fold.localToWorld(out.fromBufferAttribute(positions,corner));
  pinch.node=fold;
  objects.add('table-napkin','napkin',dining,.50,.23,amount=>{
    const angle=Math.PI*amount;
    const sin=Math.sin(angle), cos=Math.cos(angle);
    fold.rotation.z=angle;
    fold.position.y=.004-.0015*amount;
    let x=0,y=0;
    for(let i=0;i<xs.length;i++) {
      if(i>0) {
        const step=xs[i]-xs[i-1];
        const bend=(.42-.8*(xs[i]+xs[i-1])/.32)*sin;
        x+=step*Math.cos(bend);y+=step*Math.sin(bend);
      }
      for(let j=0;j<zs.length;j++) {
        const z=zs[j], ripple=.0008*Math.sin(z*64+xs[i]*21);
        const k=i*zs.length+j, rise=T.MathUtils.lerp(folded[k],unfolded[k],amount);
        positions.setXYZ(k,x+sin*rise,y+ripple+cos*rise,z);
      }
    }
    positions.needsUpdate=true;
    sheet.computeVertexNormals();
    sheet.computeBoundingSphere();
  },1.16).contact=pinch;
}
