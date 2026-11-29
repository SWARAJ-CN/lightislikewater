import * as T from 'three';

// These fixtures are fixed to the apartment. Only the drawer trays translate.
// Keep their water boundaries in world space alongside the moving hardware.
function fixedInterior(volumes, fixture, min, max) {
  fixture.updateWorldMatrix(true,false);
  const bounds=new T.Box3(new T.Vector3(...min),new T.Vector3(...max)).applyMatrix4(fixture.matrixWorld);
  volumes.push(bounds);
}

function drawerFace(drawer, bounds) {
  const center=bounds.getCenter(new T.Vector3());
  const ray=new T.Raycaster(new T.Vector3(center.x,bounds.max.y-.025,bounds.min.z-.05),new T.Vector3(0,0,1));
  const front=ray.intersectObject(drawer,true)[0]?.point.z ?? bounds.min.z;
  const grip=center.clone(), vertex=new T.Vector3();
  // The scanned handles have an asymmetric loop. Choose a real point on its
  // forward face, preferring the middle of the grip to a decorative tip.
  let best=Infinity;
  drawer.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++) {
      vertex.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
      const score=vertex.z-bounds.min.z+.14*Math.abs(vertex.x-center.x);
      if(score<best) {best=score;grip.copy(vertex);}
    }
  });
  return {front, grip:drawer.worldToLocal(grip)};
}

export function fitDresser(cabinet, tools) {
  const {groupAt, block, ball, round, merge, decor, objects, stone, cream, gold, dryStorage}=tools;
  const scanned=decor.furnish(cabinet,'vintage_wooden_drawer_01',0,0,0,2.5,1.295,.84,Math.PI);
  const carcass=cabinet.getObjectByName('vintage_wooden_drawer_01_body');
  if(carcass) {
    const body=new T.Box3().setFromObject(carcass,true);
    body.min.y+=.15; // Leave the water between the dresser feet.
    dryStorage.push(body);
  } else fixedInterior(dryStorage,cabinet,[-1.20,.078,-.408],[1.20,1.28,.40]);
  if(!scanned) {
    block(0,.64,.33,2.49,1.21,.16,'#565f54',cabinet);
    for(const x of [-1.205,1.205]) block(x,.64,0,.09,1.21,.82,'#62796b',cabinet);
    block(0,1.24,0,2.58,.11,.92,stone,cabinet);
  }
  const shelves=[
    ['postcard-drawer','postcardDrawer'],['dresser-drawer','drawer'],['cutlery-drawer','cutleryDrawer'],
    ['linen-drawer','linenDrawer'],['button-drawer','buttonDrawer'],['chart-drawer','chartDrawer']
  ];
  shelves.forEach(([id,kind],i)=>{
    const x=(i%3-1)*.81, top=i<3;
    // The dresser scan is turned toward the room, so the artist's column
    // numbering runs right to left in world space.
    const number=(top?3:6)-i%3;
    let drawer=cabinet.getObjectByName('vintage_wooden_drawer_01_drawer0'+number);
    if(!drawer) {
      drawer=groupAt(cabinet,x,top ? .866 : .323,0);
      drawer.name='Dresser front '+id;
      block(0,0,-.418,.77,.49,.05,'#798777',drawer);
      ball(0,0,-.46,.046,.037,.040,gold,drawer);
      block(0,-.19,-.24,.72,.026,.36,'#64523b',drawer);
      for(const side of [-.349,.349]) block(side,-.031,-.24,.022,.30,.36,'#71614d',drawer);
      block(0,-.031,-.072,.70,.30,.024,'#71614d',drawer);
      merge(drawer);
    }
    drawer.updateWorldMatrix(true,true);
    const bounds=new T.Box3().setFromObject(drawer,true), sample=bounds.getCenter(new T.Vector3());
    const {front,grip}=drawerFace(drawer,bounds);
    const dry=bounds.clone();
    // Start within the thickness of the front board, behind the protruding pull.
    dry.min.z=front+.004;
    const closedMin=dry.min.z, closedMax=dry.max.z;
    dryStorage.push(dry);
    sample.y=bounds.max.y+.05;
    sample.z=T.MathUtils.lerp(bounds.min.z,bounds.max.z,.30);
    const hit=new T.Raycaster(sample,new T.Vector3(0,-1,0)).intersectObject(drawer,true)[0];
    const tray=cabinet.worldToLocal(hit ? hit.point : sample.setY(bounds.min.y+.02));
    const items=groupAt(cabinet,tray.x,tray.y,tray.z);
    items.name='Contents '+id;
    if(kind==='cutleryDrawer') {
      for(const sx of [-.055,.058]) {
        ball(sx,0,-.03,.035,.010,.056,'#adada1',items);
        block(sx,.003,.066,.015,.012,.14,'#b3b2a8',items);
      }
    } else if(kind==='linenDrawer') {
      for(let j=0;j<3;j++) block(.012*j,.012*j,0,.35,.015,.145,cream,items);
      block(-.085,.034,0,.025,.004,.144,'#627c80',items);
    } else if(kind==='buttonDrawer') {
      for(const [sx,sz,color] of [[-.06,-.02,'#a68b59'],[.062,0,'#607a6e'],[.005,.056,'#bba275']]) {
        round(sx,0,sz,.028,.008,.028,color,items);
        for(const dx of [-.008,.008]) round(sx+dx,.005,sz,.003,.002,.003,'#4a4033',items);
      }
    } else {
      const card=kind==='drawer'?'#ded49d':'#eddfc0';
      block(0,0,0,.235,.006,.125,card,items);
      if(kind==='postcardDrawer') {
        block(0,.005,.025,.202,.003,.048,'#5c8394',items);
        round(-.046,.006,-.022,.020,.004,.020,'#b56546',items);
      } else if(kind==='chartDrawer') {
        for(const a of [0,.785,1.571,2.356]) block(-.040,.006,0,.078,.003,.005,'#715942',items).rotation.y=a;
      } else block(-.053,.005,0,.008,.003,.113,'#934a34',items);
    }
    merge(items);
    items.updateWorldMatrix(true,true);
    const itemFloor=cabinet.worldToLocal(new T.Box3().setFromObject(items).min).y;
    items.position.y+=tray.y-itemFloor+.0004;
    // Keep the contents on the tray as it slides. The scan's forward axis
    // has a different direction and scale from the local cabinetry.
    const closed=drawer.position.z, travel=drawer.parent===cabinet ? -.16 : .19;
    const origin=cabinet.worldToLocal(drawer.getWorldPosition(new T.Vector3()));
    const closedWorldZ=drawer.getWorldPosition(new T.Vector3()).z;
    drawer.position.z+=travel;
    const travelWorldZ=drawer.getWorldPosition(new T.Vector3()).z-closedWorldZ;
    const offset=cabinet.worldToLocal(drawer.getWorldPosition(new T.Vector3())).sub(origin);
    const initial=items.position.clone();
    objects.add(id,kind,cabinet,x,-.48,amount=>{
      drawer.position.z=closed+travel*amount;
      dry.min.z=closedMin+travelWorldZ*amount; dry.max.z=closedMax+travelWorldZ*amount;
      items.position.copy(initial).addScaledVector(offset,amount);
      items.visible=amount>.05;
    },.96).touch(drawer,grip.x,grip.y,grip.z);
  });
}

