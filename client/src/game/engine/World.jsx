import { asset } from '../../services/assets.js';
import React, { useMemo, useEffect, useRef } from 'react';
import * as T from 'three';
import { useFrame, useThree, useLoader } from '@react-three/fiber';
import gsap from 'gsap';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import { useGLTF } from '@react-three/drei/core/Gltf.js';
import { FootContacts } from '../characters/FootContacts.jsx';
import { Actor } from '../characters/Cast.jsx';
import { imageNames,modelNames } from '../environments/interior.js';
import { buildApartment } from '../environments/apartment.js';
import { OpeningStage } from '../opening/OpeningStage.jsx';
import { simulation, stepWorld } from './simulation.js';
import { makeTide, dust } from '../effects/tide.js';
import { makeBoat, school } from '../mechanics/voyage.js';
import { attachInput, input } from '../controls/input.js';
import { useGame } from '../../store/game.js';
const get = useGame.getState;
const cmp = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
function release(obj) {
  obj.traverse(o => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
}
export function World({opening}) {
  const cast = useGLTF(['/models/toto.glb', '/models/joel.glb', '/models/mother.glb', '/models/father.glb'].map(asset), false, false);
  const {
      camera,
      gl,
      scene
    } = useThree(),
    level = useGame(s => s.save.level);
  const images=useLoader(T.TextureLoader,imageNames.map(n=>asset('/interior/'+n+'.webp')));
  const environment=useLoader(HDRLoader,asset('/interior/studio.hdr'));
  const carpColor=images[imageNames.indexOf('carp')],carpRelief=images[imageNames.indexOf('carp-normal')];
  const models=useGLTF(modelNames.map(n=>asset('/models/'+n+'.glb')),false,false);
  const apt = useMemo(()=>buildApartment(Object.fromEntries(imageNames.map((n,i)=>[n,images[i]])),
    Object.fromEntries(modelNames.map((n,i)=>[n,models[i]]))), [...images,...models]),
    tide = useMemo(()=>makeTide(apt.dryStorage), [apt]),
    dusts = useMemo(dust, []),
    boat = useMemo(()=>makeBoat(images[imageNames.indexOf('oiled-timber')]), [images[imageNames.indexOf('oiled-timber')]]),
    fish = useMemo(()=>school(carpColor,carpRelief), [carpColor,carpRelief]);
  const toto = useRef(),
    joel = useRef(),
    mother = useRef(),
    father = useRef(),
    marker = useRef(),
    sun = useRef(),
    bounce = useRef();
  const sim = useMemo(() => simulation(get().save), []);
  useEffect(() => {
    environment.mapping=T.EquirectangularReflectionMapping;
    scene.environment=environment;
    scene.environmentIntensity=.52;
    function releaseWorld() {
      sim.departureView?.restore();sim.departureView=null;
      if(scene.environment===environment) scene.environment=null;
      apt.dispose(); dusts.dispose(); tide.dispose(); release(boat); release(fish.root);
    }
    if (opening) {
      scene.background=new T.Color('#0b1729');
      scene.fog=new T.FogExp2('#193249',.055);
      scene.environmentIntensity=.25;
      useGame.setState({ready:true});
      return releaseWorld;
    }
    const remove = attachInput(gl.domElement);
    input.yaw = 0;
    scene.background = new T.Color('#6b827a');
    scene.fog = new T.FogExp2('#a29e82', .03);
    const pos = sim.p;
    camera.position.set(pos.x + .1, 3.1, Math.min(4.9, pos.z + 2.8));
    camera.lookAt(pos.x, 1.1, pos.z);
    useGame.setState({
      ready: true
    });
    const tween = gsap.to(sim.entry, {
      w: 0,
      duration: 1.8,
      ease: 'power2.out'
    });
    const savePoint = () => {
      const s = get();
      if (s.playing && s.save.level === level && !s.completion && cmp(sim.p, {
        x: s.save.pos[0],
        z: s.save.pos[1]
      }) > .09) s.patchSave({
        pos: [sim.p.x, sim.p.z]
      });
    };
    const sub = useGame.subscribe((s, prev) => {
      if (s.modal && s.modal !== prev.modal && s.modal !== 'complete' && s.modal !== 'intro') savePoint();
    });
    window.addEventListener('pagehide', savePoint);
    return () => {
      remove();
      sub();
      tween.kill();
      window.removeEventListener('pagehide', savePoint);
      releaseWorld();
    };
  }, []);
  useFrame((_, dt) => !opening && stepWorld({
    sim,
    apt,
    tide,
    dusts,
    boat,
    fish,
    toto,
    joel,
    mother,
    father,
    marker,
    sun,
    bounce,
    camera,
    level
  }, dt), -1);
  return <><primitive object={apt.root} /><primitive object={tide.surface} /><primitive object={tide.ripples} /><primitive object={dusts.root} /><primitive object={boat} /><primitive object={fish.root} />
 <hemisphereLight args={opening ? ['#c3daff','#a07968',.87] : ['#e5eef3', '#a39483', 1.32]} /><directionalLight ref={sun} position={[2, 4.9, -3.9]} color="#ffe8c6" castShadow={get().settings.quality !== 'Low'} shadow-mapSize-width={get().settings.quality === 'High' ? 2048 : 1024} shadow-mapSize-height={get().settings.quality === 'High' ? 2048 : 1024} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={7} shadow-camera-bottom={-7} shadow-normalBias={.025} /><pointLight ref={bounce} position={[.5, 1.4, 0]} color="#ffc26a" distance={13} />
 {opening ? <OpeningStage clock={opening} world={{apt, tide, dusts, boat, fish, toto, joel, mother, father, marker, sun, bounce}} /> : <FootContacts actors={[toto,joel,mother,father]} simulation={sim}/>}
 <Actor source={cast[0]} handle={toto} /><Actor source={cast[1]} handle={joel} /><Actor source={cast[2]} handle={mother} position={[6.5, 0, 3]} /><Actor source={cast[3]} handle={father} position={[2.9, 0, -3.9]} />
 <group ref={marker}><mesh><octahedronGeometry args={[.18]} /><meshBasicMaterial color="#ffe299" /></mesh><mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.24, .012, 6, 28]} /><meshBasicMaterial color="#e8b258" /></mesh></group></>;
}
