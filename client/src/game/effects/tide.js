import * as T from 'three';
import {hullProfileSamples} from '../mechanics/hull.js';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {positionWorld,uniformArray,vec4,step, positionLocal, uniform, sin, cos, vec3, float, mix, abs, pow, clamp, length, vec2, smoothstep, exp, Fn, If, Loop, Break, bool} from 'three/tsl';

function outsideStorage(boxes) {
  if (!boxes.length) return null;
  // The uniform arrays reference the same bounds the drawer animation updates.
  // Width and height stay fixed as the trays move towards the kitchen aisle.
  const low=uniformArray(boxes.map(box=>box.min));
  const high=uniformArray(boxes.map(box=>box.max));
  const minX=Math.min(...boxes.map(box=>box.min.x));
  const maxY=Math.max(...boxes.map(box=>box.max.y));
  return Fn(()=>{
    const wet=bool(true).toVar('outsideStorage');
    If(positionWorld.x.greaterThanEqual(minX).and(positionWorld.y.lessThanEqual(maxY)),()=>{
      Loop(boxes.length,({i})=>{
        const above=positionWorld.greaterThanEqual(low.element(i)).all();
        const below=positionWorld.lessThanEqual(high.element(i)).all();
        If(above.and(below),()=>{wet.assign(false); Break();});
      });
    });
    return wet;
  })();
}

