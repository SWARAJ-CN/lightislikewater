import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { landmarks } from '../../../../shared/game-data/chapters.js';
import { interior, boxUV } from './interior.js';
import {keepsakes} from './keepsakes.js';
import { dressLight } from './roomLight.js';
import { createHousePhysics } from '../mechanics/housePhysics.js';
export function buildApartment(images, models) {
  const decor=interior(images, models);
  const plaster=decor.surface('plaster','#edf0df',2.4,.28),
    oak=decor.surface('parquet','#ffffff',2.6,.52),
    stone=decor.surface('marble','#f8f2df',1.1,.23),
    tiles=decor.surface('tile','#fff9e9',1.35,.45),
    fabric=decor.surface('linen','#f5e8ce',.48,.42),
    quilt=decor.surface('linen','#89afad',.48,.52),
    rugCloth=decor.surface('jacquard','#fff3de',1.15,.46);
  const props=[];

  const root = new T.Group(),
    architecture = new T.Group(),
    obstacles = [],
    buoyant = [],
    materials = new Map(),
    walls = [];
  root.add(architecture);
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
  block(6.4,.001,0,5.1,.012,10.45,tiles);
  const windows=[-6.25,-1.4,1.94,6.22], opening=.825;
  solid(0,-5.25,18,.15);
  block(0,.63,-5.25,18,1.26,.15,plaster);
  block(0,4.60,-5.25,18,.7,.15,plaster);
  let left=-9;
  for(const right of [...windows.map(x=>x-opening),9]) {
    block((left+right)/2,2.76,-5.25,right-left,3.02,.15,plaster);
    left=right+2*opening;
  }
  for(const [y,h,material] of [[.46,.92,walnut],[.95,.08,trim],[4.66,.13,cream]]) block(0,y,-5.20,18,h,.18,material);
  wall(0, 5.25, 18, .15);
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
    frame(x, .5, 5.14, .72, .63, trim);
  }
  // French windows, sculpted curtains, city silhouettes and brass mullions.
  function windowSet(x, w) {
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
      const drape=shape(geo,x,1.03,-4.79,1,1,1,quilt);
      drape.material.side=T.DoubleSide;
      block(x+sign*1.02,2.08,-4.71,.30,.035,.09,gold);
    }
    block(x, 4.32, -4.82, w + .74, .1, .18, gold);
  }
  for (const x of [-6.25, -1.4, 1.94, 6.22]) windowSet(x, 1.65);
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
    if(scan && decor.furnish(g,scan,0,0,0,w,h+.08,d)) return g;
    legs(g, w - .15, d - .15, h);
    block(0, h, 0, w, .12, d, walnut, g);
    block(0, h + .067, 0, w - .04, .025, d - .04, '#90714d', g);
    return g;
  }
  function lamp(x, y, z, g) {
    round(x, y + .055, z, .18, .09, .18, gold, g);
    round(x, y + .34, z, .035, .58, .035, gold, g);
    shape(cone, x, y + .68, z, .28, .34, .28, '#e9c58a', g, true);
    ball(x, y + .875, z, .04, .055, .04, gold, g);
  }
  function chair(x, z, angle = 0) {
    const g = furniture(x,z,.82,.82,false,.53);
    g.userData.pushable=true;
    g.rotation.y = angle;
    if (decor.furnish(g,'dining_chair_02',0,0,0,.75,1.03,.72)) return;
    legs(g, .56, .56, .46);
    block(0, .48, 0, .76, .16, .7, walnut, g);
    block(0, .59, -.01, .68, .11, .62, '#687364', g);
    block(0, .92, -.31, .69, .65, .12, walnut, g);
    block(0, .95, -.235, .53, .4, .05, '#627569', g);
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
  chair(2.7, -2.5, -.48);
  const side = table(3.08, 3.35, .87, .75,.85,false,'side_table_01');
  if(!decor.furnish(side,'vintage_oil_lamp',.02,.93,-.08,.25,.53,.25)) lamp(0,.93,0,side);
  const photo = table(-3.08, 3.42, 1.05, .76,.85,false,'side_table_01');
  const detail=keepsakes({block,ball,round,shape,decor,walnut,cream});
  detail.portrait(photo);
  function book(g,x,y,z,c,w=.33) {
    block(x,y,z,w-.014,.045,.227,cream,g);
    for(const sign of [-1,1]) block(x,y+sign*.029,z,w,.010,.248,c,g);
    block(x-w/2+.013,y,z,.026,.067,.248,c,g);
    for(const dz of [-.088,-.072,.072,.088])block(x-w/2+.011,y+.032,z+dz,.029,.005,.006,gold,g);
    for(const dy of [-.010,.002,.012])block(x+.002,y+dy,z+.114,w-.025,.0014,.0018,'#b7a785',g);
    block(x+.015,y+.035,z,w*.42,.003,.033,trim,g);
  }
  const bookshelf = furniture(-3.22, -3.65, .75, 1.6,false,2.45);
  for (const y of [.17, .9, 1.64, 2.35]) block(0, y, 0, .67, .085, 1.55, walnut, bookshelf);
  for (const z of [-.76, .76]) block(0, 1.25, z, .68, 2.5, .1, dark, bookshelf);
  for(let n=0;n<24;n++){
    const base=.222+Math.floor(n/8)*.73,z=-.61+n%8*.17,h=.44+rand()*.16;
    const leather=['#714a39','#475d50','#967146','#6a4942','#364c59'][n%5];
    block(0,base+h/2,z,.48,h,.112,cream,bookshelf);
    for(const sign of [-1,1])block(0,base+h/2,z+sign*.059,.51,h+.009,.008,leather,bookshelf);
    block(.246,base+h/2,z,.035,h+.009,.126,leather,bookshelf);
    for(const rise of [.13,.20,.83,.89])block(.265,base+rise*h,z,.005,.006,.117,trim,bookshelf);
    block(.266,base+.65*h,z,.006,.065,.089,dark,bookshelf);
    for(const rise of [.63,.67])block(.270,base+rise*h,z,.003,.004,.061,trim,bookshelf);
  }
  const bed = furniture(-6.72, -3.67, 2.35, 1.78,false,.87);
  if(decor.furnish(bed,'vintage_day_bed',0,0,0,2.35,.95,1.72)) {
    decor.furnish(bed,'throw_pillows_01',-.71,.61,0,1.32,.32,.44,Math.PI/2);
  } else {
  legs(bed, 2.06, 1.5, .35);
  block(0, .46, 0, 2.35, .32, 1.78, walnut, bed);
  block(0, .69, 0, 2.3, .24, 1.74, cream, bed);
  block(.43, .85, 0, 1.42, .1, 1.76, quilt, bed);
  block(-.82, .90, 0, .48, .17, 1.28, fabric, bed);
  block(-1.17, .82, 0, .12, 1.02, 1.84, walnut, bed);
  }
  const desk = table(-7.5, 3.45, 2.12, .8);
  if(!decor.furnish(desk,'vintage_oil_lamp',-.68,.93,0,.24,.49,.24)) lamp(-.68,.94,0,desk);
  book(desk, .1, .98, 0, '#76623d');
  chair(-6.4, 2.5, Math.PI);
  const cabinet = furniture(7.45, 3.46, 2.5, .82,false,1.295);
  if(!decor.furnish(cabinet,'vintage_wooden_drawer_01',0,0,0,2.5,1.295,.84,Math.PI)) {
  block(0, .62, 0, 2.5, 1.19, .82, '#62796b', cabinet);
  block(0, 1.24, 0, 2.58, .11, .92, stone, cabinet);
  for (const x of [-.79, 0, .79]) {
    block(x, .65, -.43, .7, .9, .055, '#798777', cabinet);
    ball(x + .18, .82, -.49, .04, .04, .04, gold, cabinet);
  }
  }
  decor.furnish(cabinet,'mantel_clock_01',-.28,1.30,.04,.48,.44,.17,Math.PI);
  const porcelain=new T.MeshStandardMaterial({color:'#e7e1d3',roughness:.24});
  const glaze=new T.MeshStandardMaterial({color:'#385a72',roughness:.26});
  function china(g,x,y,z,r) {
    const profile=[[.002,0],[.50,0],[.69,.022],[.87,.079],[1,.10],[1,.123],[.93,.139],[.72,.078],[.50,.031],[.002,.031]];
    shape(new T.LatheGeometry(profile.map(([w,h])=>new T.Vector2(w*r,h*r)),48),x,y,z,1,1,1,porcelain,g);
    detail.rim(g,x,y+r*.129,z,r*.955,r*.008,glaze).rotation.x=Math.PI/2;
  }
  for(let i=0;i<4;i++) china(cabinet,-.78,1.300+i*.018,0,.235);
  const dining = table(6.5, -2.95, 1.7, 1.03,.85,false,'dining_table');
  round(0, .99, 0, .23, .17, .23, '#97a085', dining);
  for (let i = 0; i < 4; i++) ball((rand() - .5) * .23, 1.12, (rand() - .5) * .23, .08, .08, .08, '#ab7840', dining);
  chair(5.3, -3.2, 1.5);
  const atlas = table(-2.66, -1.55, .75, .65, .51, true);
  book(atlas, 0, .63, 0, '#546e65', .5);
  // Brass sconces, a carved ceiling rose, terracotta plants and framed landscapes.
  for (const x of [-7.9, -3.15, .25, 3.25, 8.15]) {
    block(x, 2.48, -5.08, .2, .33, .1, gold);
    block(x, 2.48, -4.92, .055, .055, .3, gold);
    ball(x, 2.65, -4.80, .135, .19, .135, '#ffe4ab', architecture, true);
    round(x, 2.44, -4.8, .11, .09, .11, gold);
  }
  block(0, 4.95, 0, 18, .16, 10.5, '#b4ac8e');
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
      ball(x + dx, 4.31, dz, .083, .14, .083, '#ffe1a2', architecture, true);
    }
  }
  for (const [x, z] of [[2.98, -4.58], [-8.45, 3.95], [8.37, .9]]) {
    solid(x,z,.6,.6,1.35);
    if (decor.furnish(root,'potted_plant_01',x,0,z,.65,1.35,.65)) continue;
    shape(cone, x, .28, z, .32, .53, .32, '#936d53').rotation.z = Math.PI;
    round(x, .54, z, .34, .09, .34, '#a47d5e');
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4,
        r = .18 + rand() * .14,
        h = .34 + rand() * .38;
      const leaf = ball(x + Math.cos(a) * r, .65 + h * .55, z + Math.sin(a) * r, .075, h, .04, ['#425e3b', '#697a48', '#526c43'][i % 3]);
      leaf.rotation.set(Math.cos(a) * .48, a, Math.sin(a) * .50);
    }
  }
  function gallery(x,y,z,w,h,angle,name) {
    const group=new T.Group();
    group.position.set(x,y,z);group.rotation.y=angle;root.add(group);
    block(0,0,0,w+.14,h+.14,.067,walnut,group);
    block(0,0,.041,w+.065,h+.065,.025,'#dbceb0',group);
    block(0,0,.062,w,h,.016,decor.picture(name),group);
    frame(0,0,.074,w+.14,h+.14,gold,group);
  }
  gallery(-6.8,2.35,5.10,1.34,1.54,Math.PI,'courtyard');
  gallery(-.55,2.35,5.10,2.32,1.22,Math.PI,'alcala');
  gallery(6.72,2.5,5.10,1.64,.87,Math.PI,'alcala');
  gallery(-.01,2.17,-5.10,.83,.95,0,'courtyard');
  gallery(-3.65,2.32,2.8,1.52,.81,Math.PI/2,'alcala');
  gallery(-8.85,2.36,.23,1.7,.91,Math.PI/2,'alcala');
  // Worktop, stone splashback, recessed sink and brass fittings in the kitchen.
  const kitchen=furniture(8.49,-.86,.78,3.26,false,1.01);
  block(0,.49,0,.75,.94,3.23,'#62756b',kitchen);
  block(0,.984,0,.85,.067,3.30,stone,kitchen);
  block(.37,1.39,0,.035,.77,3.28,tiles,kitchen);
  for(const z of [-1.16,-.39,.39,1.16]) {
    block(-.393,.50,z,.045,.74,.70,walnut,kitchen);
    block(-.424,.74,z,.04,.032,.18,gold,kitchen);
  }
  block(-.04,1.025,.68,.54,.026,.72,'#9c9d91',kitchen);
  block(-.04,1.045,.68,.43,.014,.59,'#514f43',kitchen);
  const pipe=new T.CatmullRomCurve3([new T.Vector3(.23,1.025,.69),new T.Vector3(.23,1.32,.69),new T.Vector3(.12,1.36,.69),new T.Vector3(.04,1.27,.69)]);
  shape(new T.TubeGeometry(pipe,16,.018,8,false),0,0,0,1,1,1,gold,kitchen);
  for(const knobZ of [.54,.84]){
    round(.23,1.051,knobZ,.037,.067,.037,detail.brass,kitchen);
    block(.23,1.089,knobZ,.087,.018,.026,detail.brass,kitchen);
  }
  detail.rim(kitchen,-.045,1.054,.68,.031,.005).rotation.x=Math.PI/2;
  for(let i=-1;i<=1;i++)block(-.045+i*.011,1.054,.68,.004,.003,.042,detail.brass,kitchen);
  decor.furnish(kitchen,'brass_pot_02',-.04,1.02,-.91,.42,.29,.43);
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
  decor.furnish(kitchen,'ceramic_vase_02',.15,2.585,.72,.21,.30,.21);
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
  if(!models) for (let i = 0; i < 7; i++) {
    block(-6.7 + i * .16, .913, -3.67, .028, .012, 1.69, i % 2 ? cream : trim);
  }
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
  for (let i = 0; i < 9; i++) book(panel, -.87 + i % 3 * .69, .54 + Math.floor(i / 3) * .85, .15, ['#986e4b', '#4e695c', '#918565'][i % 3]);
  const panelCollider = {
    x: 7.48,
    z: -3.91,
    w: 2.83,
    d: .18
  };
  const collectibles = {};
  for (const id of ['shell', 'compass', 'star', 'passage', 'bed']) {
    const {
      x,
      z
    } = landmarks[id];
    const g = new T.Group();
    g.position.set(x, .78, z);
    root.add(g);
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
    collectibles[id] = g;
    if(id!=='passage') {
      const bounds=new T.Box3().setFromObject(g);
      g.userData.collider={x:(bounds.min.x+bounds.max.x)/2,z:(bounds.min.z+bounds.max.z)/2,
        w:bounds.max.x-bounds.min.x,d:bounds.max.z-bounds.min.z};
    }
  }
  function merge(group) {
    group.updateMatrixWorld(true);
    const buckets = new Map();
    for (const m of [...group.children]) {
      if (!m.isMesh) continue;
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
  for (const g of [...root.children]) if (g.isGroup) merge(g);
  const lighting=dressLight(root,obstacles,windows);
  return {
    root,
    lighting,
    physics: createHousePhysics(props,obstacles,door,panel),
    obstacles,
    buoyant,
    door,
    panel,
    panelCollider,rocker,
    collectibles,
    dispose() {
      root.traverse(o => {
        if (o.userData.sharedScan) return;
        o.geometry?.dispose();
        o.material?.dispose();
      });
      lighting.dispose();
      decor.dispose();
      texture.dispose();
      [box, sphere, cylinder, cone].forEach(g => g.dispose());
    }
  };
}
