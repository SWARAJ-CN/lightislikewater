import * as T from 'three';
import {samplePalmSurface} from '../mechanics/mattress.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { landmarks } from '../../../../shared/game-data/chapters.js';
import { interior, boxUV } from './interior.js';
import {keepsakes} from './keepsakes.js';
import {fitFishStove} from './fishKitchen.js';
import {furnishStudyRoom} from './studyRoom.js';
import { dressLight } from './roomLight.js';
import {fitTelevision} from './television.js';
import {fitEntrance,entranceX} from './entrance.js';
import {buildWoodTable,sampleTabletop,tableNapkin,writingPad} from './tableDetails.js';
import {fitCupboards,fitDresser} from './cabinetry.js';
import {fitKitchenFood} from './kitchenFood.js';
import {createFurnishings} from './furnishings.js';
import { createHousePhysics } from '../mechanics/housePhysics.js';
import {touchPoint} from '../mechanics/handContact.js';

function surfaceHeight(support, {x, z}, fallbackHeight) {
  support.updateWorldMatrix(true, true);
  const top = new T.Box3().setFromObject(support).max.y;
  const ray = new T.Raycaster(new T.Vector3(x, top + 1, z), new T.Vector3(0, -1, 0));
  return ray.intersectObject(support, true)[0]?.point.y ?? fallbackHeight;
}

function placeOnFurniture(prop, support, {x, z}, fallbackHeight) {
  const surfaceY = surfaceHeight(support, {x, z}, fallbackHeight);
  const bottom = new T.Box3().setFromObject(prop,true).min.y;
  support.add(prop);
  prop.position.copy(support.worldToLocal(new T.Vector3(x, surfaceY - bottom, z)));
  prop.updateWorldMatrix(false, true);
}

