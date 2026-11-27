import * as T from 'three';

const profile=[[-1.25,.040,.48],[-.88,.37,.34],[-.4,.50,.30],[.24,.53,.31],[.85,.40,.38],[1.36,.032,.59]];
export const hullCurve=new T.CatmullRomCurve3(profile.map(([z,w,h])=>new T.Vector3(w,h,z)));
const sections=hullCurve.getPoints(40);
const spreads=[-1,-.86,-.57,0,.57,.86,1];
const heights=[0,.20,.10,.035,.10,.20,0];

export function hullShell() {
  const pos=[],uv=[],colors=[],indices=[],n=spreads.length,skinSize=sections.length*n;
  const tones=['#e5cca8','#d7bb96','#ecd9bc','#b69878','#ecd9bc','#d7bb96','#e5cca8'].map(c=>new T.Color(c));
  function quad(a,b,c,d) {indices.push(a,b,c,a,c,d);}
  for(let layer=0;layer<2;layer++) {
    sections.forEach(({x:w,y:h,z},i)=>{
      spreads.forEach((spread,j)=>{
        const rim=j===0 || j===n-1;
        pos.push(spread*(w-layer*.023),(rim?h:heights[j])+layer*(rim?0:.021),z*(1-layer*.023));
        uv.push(j*.23,(z+1.25)*.69+j*.11+layer*.18);
        colors.push(...tones[j].toArray());
        if(i && j) {
          const d=layer*skinSize+i*n+j;
          if(layer) quad(d-n-1,d-1,d,d-n);
          else quad(d-n-1,d-n,d,d-1);
        }
      });
    });
  }
  for(let i=1;i<sections.length;i++) {
    const r=i*n,l=r-n;
    quad(l,r,r+skinSize,l+skinSize);
    quad(l+n-1+skinSize,r+n-1+skinSize,r+n-1,l+n-1);
  }
  for(const aft of [true,false]) {
    const at=aft?0:skinSize-n,last=at+n-1;
    for(let j=1;j<n-1;j++) {
      if(aft) indices.push(at,at+j+1,at+j,at+skinSize,at+j+skinSize,at+j+1+skinSize);
      else indices.push(at,at+j,at+j+1,at+skinSize,at+j+1+skinSize,at+j+skinSize);
    }
    if(aft) quad(at+skinSize,last+skinSize,last,at);
    else quad(at,last,last+skinSize,at+skinSize);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

// The water shader samples the same sheer line as the timber shell.
export function hullProfileSamples() {
  const n=48,data=[];
  let i=1;
  for(let j=0;j<n;j++) {
    const z=-1.25+2.61*j/(n-1);
    while(i<sections.length-1 && sections[i].z<z) i++;
    const a=sections[i-1],b=sections[i],f=(z-a.z)/(b.z-a.z);
    data.push(new T.Vector2(T.MathUtils.lerp(a.x,b.x,f),T.MathUtils.lerp(a.y,b.y,f)));
  }
  return data;
}

// A fitted cabin sole follows the narrowing hull at both ends. The hairline
// seams sit over continuous timber lining, above the highest normal waterline.
export function soleBoard(lane,count=6) {
  const points=[],uv=[],index=[];
  for(let i=0;i<=32;i++) {
    const p=hullCurve.getPoint(.035+.93*i/32),w=Math.max(.018,p.x*.705-.008);
    const x0=-w+2*w*lane/count+.0006,x1=-w+2*w*(lane+1)/count-.0006;
    for(const [x,y] of [[x0,.159],[x1,.159],[x1,.137],[x0,.137]]) {
      points.push(x,y,p.z);uv.push(x*1.9+lane*.19,p.z*.82+lane*.13);
    }
    if(i) for(let j=0;j<4;j++){
      const a=(i-1)*4+j,b=(i-1)*4+(j+1)%4;
      index.push(a,a+4,b+4,a,b+4,b);
    }
  }
  const end=32*4;
  index.push(0,1,2,0,2,3,end,end+2,end+1,end,end+3,end+2);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();return g;
}
