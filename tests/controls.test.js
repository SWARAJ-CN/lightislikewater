import test from 'node:test';
import assert from 'node:assert/strict';
import { attachInput, resetInput, input } from '../client/src/game/controls/input.js';
import { useGame } from '../client/src/store/game.js';
test('keyboard, rebinds, orbit, zoom, pause and input cleanup', () => {
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  const canvas = new EventTarget();
  const game = useGame.getState(),
    settings = game.settings;
  useGame.setState({
    playing: true,
    modal: null
  });
  resetInput();
  const detach = attachInput(canvas);
  const send = (dest, type, values) => {
    const e = new Event(type, {
      cancelable: true
    });
    Object.assign(e, values);
    dest.dispatchEvent(e);
  };
  try {
    send(window, 'keydown', {
      code: 'KeyW'
    });
    assert.ok(input.held.has('KeyW'));
    send(window, 'keyup', {
      code: 'KeyW'
    });
    assert.equal(input.held.size, 0);
    game.setSettings({
      keys: {
        ...settings.keys,
        interact: 'KeyG',
        cycleObject: 'KeyN'
      }
    });
    send(window, 'keydown', {
      code: 'KeyG'
    });
    assert.deepEqual(input.actions, ['interact']);
    send(window, 'keydown', {code: settings.keys.household});
    assert.deepEqual(input.actions, ['interact', 'household']);
    send(window, 'keydown', {code: 'KeyN'});
    assert.deepEqual(input.actions, ['interact', 'household', 'cycleObject']);
    send(canvas, 'pointerdown', {
      clientX: 10,
      clientY: 10,
      pointerId: 1
    });
    const yaw = input.yaw;
    send(canvas, 'pointermove', {
      clientX: 35,
      clientY: 30,
      pointerId: 1
    });
    assert.notEqual(input.yaw, yaw);
    const zoom = input.zoom;
    send(canvas, 'wheel', {
      deltaY: 50
    });
    assert.ok(input.zoom > zoom);
    game.open('pause');
    assert.equal(input.actions.length, 0);
    send(window, 'keydown', {
      code: 'Space'
    });
    assert.equal(input.actions.length, 0);
  } finally {
    detach();
    useGame.setState({
      playing: false,
      modal: null,
      settings
    });
    input.yaw = 0;
    input.pitch = .37;
    input.zoom = 4.2;
    globalThis.window = old;
  }
});

import { wheelZoom } from '../client/src/game/controls/input.js';
import { cleanSettings, bindings } from '../shared/game-data/progress.js';
import { createOrbit, cameraClearance, followOrbit } from '../client/src/game/camera/orbit.js';
import { PerspectiveCamera, Vector3 } from 'three';

test('adding the household action preserves older custom bindings including F', () => {
  const {household, ...older} = bindings;
  assert.equal(household, 'KeyF');
  assert.deepEqual(cleanSettings({keys:older}).keys, bindings);
  const custom = {...older, interact:'KeyF', swap:'KeyG'};
  const restored = cleanSettings({keys:custom}).keys;
  assert.deepEqual({...restored, household:undefined}, {...custom, household:undefined});
  assert.ok(!Object.values(custom).includes(restored.household));
});

test('existing custom R bindings survive the addition of the nearby-action selector', () => {
  const {cycleObject, ...legacy} = bindings;
  assert.equal(cycleObject, 'KeyR');
  const restored = cleanSettings({keys: {...legacy, interact: 'KeyR'}}).keys;
  assert.equal(restored.interact, 'KeyR');
  assert.notEqual(restored.cycleObject, 'KeyR');
  assert.equal(new Set(Object.values(restored)).size, Object.keys(bindings).length);
});