export function buildApartment(images, models) {
  const decor=interior(images, models);
  const plaster=decor.surface('plaster','#edf0df',2.4,.28),
    oak=decor.surface('parquet','#ffffff',2.6,.52),
    stone=decor.surface('marble','#f8f2df',1.1,.23),
    tiles=decor.surface('tile','#fff9e9',1.35,.45),
    fabric=decor.surface('linen','#f5e8ce',.48,.42),
    quilt=decor.surface('linen','#89afad',.48,.52),
    rugCloth=decor.surface('jacquard','#fff3de',1.15,.46);
  const props=[], restSites=[], dryStorage=[];

  const root = new T.Group(),
    architecture = new T.Group(),
    obstacles = [],
    buoyant = [],
    materials = new Map(),
    walls = [];
  root.add(architecture);
  const objects = createFurnishings();
  function groupAt(parent,x=0,y=0,z=0) {
    const group = new T.Group();
    group.position.set(x,y,z);
    parent.add(group);
    return group;
  }
  const box = new T.BoxGeometry(),
    sphere = new T.SphereGeometry(1, 14, 10),
    cylinder = new T.CylinderGeometry(1, 1, 1, 16),
    cone = new T.CylinderGeometry(.5, 1, 1, 18);
  function mat(color, glow = false) {
    if (color?.isMaterial) return color;
    const key = color + glow;
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({
      color,
      roughness: .8,
      ...(glow ? {
        emissive: color,
        emissiveIntensity: 1.3
      } : {})
    }));
    return materials.get(key);
  }
  function shape(geo, x, y, z, w, h, d, c, parent = architecture, glow = false) {
    const m = new T.Mesh(geo, mat(c, glow));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = !glow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const block = (...args) => shape(box, ...args),
    ball = (...args) => shape(sphere, ...args),
    round = (...args) => shape(cylinder, ...args);
  const gold = '#b08b49',
    walnut = decor.surface('walnut','#fff1df',.95,.42),
    dark = '#3b302b',
    teal = '#365752',
    trim = '#ac966e',
    cream = '#dac9a7';
  function solid(x, z, w, d, h=4.9, support=null) {
    obstacles.push({
      x,
      z,
      w, h, support,
      d
    });
  }
  function wall(x, z, w, d) {
    const m = block(x, 2.45, z, w, 4.9, d, plaster);
    walls.push(m);
    solid(x, z, w, d);
    block(x, .47, z, w + .035, .94, d + .035, walnut);
    block(x, .98, z, w + .06, .075, d + .06, trim);
    block(x, .07, z, w + .1, .12, d + .1, dark);
    block(x, 4.62, z, w + .1, .16, d + .1, cream);
  }
  function frame(x, y, z, w, h, c = gold, parent = architecture) {
    block(x, y - h / 2, z, w, .048, .05, c, parent);
    block(x, y + h / 2, z, w, .048, .05, c, parent);
    for (const s of [-1, 1]) block(x + s * w / 2, y, z, .048, h, .05, c, parent);
  }
  // A repeating inlaid oak floor, generated once and shared throughout the apartment.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  let seed = 42;
  function rand() {
    seed = seed * 1664525 + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  ctx.fillStyle = '#483327';
  ctx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) for (let col = -1; col < 5; col++) {
    const x = col * 128 + row % 2 * 64,
      y = row * 32;
    ctx.fillStyle = 'hsl(28,31%,' + (36 + rand() * 12) + '%)';
    ctx.fillRect(x + 1, y + 1, 126, 30);
    for (let a = 0; a < 12; a++) {
      ctx.fillStyle = 'rgba(64,38,18,.12)';
      ctx.fillRect(x + rand() * 40, y + rand() * 30, rand() * 94 + 4, 1);
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(6, 4);
  texture.colorSpace = T.SRGBColorSpace;
  const floorMaterial=oak.isMaterial ? oak : new T.MeshStandardMaterial({map:texture,roughness:.6});
  block(0,-.057,0,18,.11,10.5,floorMaterial);
  const kitchenFloor = block(6.4,.001,0,5.1,.012,10.45,tiles);
  const windows=[-6.25,-1.4,1.94,6.22], opening=.825;
  const daylight=windows.map(()=>1);
  solid(0,-5.25,18,.15);
  block(0,.63,-5.25,18,1.26,.15,plaster);
  block(0,4.60,-5.25,18,.7,.15,plaster);
  let left=-9;
  for(const right of [...windows.map(x=>x-opening),9]) {
    block((left+right)/2,2.76,-5.25,right-left,3.02,.15,plaster);
    left=right+2*opening;
  }
  for(const [y,h,material] of [[.46,.92,walnut],[.95,.08,trim],[4.66,.13,cream]]) block(0,y,-5.20,18,h,.18,material);
  const entryway=fitEntrance({root,wall,solid,groupAt,block,round,ball,merge,walnut,stone,plaster});
  wall(-9, 0, .16, 10.5);
  wall(9, 0, .16, 10.5);
  for (const x of [-3.8, 3.8]) {
    wall(x, -3.22, .13, 4.05);
    wall(x, 3.22, .13, 4.05);
    block(x, 3.9, 0, .2, 2.05, 2.4, teal);
    for (const z of [-1.18, 1.18]) block(x, 1.45, z, .23, 2.9, .15, trim);
    block(x, 2.9, 0, .23, .14, 2.51, trim);
  }
  for (let x = -8.5; x < 9; x += .92) {
    frame(x, .5, -5.14, .72, .63, trim);
    if(Math.abs(x-entranceX)>1.17) frame(x, .5, 5.14, .72, .63, trim);
  }
  // French windows, sculpted curtains, city silhouettes and brass mullions.
  function windowSet(x, w, index) {
    const fabricGroup=groupAt(architecture,x,0,0), drapes=[];
    const view=decor.picture('madrid',[(x+8)/19,.17]);
    block(x,2.76,-5.38,w+.12,3.08,.025,view);
    frame(x, 2.77, -4.96, w, 3.05, cream);
    block(x, 2.76, -4.92, .065, 2.98, .09, cream);
    for (const y of [2.2, 3.3]) block(x, y, -4.92, w, .055, .09, cream);
    block(x,2.47,-4.854,.039,.162,.024,gold);
    block(x+.048,2.49,-4.815,.127,.024,.026,gold);
    for(const y of [2.41,2.53]) ball(x,y,-4.836,.009,.009,.006,dark);
    block(x, 1.19, -4.91, w + .22, .11, .42, trim);
    for(const sign of [-1,1]) {
      const geo=new T.PlaneGeometry(1,1,20,14), coords=geo.attributes.position;
      for(let i=0;i<coords.count;i++) {
        const u=coords.getX(i)+.5,v=coords.getY(i)+.5;
        const gather=Math.exp(-((v-.33)**2)/.025);
        coords.setXYZ(i,sign*(.69+(.56-.29*gather)*u+.15*gather),
          -.01+3.25*v+.025*Math.cos(u*28)*(1-v),
          Math.sin(u*Math.PI*10)*(.072-.038*gather)+.06*(1-v));
      }
      geo.computeVertexNormals();
      const drape=shape(geo,0,1.03,-4.79,1,1,1,quilt,fabricGroup);
      drapes.push([sign,drape]);
      drape.material.side=T.DoubleSide;
      block(x+sign*1.02,2.08,-4.71,.30,.035,.09,gold);
    }
    // Keep the sitting-room pull on the jamb clear of the tall potted plant.
    const cordX=index===0 ? .77 : -.77;
    round(cordX,1.60,-4.63,.009,.72,.009,gold,fabricGroup);
    ball(cordX,1.23,-4.63,.027,.043,.027,gold,fabricGroup);
    objects.add('curtains-'+(index+1),'curtains',fabricGroup,0,-4.66,amount=>{
      for(const [sign,drape] of drapes) {
        drape.scale.x=1+1.51*amount;
        drape.position.x=-sign*1.24*(drape.scale.x-1);
      }
      daylight[index]=1-amount;
    },1.72).touch(fabricGroup,cordX,1.23,-4.602);
    block(x, 4.32, -4.82, w + .74, .1, .18, gold);
  }
  windows.forEach((x,i)=>windowSet(x,1.65,i));
  function furniture(x, z, w, d, float = false, height=1) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    root.add(g);
    solid(x, z, w, d, height, g);
    if (float) buoyant.push(g);
    return g;
  }
  function legs(g, w, d, h) {
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) block(x, h / 2, z, .105, h, .105, dark, g);
  }
  function table(x, z, w, d, h = .85, float = false, scan=null) {
    const g = furniture(x, z, w, d, float, h+.08);
    g.userData.placementSurface=true;
    if(scan && decor.furnish(g,scan,0,0,0,w,h+.08,d)) return g;
    buildWoodTable(g,w,d,h,{block,shape,walnut});
    return g;
  }
  function oilLamp(id,x,y,z,g,w,h) {
    const fixture=groupAt(g,x,y,z);
    let flame, shade;
    if(decor.furnish(fixture,'vintage_oil_lamp',0,0,0,w,h,w)) {
      flame=fixture.getObjectByName('vintage_oil_lamp_flame');
    } else {
      const body=groupAt(fixture);
      body.scale.setScalar(h/.90);
      round(0,.055,0,.18,.09,.18,gold,body);
      round(0,.34,0,.035,.58,.035,gold,body);
      shade=mat('#e9c58a',true).clone();
      shape(cone,0,.68,0,.28,.34,.28,shade,body);
      ball(0,.875,0,.04,.055,.04,gold,body);
      merge(body);
    }
    const light=new T.PointLight('#ffc37a',.88,2.4,2);
    light.position.set(0,h*.70,0);fixture.add(light);
    ball(0,.26,-w*.42,.025,.025,.018,gold,fixture);
    objects.add(id,'lamp',g,x,z,amount=>{
      if(flame) flame.visible=amount<.93;
      if(shade) shade.emissiveIntensity=1.3*(1-amount);
      light.intensity=.88*(1-amount);
    }).touch(fixture,0,.26,-w*.42-.016);
  }
  function restSite(id, kind, support, x, z, fallbackHeight, approachX, approachZ, options = {}) {
    function marker(mx, mz, onSurface) {
      const mark = new T.Object3D();
      mark.position.set(mx, 0, mz);
      if (onSurface) {
        const world = support.localToWorld(mark.position.clone());
        world.y = surfaceHeight(support, world, fallbackHeight);
        mark.position.copy(support.worldToLocal(world));
      }
      support.add(mark);
      return mark;
    }
    const anchor = marker(x, z, true);
    const edge = options.edge ? marker(...options.edge, true) : anchor;
    const approach = marker(approachX, approachZ, false);
    const site = {
      id, kind, key:options.key || id, label:options.label || 'Sit on the chair',
      support, collider:obstacles.find(box => box.support === support), anchor, edge, approach,
      alternateApproaches:(options.alternates || []).map(([mx,mz]) => marker(mx,mz,false)),
      get yaw() { return support.rotation.y + (options.angle || 0); },
      get edgeYaw() { return this.yaw; }
    };
    if (kind === 'sleep') {
      // The daybed's foot cushion and quilt have different heights along the
      // scoot. All supports are measured once on the loaded furniture mesh.
      site.mattress = Array.from({length:9}, (_,i) => marker(
        T.MathUtils.lerp(edge.position.x,x,i/8), T.MathUtils.lerp(edge.position.z,z,i/8), true));
      site.palms = [marker(x+.61,z+.17,true),marker(x+.24,z-.18,true),marker(x-.06,z+.17,true)];
      for(const mark of site.palms) samplePalmSurface(mark,support);
      site.heels={Toto:marker(x+.65,z,true), Joel:marker(x+.52,z,true)};
      site.pillow=marker(x-.56,z,true);
    }
    restSites.push(site);
  }
  function chair(id, x, z, angle, approachX = 0, approachZ = .85) {
    const g = furniture(x,z,.82,.82,false,.53);
    g.userData.pushable=true;
    g.rotation.y = angle;
    if (!decor.furnish(g,'dining_chair_02',0,0,0,.75,1.03,.72)) {
      legs(g, .56, .56, .46);
      block(0, .48, 0, .76, .16, .7, walnut, g);
      block(0, .59, -.01, .68, .11, .62, '#687364', g);
      block(0, .92, -.31, .69, .65, .12, walnut, g);
      block(0, .95, -.235, .53, .4, .05, '#627569', g);
    }
    restSite(id, 'sit', g, 0, .12, .645, approachX, approachZ,
      {alternates:[[-.78,.15],[.78,.15],[0,.84]]});
  }
  const sofa = furniture(-1.25, -2.85, 2.7, .92, true);
  decor.furnish(sofa,'throw_pillows_01',.03,.49,-.16,1.56,.43,.36);
  if(!decor.furnish(sofa,'sofa_02',0,0,0,2.68,1.01,.95)) {
  legs(sofa, 2.38, .63, .23);
  block(0, .43, 0, 2.65, .47, .93, '#455f59', sofa);
  block(0, .88, -.39, 2.64, .7, .22, '#536c61', sofa);
  for (const x of [-1.23, 1.23]) block(x, .7, 0, .26, .45, .94, '#5f786b', sofa);
  for (const x of [-.7, 0, .7]) {
    block(x, .68, .035, .68, .14, .71, '#738774', sofa);
    const p = block(x, .91, -.20, .54, .43, .19, x === 0 ? '#b09461' : '#879784', sofa);
    p.rotation.z = x * .18;
  }
  }
  for (const [index, x] of [-.72, 0, .72].entries()) {
    restSite('sofa-' + (index+1), 'sit', sofa, x, .28, .75, x, .83,
      {key:'sofa', label:'Sit on the sofa'});
  }
  const rug = block(0, .014, -.52, 5.9, .02, 3.75, rugCloth);
  if(images) block(0,.027,-.52,5.94,.008,3.78,decor.picture('carpet'));
  else for (const s of [-1, 1]) {
    block(s * 2.75, .029, -.52, .06, .01, 3.52, trim);
    block(0, .029, -.52 + s * 1.67, 5.57, .01, .06, trim);
  }
  if (!images) for (let j = -3; j <= 3; j++) {
    const m = block(j * .67, .031, -.52, .41, .012, .41, '#bb9462');
    m.rotation.y = Math.PI / 4;
  }
  const thread = groupAt(architecture,0,.037,-.52);
  const threadMat = new T.MeshBasicMaterial({color:'#ffe2a1',transparent:true,opacity:0,depthWrite:false});
  for(const [x,z,angle] of [[-.18,-.18,-.785],[.18,-.18,.785],[-.18,.18,.785],[.18,.18,-.785]]) {
    block(x,0,z,.012,.003,.51,threadMat,thread).rotation.y=angle;
  }
  merge(thread);
  objects.add('rug','rug',root,0,-.52,amount=>{
    thread.visible=Math.abs(amount)>.003;
    threadMat.opacity=Math.min(1,Math.abs(amount)*2);
  },.68).touch(thread,0,0,.36);
  chair('living-room-chair', 2.7, -2.5, -.48);
  const tv = fitTelevision({furniture,groupAt,block,ball,round,merge,objects,walnut});
  const side = table(3.08, 3.35, .87, .75,.85,false,'side_table_01');
  oilLamp('sitting-room-lamp',.02,.93,-.08,side,.25,.53);
  const photo = table(-3.08, 3.42, 1.05, .76,.85,false,'side_table_01');
  const detail=keepsakes({block,ball,round,shape,decor,walnut,cream});
  const portraitTop = surfaceHeight(photo,photo.position,.93);
  detail.portrait(photo,portraitTop);
  function book(g,x,y,z,c,w=.33) {
    block(x,y,z,w-.014,.045,.227,cream,g);
    for(const sign of [-1,1]) block(x,y+sign*.029,z,w,.010,.248,c,g);
    block(x-w/2+.013,y,z,.026,.067,.248,c,g);
    for(const dz of [-.088,-.072,.072,.088])block(x-w/2+.011,y+.032,z+dz,.029,.005,.006,gold,g);
    for(const dy of [-.010,.002,.012])block(x+.002,y+dy,z+.114,w-.025,.0014,.0018,'#b7a785',g);
    block(x+.015,y+.035,z,w*.42,.003,.033,trim,g);
  }
  function readableBook(id,kind,support,x,c,w) {
    const point=support.localToWorld(new T.Vector3(x,0,0));
    const y=surfaceHeight(support,point,.93)-support.position.y+.034;
    const pages=groupAt(support,x,y,0),hinge=groupAt(pages,-w/2,.032,0);
    block(0,0,0,w-.014,.048,.227,cream,pages);
    block(0,-.029,0,w,.010,.248,c,pages);
    block(-w/2+.012,0,0,.024,.065,.248,c,pages);
    block(w/2,.004,0,w,.011,.248,c,hinge);
    block(w*.51,.012,0,w*.42,.005,.024,gold,hinge);
    if(kind==='deskBook') {
      const leaf=ball(w*.12,.027,.017,.027,.004,.058,'#939064',pages);
      leaf.rotation.y=-.44;
    } else {
      for(let i=0;i<9;i++) round(-.14+i*.032,.027,Math.sin(i*.51)*.049,.006,.002,.006,'#658079',pages);
    }
    merge(pages);merge(hinge);
    objects.add(id,kind,support,x,0,amount=>{hinge.rotation.z=amount*2.45;}).touch(hinge,w*.25,.010,-.115);
  }
  const bookshelf = furniture(-3.22, -3.65, .75, 1.6,false,2.45);
  for (const y of [.17, .9, 1.64, 2.35]) block(0, y, 0, .67, .085, 1.55, walnut, bookshelf);
  for (const z of [-.76, .76]) block(0, 1.25, z, .68, 2.5, .1, dark, bookshelf);
  for(let n=0;n<24;n++){
    const base=.222+Math.floor(n/8)*.73,z=-.61+n%8*.17,h=.44+rand()*.16;
    const leather=n===12 ? '#495e78' : ['#714a39','#475d50','#967146','#6a4942','#364c59'][n%5];
    const volume=n===12 ? groupAt(bookshelf) : bookshelf;
    if(n===12) objects.add('bookshelf','shelfBook',bookshelf,.29,z,amount=>{volume.position.x=.18*amount;},1.55).touch(volume,.265,base+.42*h,z);
    block(0,base+h/2,z,.48,h,.112,cream,volume);
    for(const sign of [-1,1])block(0,base+h/2,z+sign*.059,.51,h+.009,.008,leather,volume);
    block(.246,base+h/2,z,.035,h+.009,.126,leather,volume);
    for(const rise of [.13,.20,.83,.89])block(.265,base+rise*h,z,.005,.006,.117,trim,volume);
    block(.266,base+.65*h,z,.006,.065,.089,dark,volume);
    for(const rise of [.63,.67])block(.270,base+rise*h,z,.003,.004,.061,trim,volume);
    if(n===12) {
      const crest=base+.42*h;
      block(.269,crest,z,.003,.009,.071,gold,volume);
      block(.269,crest+.025,z-.010,.003,.050,.005,gold,volume);
      block(.269,crest+.024,z+.003,.003,.031,.023,gold,volume).rotation.x=-.28;
      merge(volume);
    }
  }
  const bed = furniture(-6.72, -3.67, 2.35, 1.78,false,.87);
  bed.name = 'Bedroom bed';
  if(decor.furnish(bed,'vintage_day_bed',0,0,0,2.35,.95,1.72)) {
    const pillowBase = surfaceHeight(bed, bed.localToWorld(new T.Vector3(-.51, 0, -.26)), .45);
    decor.furnish(bed,'throw_pillows_01',-.51,pillowBase-.008,0,1.32,.13,.68,Math.PI/2);
  } else {
    legs(bed, 2.06, 1.5, .35);
    block(0, .46, 0, 2.35, .32, 1.78, walnut, bed);
    block(0, .69, 0, 2.3, .24, 1.74, cream, bed);
    block(.43, .85, 0, 1.42, .1, 1.76, quilt, bed);
    block(-.64, .90, 0, .48, .17, 1.28, fabric, bed);
    block(-1.17, .82, 0, .12, 1.02, 1.84, walnut, bed);
    for (let i = 0; i < 7; i++) {
      block(.02 + i * .16, .902, 0, .028, .012, 1.69, i % 2 ? cream : trim, bed);
    }
  }
  // Sleep along the back half, leaving the memory box undisturbed on the near edge.
  restSite('bed', 'sleep', bed, .02, -.26, .90, 1.57, -.26,
    {angle:Math.PI/2, edge:[.95,-.26], label:'Sleep on the bed'});
  const desk = table(-7.5, 3.45, 2.12, .8);
  desk.name = 'Bedroom desk';
  const tableTools={groupAt,block,shape,merge,objects,cream,teal,fabric};
  writingPad(desk,tableTools);
  oilLamp('desk-lamp',-.68,.93,-.19,desk,.24,.49);
  readableBook('desk-book','deskBook',desk,.1,'#76623d',.33);
  chair('bedroom-chair', -6.4, 2.5, Math.PI);
  const domesticTools={furniture,table,block,ball,round,shape,groupAt,merge,objects,walnut,stone,gold,decor};
  const study=furnishStudyRoom(desk,domesticTools);
  const cooking=fitFishStove(domesticTools);
  const cabinet = furniture(7.45, 3.46, 2.5, .82,false,1.295);
  cabinet.userData.placementSurface=true;
  const cabinetTools={groupAt,block,ball,round,merge,decor,objects,stone,cream,gold,teal,box,mat,walnut,dryStorage};
  fitDresser(cabinet,cabinetTools);
  // A free strip of linen on the near edge is where the boys blot the wet atlas.
  const blotter=groupAt(cabinet,.54,surfaceHeight(cabinet,{x:7.99,z:3.14},1.295)+.009,-.34);
  block(0,-.004,.075,.39,.008,.22,cream,blotter);
  for(const x of [-.16,.16]) block(x,.0005,.075,.012,.002,.22,teal,blotter);
  merge(blotter);
  const clock=groupAt(cabinet,-.28,1.30,-.29);
  if(!decor.furnish(clock,'mantel_clock_01',0,0,0,.48,.44,.17,Math.PI)) {
    block(0,.18,0,.40,.36,.14,walnut,clock);
    round(0,.24,-.085,.114,.014,.114,cream,clock).rotation.x=Math.PI/2;
    block(.018,.265,-.096,.009,.065,.008,dark,clock).rotation.z=-.49;
    block(-.019,.227,-.096,.049,.008,.008,dark,clock);
    merge(clock);
  }
  round(0,.064,-.109,.023,.025,.023,gold,clock).rotation.x=Math.PI/2;
  objects.add('mantel-clock','clock',cabinet,-.28,-.28,amount=>{clock.rotation.z=.035*amount;}).touch(clock,0,.064,-.122);
  const porcelain=new T.MeshStandardMaterial({color:'#e7e1d3',roughness:.24});
  const glaze=new T.MeshStandardMaterial({color:'#385a72',roughness:.26});
  function china(g,x,y,z,r) {
    const profile=[[.002,0],[.50,0],[.69,.022],[.87,.079],[1,.10],[1,.123],[.93,.139],[.72,.078],[.50,.031],[.002,.031]];
    shape(new T.LatheGeometry(profile.map(([w,h])=>new T.Vector2(w*r,h*r)),48),x,y,z,1,1,1,porcelain,g);
    detail.rim(g,x,y+r*.129,z,r*.955,r*.008,glaze).rotation.x=Math.PI/2;
  }
  for(let i=0;i<3;i++) china(cabinet,-.78,1.300+i*.018,-.18,.235);
  const saucer=groupAt(cabinet,-.78,1.354,-.18);
  china(saucer,0,0,0,.235);merge(saucer);
  objects.add('stacked-plates','china',cabinet,-.78,-.22,amount=>{saucer.rotation.z=.085*amount;}).touch(saucer,0,.030,-.229);
  const dining = table(6.5, -2.95, 1.7, 1.03,.85,false,'dining_table');
  const diningSurface=sampleTabletop(dining,.9295);
  tableNapkin(dining,diningSurface,tableTools);
  const fridge=furniture(5.05,4.70,1.29,.845,false,2.102);
  const kitchenFood=fitKitchenFood(dining,diningSurface,fridge,
    {groupAt,shape,block,round,ball,merge,objects,dryStorage});
  // The table is directly in front of this chair. Approach from the open aisle.
  chair('dining-chair', 5.25, -3.2, 1.5, -.85, 0);
  const atlas = table(-2.66, -1.55, .75, .65, .51, true);
  readableBook('atlas-pages','atlas',atlas,0,'#546e65',.50);
  // Brass sconces, a carved ceiling rose, terracotta plants and framed landscapes.
  const sconcePositions=[-7.9,-3.15,.25,3.25,8.15];
  for (const [i,x] of sconcePositions.entries()) {
    block(x, 2.48, -5.08, .2, .33, .1, gold);
    block(x, 2.48, -4.92, .055, .055, .3, gold);
    const bulb=mat('#ffe4ab',true).clone();
    ball(x,2.65,-4.80,.135,.19,.135,bulb);
    // The last sitting-room sconce has a switch on the side partition,
    // within reach from the aisle beside the ficus.
    const corner=i===3, control=groupAt(architecture,corner ? 3.69 : x,1.19,corner ? -3.42 : -5.13);
    if(corner) control.rotation.y=-Math.PI/2;
    block(0,0,0,.085,.125,.018,gold,control);
    block(0,0,.015,.046,.073,.021,cream,control);
    merge(control);
    objects.add('sconce-'+(i+1),'sconce',control,0,.18,amount=>{bulb.emissiveIntensity=1.3*(1-amount);}).touch(control,0,0,.028);
    round(x, 2.44, -4.8, .11, .09, .11, gold);
  }
  block(0, 4.95, 0, 18, .16, 10.5, '#b4ac8e');
  const overhead=mat('#ffe1a2',true).clone();
  for (const x of [-6.35, 0, 6.35]) {
    round(x, 4.81, 0, .41, .09, .41, trim);
    round(x, 4.46, 0, .025, .62, .025, gold);
    round(x, 4.13, 0, .235, .09, .235, gold);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5,
        dx = Math.cos(a) * .51,
        dz = Math.sin(a) * .51;
      const arm = block(x + dx * .5, 4.08, dz * .5, .57, .035, .045, gold);
      arm.rotation.y = -a;
      round(x + dx, 4.17, dz, .066, .19, .066, gold);
      ball(x + dx, 4.31, dz, .083, .14, .083, overhead);
    }
  }
  const ceilingSwitch=groupAt(architecture,1.57,1.19,-4.98);
  block(0,0,0,.082,.113,.025,gold,ceilingSwitch);
  block(0,0,.021,.040,.058,.023,cream,ceilingSwitch);
  objects.add('ceiling-lamps','ceiling',root,1.48,-4.68,amount=>{overhead.emissiveIntensity=1.3*(1-amount);}).touch(ceilingSwitch,0,0,.032);
  for (const [i,[x,z]] of [[2.98,-4.58],[-8.45,3.95],[8.37,.9]].entries()) {
    const plant=furniture(x,z,.6,.6,false,1.35);
    let foliage, brush;
    if(decor.furnish(plant,'potted_plant_01',0,0,0,.65,1.35,.65)) {
      foliage=plant.getObjectByName('potted_plant_01_leaves') || plant.getObjectByName('potted_plant_01');
      // This point lies on the front leaf of the fitted scan. Follow its
      // local transform so the fingers stay on it as the stem bends.
      brush=foliage.worldToLocal(plant.localToWorld(new T.Vector3(.005,.8953,.2245)));
    } else {
      shape(cone,0,.28,0,.32,.53,.32,'#936d53',plant).rotation.z=Math.PI;
      round(0,.54,0,.34,.09,.34,'#a47d5e',plant);
      foliage=groupAt(plant,0,.54,0);
      for(let j=0;j<17;j++){
        const a=j*2.4,r=.18+rand()*.14,h=.34+rand()*.38;
        const leaf=ball(Math.cos(a)*r,.11+h*.55,Math.sin(a)*r,.075,h,.04,['#425e3b','#697a48','#526c43'][j%3],foliage);
        leaf.rotation.set(Math.cos(a)*.48,a,Math.sin(a)*.50);
        if(j===11) brush=foliage.worldToLocal(leaf.localToWorld(new T.Vector3(1,0,0)));
      }
      merge(foliage);
    }
    objects.add('plant-'+(i+1),'plant',plant,0,0,amount=>{
      if(foliage) foliage.rotation.z=amount*.105;
    }).touch(foliage,brush.x,brush.y,brush.z);
  }
  let pictureNumber=0;
  function gallery(x,y,z,w,h,angle,name) {
    const group=new T.Group();
    group.position.set(x,y,z);group.rotation.y=angle;root.add(group);
    block(0,0,0,w+.14,h+.14,.067,walnut,group);
    block(0,0,.041,w+.065,h+.065,.025,'#dbceb0',group);
    block(0,0,.062,w,h,.016,decor.picture(name),group);
    frame(0,0,.074,w+.14,h+.14,gold,group);
    const length=Math.max(.12,y-h/2-1.25), rail=-h/2-.065;
    round(w*.32,rail-length/2,.08,.007,length,.007,gold,group);
    ball(w*.32,rail-length,.08,.022,.030,.020,gold,group);
    objects.add('picture-'+(++pictureNumber),name==='courtyard'?'courtyard':'madrid',group,0,.16,amount=>{
      group.rotation.z=.09*amount;
    },1.60).touch(group,w*.32,rail-length,.099);
  }
  gallery(-6.8,2.35,5.10,1.34,1.54,Math.PI,'courtyard');
  gallery(-.55,2.35,5.10,2.32,1.22,Math.PI,'alcala');
  gallery(6.72,2.5,5.10,1.64,.87,Math.PI,'alcala');
  gallery(-.01,2.17,-5.10,.83,.95,0,'courtyard');
  gallery(-3.65,2.32,2.8,1.52,.81,Math.PI/2,'alcala');
  gallery(-8.85,2.36,.23,1.7,.91,Math.PI/2,'alcala');
  // Worktop, stone splashback, recessed sink and brass fittings in the kitchen.
  const kitchen=furniture(8.49,-.86,.78,3.26,false,1.01);
  kitchen.userData.placementSurface=true;
  const releaseShutters=fitCupboards(kitchen,cabinetTools);
  block(0,.984,0,.85,.067,3.30,stone,kitchen);
  block(.37,1.39,0,.035,.77,3.28,tiles,kitchen);
  block(-.04,1.025,.68,.54,.026,.72,'#9c9d91',kitchen);
  block(-.04,1.045,.68,.43,.014,.59,'#514f43',kitchen);
  const pipe=new T.CatmullRomCurve3([new T.Vector3(.23,1.025,.69),new T.Vector3(.23,1.32,.69),new T.Vector3(.12,1.36,.69),new T.Vector3(.04,1.27,.69)]);
  shape(new T.TubeGeometry(pipe,16,.018,8,false),0,0,0,1,1,1,gold,kitchen);
  const faucet=groupAt(kitchen);
  const waterMaterial=new T.MeshPhysicalMaterial({color:'#b8deeb',roughness:.14,transparent:true,opacity:.65,depthWrite:false});
  const stream=round(.04,1.161,.69,.015,.214,.015,waterMaterial,faucet);
  stream.name='Tap water';
  const knobs=[];
  for(const knobZ of [.54,.84]){
    round(-.247,1.051,knobZ,.037,.067,.037,detail.brass,kitchen);
    knobs.push(block(-.247,1.089,knobZ,.087,.018,.026,detail.brass,faucet));
  }
  objects.add('kitchen-tap','tap',kitchen,-.28,.68,amount=>{
    stream.visible=amount>.015;stream.scale.x=stream.scale.z=.015*amount;
    knobs[0].rotation.y=amount*Math.PI*.61;
  }).touch(faucet,-.247,1.10,.54);
  detail.rim(kitchen,-.045,1.054,.68,.031,.005).rotation.x=Math.PI/2;
  for(let i=-1;i<=1;i++)block(-.045+i*.011,1.054,.68,.004,.003,.042,detail.brass,kitchen);
  const pot=groupAt(kitchen,-.04,1.02,-.91);
  const scannedPot=decor.furnish(pot,'brass_pot_02',0,0,0,.42,.29,.43);
  if(!scannedPot) {
    round(0,.12,0,.19,.24,.19,detail.brass,pot);
    detail.rim(pot,0,.244,0,.192,.013).rotation.x=Math.PI/2;
    merge(pot);
  }
  objects.add('brass-pot','pot',kitchen,-.20,-.91,amount=>{pot.rotation.z=.045*amount;}).touch(pot,scannedPot ? -.1668 : -.19,.17,0);
  objects.add('china-shelf','cups',kitchen,-.26,.10);
  // The oak display shelf sits above the splashback and leaves the sink clear.
  for(const y of [1.95,2.55]) {
    block(.21,y,0,.33,.064,3.12,walnut,kitchen);
    for(const z of [-1.23,1.23]) block(.28,y-.09,z,.19,.16,.045,gold,kitchen);
  }
  for(let i=0;i<6;i++) china(kitchen,.18,1.989+i*.012,-.98,.145);
  for(const z of [-.15,.18,.52]) {
    const cup=[new T.Vector2(.027,0),new T.Vector2(.049,.008),new T.Vector2(.073,.072),new T.Vector2(.079,.158),new T.Vector2(.074,.160),new T.Vector2(.067,.067),new T.Vector2(.024,.017)];
    shape(new T.LatheGeometry(cup,32),.17,1.985,z,1,1,1,porcelain,kitchen);
    detail.rim(kitchen,.17,2.124,z,.077,.0023,glaze).rotation.x=Math.PI/2;
    const handle=shape(new T.TorusGeometry(.052,.012,8,14),.17,2.115,z+.091,1,1,1,porcelain,kitchen);
    handle.rotation.y=Math.PI/2;
  }
  if(!decor.furnish(kitchen,'ceramic_vase_02',.15,2.585,.72,.21,.30,.21)) {
    ball(.15,2.704,.72,.105,.115,.105,glaze,kitchen);
    round(.15,2.81,.72,.044,.104,.044,glaze,kitchen);
  }
  function loose(name,x,y,z,w,h,d,mass,model,color) {
    const group=new T.Group();
    group.name=name;group.position.set(x,y+h/2,z);
    if(!model || !decor.furnish(group,model,0,-h/2,0,w,h,d,0,model==='binder_notebook' ? 'binder_notebook_closed' : null)) {
      if(name==='sketchbook') book(group,0,0,0,color,w);
      else round(0,0,0,w/2,h,d/2,color,group);
    }
    root.add(group);props.push({name,group,w,h,d,mass});
  }
  loose('sketchbook',2.93,.936,3.58,.34,.073,.245,.28,'binder_notebook','#624331');
  loose('ceramic vase',-6.87,.936,3.42,.22,.34,.22,.68,'ceramic_vase_02','#7e9087');
  loose('copper kettle',7.88,1.30,3.44,.37,.35,.28,1.15,'vintage_electric_kettle','#a68055');
  const door = new T.Group();
  door.position.set(-3.8, 0, -1.13);
  root.add(door);
  block(0, 1.36, 1.1, .13, 2.72, 2.2, walnut, door);
  for (const y of [.78, 1.99]) block(.075, y, 1.1, .035, .85, 1.74, '#88674a', door);
  ball(.115, 1.17, 1.92, .07, .07, .07, gold, door);
  for(const side of [-1,1]){
    const plate=round(side*.081,1.17,1.92,.083,.021,.083,detail.brass,door);
    plate.rotation.z=Math.PI/2;
    ball(side*.135,1.17,1.92,.064,.058,.060,detail.brass,door);
  }
  for(const y of [.29,1.32,2.44]) {
    round(0,y,.032,.029,.14,.029,detail.brass,door);
    block(.070,y,.10,.018,.13,.15,detail.brass,door);
  }
  block(1.4,1.35,-5.02,.22,.33,.07,detail.brass);
  block(1.4,1.35,-4.977,.144,.216,.021,dark);
  const rocker=new T.Group();rocker.name='Porcelain light switch';rocker.position.set(1.4,1.35,-4.95);root.add(rocker);
  block(0,0,0,.091,.161,.046,cream,rocker);
  for(const y of [1.216,1.485]) detail.screw(architecture,1.4,y,-4.982,.013);
  // Sliding pantry panel conceals the narrow chart room in the kitchen.
  const panel = new T.Group();
  panel.position.set(7.48, 0, -3.91);
  root.add(panel);
  block(0, 1.42, 0, 2.82, 2.84, .12, teal, panel);
  frame(0, 1.46, .075, 2.48, 2.45, trim, panel);
  for (const y of [.45, 1.3, 2.16]) block(0, y, .12, 2.58, .08, .26, walnut, panel);
  for (let i=0;i<9;i++) {
    // Keep the recipe ribbon clear of the dining chair even when the pantry slides open.
    const x=i===1 ? -.11 : -.87+i%3*.69,y=.54+Math.floor(i/3)*.85;
    const volume=i===1 ? groupAt(panel,x,y,.15) : null;
    book(volume || panel,volume ? 0 : x,volume ? 0 : y,volume ? 0 : .15,['#986e4b','#4e695c','#918565'][i%3]);
    if(volume) {
      volume.name='Pantry recipe book';
      block(.09,-.003,.118,.025,.003,.084,'#be633f',volume);
      merge(volume);
      objects.add('recipe-books','recipes',panel,x,.39,amount=>{volume.position.z=.15+.12*amount;}).touch(volume,.09,0,.152);
    }
  }
  const panelCollider = {
    x: 7.48,
    z: -3.91,
    w: 2.83,
    d: .18
  };
  const nightstand=table(landmarks.shell.x,-2.53,.54,.42,.66);
  nightstand.name='Bedside keepsake table';
  // The navigation instrument sits on a bracketed wall shelf in the chart alcove.
  const chartShelf=furniture(landmarks.star.x,-4.78,.56,.67,false,.65);
  chartShelf.name='Chart shelf';
  block(0,.630,0,.56,.040,.67,walnut,chartShelf);
  for(const x of [-.185,.185]) {
    block(x,.459,-.354,.037,.348,.060,walnut,chartShelf);
    const brace=block(x,.465,-.120,.026,.49,.026,gold,chartShelf);
    brace.rotation.x=.94;
    block(x,.602,-.10,.035,.022,.53,walnut,chartShelf);
  }
  const collectibles = {};
  for (const id of ['shell', 'compass', 'star', 'passage', 'bed']) {
    const {
      x,
      z
    } = landmarks[id];
    const g = new T.Group();
    g.name={shell:'Garden shell',compass:'Pocket compass',star:'Brass sextant',bed:'Memory box',passage:'Pantry latch'}[id];
    if(id==='compass') detail.compass(g);
    else if(id==='shell') detail.shell(g);
    else if(id==='bed') detail.chest(g);
    else if(id==='star') detail.sextant(g);
    else {
      panel.add(g);
      g.position.set(x-panel.position.x,1.16,.19);
      block(0,.02,0,.085,.14,.025,detail.brass,g);
      detail.rim(g,0,-.06,.035,.050,.008);
      detail.screw(g,0,.07,.015,.009);
    }
    if (id === 'compass') placeOnFurniture(g, desk, landmarks[id], .93);
    else if (id === 'bed') placeOnFurniture(g, bed, landmarks[id], .90);
    else if (id === 'shell') placeOnFurniture(g,nightstand,landmarks[id],.74);
    else if (id === 'star') placeOnFurniture(g,chartShelf,landmarks[id],.65);
    collectibles[id] = g;
    if(id!=='passage') {
      const bounds=new T.Box3().setFromObject(g,true);
      g.userData.collider={x:(bounds.min.x+bounds.max.x)/2,z:(bounds.min.z+bounds.max.z)/2,
        w:bounds.max.x-bounds.min.x,d:bounds.max.z-bounds.min.z,smallProp:true};
    }
  }
  function merge(group) {
    group.updateMatrixWorld(true);
    const buckets = new Map();
    for (const m of [...group.children]) {
      if (!m.isMesh || m.isInstancedMesh) continue;
      const a = buckets.get(m.material) || [];
      const baked=m.geometry.clone();
      if(m.geometry===box && m.material.userData.tileMetres) boxUV(baked,m.scale,m.material.userData.tileMetres);
      a.push(baked.applyMatrix4(m.matrix));
      if (![box,sphere,cylinder,cone].includes(m.geometry)) m.geometry.dispose();
      buckets.set(m.material, a);
      group.remove(m);
    }
    for (const [m, geos] of buckets) {
      const merged = mergeGeometries(geos);
      const mesh = new T.Mesh(merged, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      geos.forEach(g => g.dispose());
    }
  }
  merge(collectibles.compass);
  merge(collectibles.bed);
  for (const g of [...root.children]) if (g.isGroup) merge(g);
  const lighting=dressLight(root,obstacles,windows,daylight);
  return {
    root,study,cooking,tv,entryway,
    lighting, objects, dryStorage,kitchenFood,
    floorAt(x,z) {
      const covers = mesh => Math.abs(x-mesh.position.x) <= mesh.scale.x/2
        && Math.abs(z-mesh.position.z) <= mesh.scale.z/2;
      return covers(rug) ? 'rug' : covers(kitchenFloor) ? 'tile' : 'wood';
    },
    physics: createHousePhysics(props,obstacles,door,panel),
    obstacles,
    buoyant,
    door,
    panel,
    panelCollider,rocker,blotter,
    parentGrips:{Mother:objects.contact('stacked-plates'), Father:touchPoint(architecture,1.60,1.245,-4.72)},
    collectibles, restSites,
    dispose() {
      kitchenFood.dispose();
      root.traverse(o => {
        if (o.userData.sharedScan) return;
        o.geometry?.dispose();
        o.material?.dispose();
      });
      releaseShutters();
      tv.dispose();
      lighting.dispose();
      decor.dispose();
      texture.dispose();
      [box, sphere, cylinder, cone].forEach(g => g.dispose());
    }
  };
}