export function fitCupboards(kitchen, tools) {
  const {groupAt,block,round,merge,objects,box,mat,walnut,cream,gold,teal,dryStorage}=tools;
  fixedInterior(dryStorage,kitchen,[-.396,.09,-1.60],[.37,.985,1.60]);
  const wood=mat(walnut), insideWood='#514a3b';
  block(.34,.49,0,.07,.94,3.23,insideWood,kitchen);
  block(0,.095,0,.76,.09,3.23,insideWood,kitchen);
  block(-.389,.906,0,.047,.092,3.23,walnut,kitchen);
  for(const boundary of [-1.59,-.775,0,.775,1.59]) block(0,.50,boundary,.75,.90,.044,walnut,kitchen);
  const bays=[
    ['tea-cupboard','teaCupboard',-1.16],['cupboard','cupboard',-.39],
    ['sink-cupboard','sinkCupboard',.39],['baking-cupboard','bakingCupboard',1.16]
  ];
  const shutters=[];
  for(const [id,kind,z] of bays) {
    const inside=groupAt(kitchen,-.16,.31,z);
    block(.10,-.015,0,.60,.03,.68,walnut,inside);
    if(kind==='cupboard') {
      block(0,.18,0,.042,.36,.32,cream,inside);
      for(const y of [.05,.075,.30]) block(-.025,y,0,.006,.012,.31,teal,inside);
    } else if(kind==='teaCupboard') {
      round(0,.14,0,.109,.28,.109,'#668776',inside);round(0,.288,0,.116,.026,.116,gold,inside);
    } else {
      const profile=kind==='sinkCupboard' ? [[.089,.005],[.17,.13],[.17,.15],[.155,.15],[.079,.019]]
        : [[.11,.005],[.17,.07],[.145,.132],[.126,.126],[.146,.07],[.092,.017]];
      const material=mat(kind==='sinkCupboard'?'#688996':'#ac7653');
      const mesh=new T.Mesh(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),24),material);
      inside.add(mesh);
    }
    merge(inside);

    // A tambour door rolls below the worktop on its own rail. The four
    // shutters can open together without covering their neighbour or
    // sweeping into the aisle occupied by the player.
    const slats=new T.InstancedMesh(box,wood,10), grip=groupAt(kitchen), stamp=new T.Object3D();
    slats.name='Shutter '+id;
    slats.frustumCulled=false;
    slats.castShadow=slats.receiveShadow=true;
    grip.name='Handle '+id;
    for(const side of [-.075,.075]) block(.018,0,side,.043,.024,.023,gold,grip);
    block(-.012,0,0,.025,.027,.18,gold,grip);merge(grip);
    kitchen.add(slats);shutters.push(slats);
    objects.add(id,kind,kitchen,-.47,z,amount=>{
      for(let j=0;j<slats.count;j++) {
        // The heavier bottom rail stops below the lintel. Its pull remains
        // exposed so the player can grab it to close a fully raised shutter.
        const rise=.16+j*.073+.68*amount;
        const arc=Math.max(0,rise-.844), radius=.058;
        const a=Math.min(Math.PI/2,arc/radius);
        const depth=-.396+radius*(1-Math.cos(a))+Math.max(0,arc-Math.PI*radius/2);
        stamp.position.set(depth,Math.min(rise,.844)+radius*Math.sin(a),z);
        stamp.rotation.z=-a;
        stamp.scale.set(.026,.071,.70);
        if(depth>.31) stamp.scale.setScalar(.0001);
        stamp.updateMatrix();slats.setMatrixAt(j,stamp.matrix);
        if(j===0) {
          grip.position.copy(stamp.position);grip.rotation.z=-a;
          grip.translateX(-.028);
        }
      }
      slats.instanceMatrix.needsUpdate=true;
    },1.02).touch(grip,-.0245,0,0);
  }
  return ()=>shutters.forEach(mesh=>mesh.dispose());
}
