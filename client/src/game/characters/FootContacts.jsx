import React, {useEffect, useMemo} from 'react';
import {useFrame} from '@react-three/fiber';
import {CanvasTexture, Group, InstancedMesh, MeshBasicMaterial, PlaneGeometry, Vector3} from 'three';

export function FootContacts({actors, simulation}) {
  const contacts = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const radial = ctx.createRadialGradient(32,32,0,32,32,32);
    radial.addColorStop(0, 'rgba(23,19,14,.58)');
    radial.addColorStop(.35, 'rgba(23,19,14,.38)');
    radial.addColorStop(1, 'rgba(23,19,14,0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0,0,64,64);
    const texture = new CanvasTexture(canvas);
    const material = new MeshBasicMaterial({map:texture, transparent:true, depthWrite:false, toneMapped:false});
    const mesh = new InstancedMesh(new PlaneGeometry(1,1),material,8);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return {texture, mesh, stamp:new Group(), sole:new Vector3(), feet:new WeakMap()};
  }, []);
  useEffect(() => () => {
    contacts.mesh.geometry.dispose();
    contacts.mesh.material.dispose();
    contacts.mesh.dispose();
    contacts.texture.dispose();
  }, [contacts]);
  useFrame(() => {
    const {mesh,stamp} = contacts;
    const level = simulation.departureView ? 0 : simulation.height;
    mesh.visible = level < .38;
    if (!mesh.visible) return;
    mesh.material.opacity = 1 - level/.38;
    let count = 0;
    for (const ref of actors) {
      const actor = ref.current;
      if (!actor?.visible || actor.userData.clip==='Boat' || actor.userData.departureOpacity<.12) continue;
      let feet=contacts.feet.get(actor);
      if (!feet) {
        feet=['LeftFoot','RightFoot'].map(name=>actor.getObjectByName(name));
        if (feet.some(foot=>!foot)) continue;
        contacts.feet.set(actor,feet);
      }
      for (const foot of feet) {
        foot.getWorldPosition(contacts.sole);
        const lift=contacts.sole.y-level;
        if (lift>.33) continue;
        const contact=1-Math.max(0,lift-.09)*2.6;
        stamp.position.set(contacts.sole.x,Math.max(.037,level+.009),contacts.sole.z);
        stamp.rotation.set(-Math.PI/2,0,actor.rotation.y);
        stamp.scale.set(.23*contact,.34*contact,1);
        stamp.updateMatrix();
        mesh.setMatrixAt(count++,stamp.matrix);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={contacts.mesh}/>;
}
