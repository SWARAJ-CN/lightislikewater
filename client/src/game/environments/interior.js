import * as T from 'three';

const scans = ['plaster','parquet','walnut','linen','tile','jacquard','marble'];
export const imageNames = [...scans.flatMap(name => ['color','normal','rough'].map(channel => name+'-'+channel)), 'madrid','alcala','courtyard','carpet','oiled-timber','family-portrait','carp','carp-normal','compass-dial'];
export const modelNames = ['sofa_02','dining_chair_02','potted_plant_01','vintage_electric_kettle','ceramic_vase_02','vintage_oil_lamp','vintage_day_bed','throw_pillows_01','vintage_wooden_drawer_01','dining_table','side_table_01','binder_notebook','mantel_clock_01','brass_pot_02'];

export function interior(images = {}, models = {}) {
  const owned = [], localTextures = [];
  function surface(name, tint, metres, normal = .5) {
    const map=images[name+'-color'];
    if (!map) return tint;
    const maps = {map,normalMap:images[name+'-normal'],roughnessMap:images[name+'-rough']};
    for (const tex of Object.values(maps)) {
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.anisotropy=4;
    }
    map.colorSpace=T.SRGBColorSpace;
    const material=new T.MeshStandardMaterial({...maps,color:tint,normalScale:new T.Vector2(normal,normal),roughness:.91});
    material.userData.tileMetres=metres;
    owned.push(material);
    return material;
  }
  function picture(name, slice = null) {
    const image=images[name];
    if (!image) return '#a99a79';
    const map=image.clone();
    map.colorSpace=T.SRGBColorSpace;
    if (slice) {map.repeat.set(slice[1],.65);map.offset.set(slice[0],.34);}
    map.needsUpdate=true;
    localTextures.push(map);
    const material=slice ? new T.MeshBasicMaterial({map,color:'#fff2da'}) : new T.MeshStandardMaterial({map,roughness:.88});
    owned.push(material);
    return material;
  }
  function furnish(parent, name, x,y,z, w,h,d, angle=0, detail=null) {
    const source=models[name]?.scene;
    if (!source) return false;
    let object=source.clone(true);
    if(detail) {
      object.updateMatrixWorld(true);
      const part=object.getObjectByName(detail);
      if(part) {
        const single=new T.Group();
        single.attach(part);object=single;
      }
    }
    const holder=new T.Group();
    const bounds=new T.Box3().setFromObject(object), size=bounds.getSize(new T.Vector3()), center=bounds.getCenter(new T.Vector3());
    object.position.sub(new T.Vector3(center.x,bounds.min.y,center.z));
    object.traverse(m=>{
      if (m.isMesh) {m.castShadow=true;m.receiveShadow=true;m.userData.sharedScan=true;}
    });
    holder.name=name;
    holder.position.set(x,y,z);
    holder.rotation.y=angle;
    holder.scale.set(w/size.x,h/size.y,d/size.z);
    holder.add(object);
    parent.add(holder);
    return true;
  }
  return {surface,picture,furnish,dispose() {owned.forEach(m=>m.dispose());localTextures.forEach(t=>t.dispose());}};
}

// Project box textures in metres so narrow trim and room-length walls share a grain scale.
export function boxUV(geometry, scale, metres) {
  const {position,normal,uv}=geometry.attributes;
  for (let i=0;i<uv.count;i++) {
    const x=position.getX(i)*scale.x, y=position.getY(i)*scale.y, z=position.getZ(i)*scale.z;
    if (Math.abs(normal.getY(i))>.5) uv.setXY(i,x/metres,z/metres);
    else uv.setXY(i,(Math.abs(normal.getX(i))>.5 ? z : x)/metres,y/metres);
  }
}