// Each room has its own reservoir. Doorway exchange delays the flood and the
// advancing wet edge follows the room's floor bounds. TSL emits WGSL or GLSL.
export function makeTide(dryStorage=[]) {
  const surface = new T.Group(),
    time = uniform(0),
    wake = uniform(new T.Vector2()),
    strength = uniform(0);
  const boatInverse=uniform(new T.Matrix4()), boatVisible=uniform(0), profile=uniformArray(hullProfileSamples());
  const local=boatInverse.mul(vec4(positionWorld,1));
  const station=clamp(local.z.add(1.25).div(2.61),0,1).mul(47);
  const index=station.floor().min(46).toInt();
  const hull=mix(profile.element(index),profile.element(index.add(1)),station.sub(index.toFloat()));
  const breadth=clamp(local.y.sub(.035).div(.065),0,1).mul(.57)
    .add(clamp(local.y.sub(.10).div(.10),0,1).mul(.29))
    .add(clamp(local.y.sub(.20).div(hull.g.sub(.20).max(.04)),0,1).mul(.14));
  const dry=step(abs(local.x),hull.r.mul(breadth).add(.004))
    .mul(step(-1.25,local.z)).mul(step(local.z,1.36)).mul(step(local.y,hull.g)).mul(boatVisible);
  const kitchenMask=outsideStorage(dryStorage);
  const rooms = [[-6.38, 5.06], [0, 7.56], [6.38, 5.06]].map(([cx, width], index) => {
    const reach = uniform(0),
      m = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide
      });
    const x = positionLocal.x.add(cx),
      z = positionLocal.y.negate();
    const warp = sin(z.mul(1.7).add(time.mul(.45))).mul(.48);
    const wave = sin(x.mul(5.4).add(z.mul(.9)).add(warp.mul(4)).add(time)).add(cos(z.mul(6).sub(x.mul(.9)).add(time.mul(.77)))).mul(.5);
    const caustic = pow(float(1).sub(abs(wave)), float(13));
    const distance = length(vec2(x, z).sub(wake)),
      rings = sin(distance.mul(10).sub(time.mul(4))).mul(.5).add(.5).pow(11).mul(exp(distance.mul(-.65))).mul(strength);
    const inlet = vec2(index === 1 ? 1.4 : index === 0 ? -3.8 : 3.8, index === 1 ? -5 : 0);
    const inletDist = length(vec2(x, z).sub(inlet)),
      edge = float(1).sub(smoothstep(reach.sub(.6), reach.add(.3), inletDist.add(wave.mul(.2))));
    // Elongated golden window reflections break into flecks along the crests.
    const reflection = pow(abs(cos(x.mul(1.92).add(warp).add(wave.mul(.31)))), float(14)).mul(exp(z.add(5.2).mul(-.21)));
    m.colorNode = mix(vec3(.075, .20, .14), vec3(1.8, 1.02, .26), clamp(caustic.mul(.85).add(rings.mul(.7)).add(reflection.mul(.8)), 0, 1));
    m.opacityNode = float(.4).add(caustic.mul(.42)).mul(edge).mul(float(1).sub(dry));
    if(index===2) m.maskNode=kitchenMask;
    m.positionNode = positionLocal.add(vec3(0, 0, wave.mul(.028)));
    const mesh = new T.Mesh(new T.PlaneGeometry(width, 10.36, index === 1 ? 38 : 26, 48), m);
    mesh.position.x = cx;
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 1;
    surface.add(mesh);
    return {
      mesh,
      reach,
      height: 0,
      front: 0
    };
  });
  const ripples=new T.Group();
  const ringGeometry=new T.RingGeometry(.88,1,32);
  const contacts=Array.from({length:8},()=>{
    const material=new MeshBasicNodeMaterial({color:'#fff0b9',transparent:true,depthWrite:false});
    material.maskNode=kitchenMask;
    const ring=new T.Mesh(ringGeometry,material);
    ring.rotation.x=-Math.PI/2;ring.renderOrder=2;ring.visible=false;
    ripples.add(ring);return ring;
  });
  let cursor=0;
  return {
    surface,ripples,
    setBoat(boat) {
      boatVisible.value=boat.visible?1:0;
      if(boat.visible) {boat.updateWorldMatrix(true,false);boatInverse.value.copy(boat.matrixWorld).invert();}
    },
    bladeEntry(x,z) {
      const ring=contacts[cursor];
      cursor=(cursor+1)%contacts.length;
      ring.position.set(x,this.heightAt(x,z)+.034,z);
      ring.scale.setScalar(.065);ring.userData.age=0;
      ring.material.opacity=.72;ring.visible=true;
    },
    heightAt(x,z) {
      const index=x < -3.8 ? 0 : x>3.8 ? 2 : 1;
      const r=rooms[index], inletX=index===0 ? -3.8 : index===1 ? 1.4 : 3.8;
      const distance=Math.hypot(x-inletX,z-(index===1 ? -5 : 0));
      return r.height*T.MathUtils.smoothstep(r.front-distance,-.3,.6);
    },
    update(t, height, px, pz, dt, open, moving, effectDt=dt) {
      for(const ring of contacts) {
        if(!ring.visible) continue;
        const age=ring.userData.age+=effectDt;
        ring.visible=age<1.05;
        ring.position.y=this.heightAt(ring.position.x,ring.position.z)+.034;
        ring.scale.setScalar(.065+age*.37);
        ring.material.opacity=.72*(1-Math.min(1,age/1.05))**2;
      }
      time.value = t;
      wake.value.set(px, pz);
      strength.value = T.MathUtils.damp(strength.value, moving ? 1 : .12, 2, dt);
      rooms.forEach((r, i) => {
        const target = i === 1 ? height : i === 0 && !open ? 0 : Math.max(0, height - .045);
        r.height = T.MathUtils.damp(r.height, target, i === 1 ? 4 : 1.1, dt);
        r.front = T.MathUtils.damp(r.front, target > .035 ? 13 : 0, 1, dt);
        r.reach.value = r.front;
        r.mesh.visible = r.height > .01;
        r.mesh.position.y = r.height;
      });
    },
    dispose() {
      ringGeometry.dispose(); contacts.forEach(r=>r.material.dispose());
      rooms.forEach(r => {
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
      });
    }
  };
}
export function dust() {
  const g = new T.Group(),
    geo = new T.IcosahedronGeometry(.012, 0),
    m = new T.MeshBasicMaterial({
      color: '#ffe5a1'
    }),
    dots = new T.InstancedMesh(geo, m, 110),
    dummy = new T.Object3D();
  const bubbleGeo = new T.SphereGeometry(.032, 8, 6),
    bubbleMat = new T.MeshStandardMaterial({
      color: '#d9e8ba',
      transparent: true,
      opacity: .35,
      roughness: .12,
      metalness: .3
    }),
    bubbles = new T.InstancedMesh(bubbleGeo, bubbleMat, 30);
  g.add(dots, bubbles);
  const seeds = Array.from({
    length: 110
  }, (_, i) => [Math.sin(i * 51.3) * 8, i * .193 % 1 * 4.6, Math.cos(i * 37.8) * 4.8]);
  return {
    root: g,
    update(t, flood) {
      bubbles.visible = flood;
      seeds.forEach(([x, y, z], i) => {
        dummy.position.set(x + Math.sin(t * .17 + i) * .24, (y + t * (flood ? .17 : .045)) % 4.65, z + Math.cos(t * .2 + i) * .2);
        dummy.scale.setScalar(.55 + .5 * (1 + Math.sin(i + t)));
        dummy.updateMatrix();
        dots.setMatrixAt(i, dummy.matrix);
        if (flood && i < 30) bubbles.setMatrixAt(i, dummy.matrix);
      });
      dots.instanceMatrix.needsUpdate = true;
      if (flood) bubbles.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      [dots, bubbles, geo, m, bubbleGeo, bubbleMat].forEach(o => o.dispose());
    }
  };
}