test('wheel zoom normalizes line, pixel and page deltas, including fine trackpad motion and large bursts',()=>{
  assert.equal(wheelZoom(3,3,1),wheelZoom(3,48,0));
  const fine=wheelZoom(3,1,0);
  assert.ok(fine>3 && fine<3.005);
  assert.ok(Math.abs(wheelZoom(fine,-1)-3)<1e-10);
  assert.equal(wheelZoom(3,2,2,900),wheelZoom(3,160,0));
  assert.ok(wheelZoom(3,9000)<3.6);
  assert.equal(wheelZoom(1.18,-50),1.18);
  assert.equal(wheelZoom(6,50),6);
});
test('the follow camera retracts before a wall or turned door and recovers its distance smoothly above furniture',()=>{
  const cam=new PerspectiveCamera(59,1.8,.06,60),focus=new Vector3(0,1,0),dir=new Vector3(0,0,1);
  cam.position.set(0,1,4);
  const orbit=createOrbit(4),wall={x:0,z:1.8,w:5,d:.17,h:4.9};
  const safe=cameraClearance(orbit,focus,dir,4,[wall]);
  assert.ok(safe>1.5 && safe<1.65);
  assert.equal(cameraClearance(orbit,focus,dir,4,[{...wall,h:.4}]),4);
  assert.ok(cameraClearance(orbit,focus,dir,4,[{...wall,w:.18,d:2.2,angle:Math.PI/3}])<1.75);
  followOrbit(orbit,cam,focus,0,0,0,1/60,[wall]);
  assert.ok(Math.abs(cam.position.z-safe)<1e-7);
  followOrbit(orbit,cam,focus,0,0,0,1/60,[]);
  assert.ok(cam.position.z>safe && cam.position.z<safe+.1);
  for (let i=0;i<60;i++) followOrbit(orbit,cam,focus,0,0,0,1/60,[]);
  assert.ok(cam.position.z>3.97);
});
test('close orbit keeps the head in front of the near plane on either side of a wall and at a corner',()=>{
  // Chapter I bedroom partition and the exterior wall below the balcony windows.
  const obstacles=[{x:-3.8,z:3.22,w:.13,d:4.05,h:4.9},{x:0,z:-5.25,w:18,d:.15,h:4.9}];
  for (const [x,z,yaw,walls] of [
    [-3.49,2.05,-Math.PI/2,obstacles],[-4.11,2.05,Math.PI/2,obstacles],
    [-1.35,-4.92,Math.PI,obstacles],
    [-3.49,-4.92,-Math.PI*.75,[...obstacles,{...obstacles[0],z:-3.22}]]
  ]) {
    const focus=new Vector3(x,1.25,z),orbit=createOrbit(1.18),camera=new PerspectiveCamera(59,1.6,.06,60);
    camera.position.copy(focus).z+=1.18;
    for(let frame=0;frame<100;frame++) {
      followOrbit(orbit,camera,focus,yaw,.12,0,1/60,walls);
      const ray=camera.position.clone().sub(focus),length=ray.length();
      assert.ok(length>.698,'lens stayed outside the skull during the turn');
      assert.ok(cameraClearance(orbit,focus,ray.normalize(),length,walls)>=length-.001,'wall cuts through the lens');
    }
  }
});
test('open-space portrait zoom reduces perspective magnification while retaining framing throughout the orbit',()=>{
  const focus=new Vector3(0,1.26,0), orbit=createOrbit(1.18), camera=new PerspectiveCamera(59,1.6,.06,60);
  camera.position.set(0,1.26,1.18);
  for(let i=0;i<16;i++) {
    for(let frame=0;frame<100;frame++) followOrbit(orbit,camera,focus,i*Math.PI/8,.15,0,1/60,[]);
    const radius=camera.position.distanceTo(focus);
    assert.ok(radius>1.53 && camera.fov<48);
    assert.ok(Math.abs(radius*Math.tan(camera.fov*Math.PI/360)-1.18*Math.tan(59*Math.PI/360))<.002);
    assert.equal(orbit.yawCorrection,0);
  }
  orbit.zoom=4.2;
  for(let frame=0;frame<100;frame++) followOrbit(orbit,camera,focus,0,.15,0,1/60,[]);
  assert.ok(Math.abs(camera.fov-59)<.002);
});
test('old key maps keep their custom bindings even when V is already assigned',()=>{
  const {mouseLook,...old}=bindings;
  assert.equal(mouseLook,'KeyV');
  assert.equal(cleanSettings({keys:old}).keys.mouseLook,'KeyV');
  const keys=cleanSettings({keys:{...old,interact:'KeyV'}}).keys;
  assert.equal(keys.interact,'KeyV');
  assert.notEqual(keys.mouseLook,'KeyV');
  assert.equal(new Set(Object.values(keys)).size,Object.keys(bindings).length);
});
test('V toggles mouse look, remaps, releases on menus, and preserves drag when lock is denied',async()=>{
  const oldWindow=globalThis.window, original=useGame.getState(), yaw=input.yaw;
  const canvas=new EventTarget(),doc=new EventTarget();
  canvas.ownerDocument=doc;globalThis.window=new EventTarget();
  let requests=0;
  canvas.requestPointerLock=()=>{
    requests++;doc.pointerLockElement=canvas;
    doc.dispatchEvent(new Event('pointerlockchange'));
  };
  doc.exitPointerLock=()=>{
    doc.pointerLockElement=null;
    doc.dispatchEvent(new Event('pointerlockchange'));
  };
  const send=(target,type,fields={})=>target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),fields));
  useGame.setState({playing:true,modal:null,settings:cleanSettings()});
  const detach=attachInput(canvas);
  try {
    send(window,'keydown',{code:'KeyV'});
    send(window,'keydown',{code:'KeyV',repeat:true});
    assert.equal(requests,1);
    assert.equal(useGame.getState().cursorMode,'captured');
    send(doc,'mousemove',{movementX:10,movementY:0});
    const turned=input.yaw;
    assert.ok(Math.abs(turned-yaw+.06)<1e-8);
    send(window,'keydown',{code:'KeyV'});
    assert.equal(doc.pointerLockElement,null);
    send(doc,'mousemove',{movementX:100,movementY:0});
    assert.equal(input.yaw,turned);
    useGame.getState().setSettings({keys:{...bindings,mouseLook:'KeyC'}});
    send(window,'keydown',{code:'KeyV'});
    assert.equal(requests,1);
    send(window,'keydown',{code:'KeyC'});
    useGame.getState().open('pause');
    assert.equal(doc.pointerLockElement,null);
    send(window,'keydown',{code:'KeyC'});
    assert.equal(requests,2);
    useGame.getState().close();
    canvas.requestPointerLock=()=>Promise.reject(Error('Unsupported in this frame'));
    send(window,'keydown',{code:'KeyC'});await Promise.resolve();
    assert.equal(useGame.getState().cursorMode,'unavailable');
    send(canvas,'pointerdown',{clientX:0,clientY:0,pointerId:1});
    send(canvas,'pointermove',{clientX:10,clientY:0,pointerId:1});
    assert.ok(input.yaw<turned);
  } finally {
    detach();input.yaw=yaw;useGame.setState(original,true);globalThis.window=oldWindow;
  }
});
