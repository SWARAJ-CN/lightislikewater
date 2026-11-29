import {tvCues, tvMouthAt} from '../audio/tvCues.js';

// Titles, graphics and local performances stay Malayalam in every interface language.
export const tvChannels = [
  {id:'news', name:'ട്വന്റിഫോർ', title:'സായാഹ്ന വാർത്തകൾ', accent:'#c62240',
    strap:['നാട്ടിലെ വാർത്തകൾ', 'കുട്ടികളുടെ പുസ്തകമേള', 'കടൽത്തീരത്ത് പട്ടം പറത്തി'],
    plates:['tv-newsroom','tv-anchor-poses','tv-book-fair','tv-kites'], source:'https://www.youtube.com/channel/UCup3etEdjyF1L3sRbU-rKLw/live',
    embed:'live_stream?channel=UCup3etEdjyF1L3sRbU-rKLw'},
  {id:'cartoon', name:'കൊച്ചു ടിവി', title:'മാർസുപിലാമി · കുഞ്ഞിക്കൂട്', accent:'#d56716',
    strap:['ഒരു കുഞ്ഞിക്കൂടിന്റെ കഥ', 'മഴക്കാട്ടിലൂടെ', 'കുഞ്ഞിക്കിളിയുടെ പാട്ട്'],
    source:'https://www.youtube.com/watch?v=laQhkvVCu0k', embed:'laQhkvVCu0k',
    live:'https://www.jiotv.com/live-channel/kochu-tv/556'},
  {id:'culture', name:'കൈരളി ടിവി', title:'കലാവേദി', accent:'#962d42',
    strap:['മോഹിനിയാട്ടം', 'ചുവടും കൈമുദ്രയും', 'താമര വിടരുമ്പോൾ'],
    plates:['tv-dance'], source:'https://www.youtube.com/channel/UCqIIigEiYyPnWRxwd3drHwg',
    embed:'videoseries?list=UUqIIigEiYyPnWRxwd3drHwg'},
  {id:'nature', name:'നാട്ടുവഴി', title:'കായൽ യാത്ര', accent:'#176957',
    plates:['tv-canoe','tv-backwater'], strap:['കുട്ടനാട്ടിലെ പ്രഭാതം', 'വെള്ളത്തിൽ ഒരു വള്ളം', 'കായലിലെ നീലപ്പൊന്മാൻ']}
];

const tau = Math.PI * 2;
function ellipse(c,x,y,w,h,color,tilt=0) {
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,tilt,0,tau);c.fill();
}
function polygon(c,color,...points) {
  c.fillStyle=color;c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.closePath();c.fill();
}
function stroke(c,color,width,...points) {
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.stroke();
}
function sky(c,top,bottom) {
  const g=c.createLinearGradient(0,0,0,288);
  g.addColorStop(0,top);g.addColorStop(1,bottom);c.fillStyle=g;c.fillRect(0,0,512,288);
}
function text(c,value,x,y,size,weight=600,color='#fff') {
  c.font=weight+' '+size+'px "Noto Malayalam", sans-serif';c.fillStyle=color;c.fillText(value,x,y);
}
function palm(c,x,y,size,wind,color) {
  c.save();c.translate(x,y);c.scale(size,size);
  c.strokeStyle=color;c.lineWidth=4;c.beginPath();c.moveTo(-8,74);
  c.quadraticCurveTo(-5,29,0,0);c.stroke();
  for(let i=0;i<8;i++) {
    const direction=i%2===0 ? -1 : 1, end=direction*(16+6*i);
    c.fillStyle=color;c.beginPath();c.moveTo(0,0);
    c.quadraticCurveTo(end*.48,-34+i, end+wind, i*3-4);
    c.quadraticCurveTo(end*.55,-18+i*1.2,0,0);c.fill();
  }
  c.restore();
}
function nest(c,x,y,t) {
  c.save();c.translate(x,y);
  for(const side of [-1,1]) {
    ellipse(c,side*5,-4,5,6,'#f4cb88',side*.18);
    ellipse(c,side*5+2,-5,.9,.9,'#35291e');
    polygon(c,'#cf783d',side*5+4,-4,side*5+8,-4-Math.abs(Math.sin(t*5)),side*5+4,-2);
  }
  ellipse(c,0,1,15,8,'#824b2e');
  for(let i=0;i<5;i++)stroke(c,i%2?'#cd9653':'#ab723c',1.5,-13+i*2,-2+i*.7,0,4+i*.4,12-i,1+i*.45);
  c.restore();
}
function jungle(c,t) {
  sky(c,'#8cd9d3','#f1d997');
  for(let layer=0;layer<2;layer++) for(let j=-1;j<=8;j++){
    const x=j*(88-layer*17)-t*(layer+1)*5%88, y=110+Math.sin(j*4+layer)*14;
    palm(c,x,y,1.0+layer*.4,3*Math.sin(t+j),layer?'#397d5e':'#71ac8e');
  }
  polygon(c,'#116752',0,213,90,183,164,211,281,188,398,203,512,175,512,288,0,288);
  stroke(c,'#754a2c',8,-30,60,70,53,132,35,193,24,242,-3);
  stroke(c,'#754a2c',6,390,-4,372,31,376,68,403,92);
  // Floating nest, rescue and lift are timed to the narrator's three lines.
  const rescue=tvCues.cartoon.segments[1], lift=clamp((t-rescue.start)/(rescue.end-rescue.start));
  if (t<rescue.end) {
    c.strokeStyle='#c4e7df';c.lineWidth=1;c.globalAlpha=.36*(1-lift);
    c.beginPath();
    for(let i=0;i<46;i++) {
      const x=((i*73-t*66)%520+520)%520, y=(i*43+t*157)%250;
      c.moveTo(x,y);c.lineTo(x-2.5,y+7);
    }
    c.stroke();c.globalAlpha=1;
  }
  const nx=356-63*lift, ny=188-87*lift+Math.sin(t*3)*2;
  nest(c,nx,ny,t);
  for(let i=0;i<8;i++){
    ellipse(c,53+i*39+4*Math.sin(i+t),51+i%3*4,6,2.4,i%2?'#548e58':'#65a063',-.45+i%3*.5);
  }
  const beat=Math.sin(t*2);
  c.save();c.translate(235+63*Math.sin(t*.85),130-28*Math.abs(beat));c.rotate(beat*.15);
  // The long tail loops around a branch while the animal swings its legs.
  c.lineCap='round';c.strokeStyle='#c77713';c.lineWidth=10;
  c.beginPath();c.moveTo(-11,17);c.bezierCurveTo(-124,54,-151,-93,-86,-75);
  c.bezierCurveTo(-52,-67,-72,-32,-105,-49);c.stroke();
  c.strokeStyle='#ffc84d';c.lineWidth=6;c.stroke();
  for(const side of [-1,1]){
    stroke(c,'#e59c25',10,side*11,26,side*(17+beat*5),43,side*(26+beat*5),46);
    stroke(c,'#f8bd3f',9,side*13,3,side*27,-5,side*(30+beat*4),-17);
  }
  ellipse(c,0,12,18,24,'#f2ac27');ellipse(c,3,15,11,17,'#ffe295');
  for(const [x,y] of [[-12,0],[-13,13],[12,3],[12,23],[-6,30]])ellipse(c,x,y,2.8,3.5,'#493321',.6);
  ellipse(c,-18,-19,10,14,'#e49c26',-.6);ellipse(c,18,-20,9,14,'#e49c26',.6);
  ellipse(c,0,-15,22,18,'#ffc447');ellipse(c,5,-8,16,10,'#ffe6a5');
  ellipse(c,1,-16,5,7,'#fff5d2');ellipse(c,12,-17,4.7,6,'#fff5d2');
  ellipse(c,3,-16,2,3,'#2f2820');ellipse(c,14,-16,2,3,'#2f2820');ellipse(c,13,-9,4,3,'#36281f');
  stroke(c,'#874a20',1.4,5,-4,9,-2,15,-4);c.restore();
  for(let i=0;i<8;i++)ellipse(c,i*91-24,232+12*Math.sin(i),58,19,'#215e43',.2*Math.sin(i));
}
function culture(c,t) {
  sky(c,'#37172d','#9f5734');const sway=Math.sin(t*1.8);
  for(let x=34;x<520;x+=83){stroke(c,'#a77448',2,x,0,x,78);ellipse(c,x,80,12,4,'#c9944d');
    ellipse(c,x,75,3,7+Math.sin(t*3+x),'#ffe5a0');}
  for(let j=0;j<5;j++){c.fillStyle=j%2?'#64303b':'#723845';c.fillRect(0,185+j*12,512,10);}
  c.save();c.translate(257+8*sway,134);c.rotate(sway*.045);c.lineCap='round';
  ellipse(c,0,78,60,5,'#4c2633');
  stroke(c,'#ae795e',8,-9,44,-18,67,-28,75);stroke(c,'#bb8969',8,10,45,19,68,32,74);
  polygon(c,'#f1dbac',-13,-14,12,-14,16,9,45,56,20,64,-38,59,-15,9);
  stroke(c,'#cd922b',5,-39,55,5,62,41,54);
  for(let i=-3;i<=3;i++)stroke(c,'#d3b982',1,i*3,11,i*9,55);
  polygon(c,'#8b373e',-16,-16,12,-17,17,-8,-14,-1);
  stroke(c,'#ca946b',8,-12,-9,-34,-21+7*sway,-50,-43+7*sway);
  stroke(c,'#ca946b',8,11,-10,33,-15-6*sway,55,-30-8*sway);
  for(const [x,y] of [[-50,-43+7*sway],[56,-31-8*sway]])for(let i=0;i<4;i++)stroke(c,'#c89572',1.8,x,y,x-4+i*2.5,y-8-i%2*2);
  ellipse(c,-10,-38,12,13,'#342626');ellipse(c,-19,-33,6.4,6.4,'#f5e6c8');
  ellipse(c,0,-29,12,16,'#cc9574');ellipse(c,0,-40,12,6,'#30272d');
  ellipse(c,-4,-29,2,1,'#382331');ellipse(c,4,-29,2,1,'#382331');ellipse(c,0,-33,1.2,1.2,'#ae3d45');ellipse(c,0,-22,3,1.2,'#943f49');
  ellipse(c,0,-15,5,2,'#e5b05e');c.restore();
}
function backwater(c,t) {
  sky(c,'#9ed2dd','#f5d6a4');ellipse(c,363,75,25,25,'#f6dbc1');
  for(let i=-1;i<12;i++)palm(c,i*55-t*.8%55,111+13*Math.sin(i*3),.71+Math.cos(i)*.14,2*Math.sin(i+t*.9),'#5d8a70');
  polygon(c,'#547c6c',0,152,97,139,252,154,349,143,512,150,512,180,0,180);
  const water=c.createLinearGradient(0,153,0,288);water.addColorStop(0,'#a2beae');water.addColorStop(1,'#436e75');
  c.fillStyle=water;c.fillRect(0,154,512,134);
  for(let i=0;i<34;i++){const x=(i*91+t*(2+i%5))%540-20,y=159+(i*17)%82;stroke(c,i%2?'#aec2ad':'#709994',1.5,x,y,x+10+i%20,y);}
  c.save();c.translate(233+74*Math.sin(t*.16),179+Math.sin(t*1.5)*1.8);
  polygon(c,'#5d4134',-86,-9,-55,-1,66,-4,88,-16,75,-2,52,3,-60,5,-78,0);
  polygon(c,'#c18d52',-59,-5,-50,-23,-33,-32,15,-33,31,-23,41,-6);
  for(let i=-4;i<4;i++)stroke(c,'#9a7045',1.3,i*9,-27,i*9+3,-7);
  polygon(c,'#644e3d',-39,-9,-35,-21,-23,-21,-21,-8);ellipse(c,58,-16,4,5,'#714735');
  stroke(c,'#8b563e',5,58,-13,55,-3);stroke(c,'#543d31',2,55,-13,66+7*Math.sin(t*2),10);c.restore();
  palm(c,22,86,1.85,2*Math.sin(t),'#345f52');
}

const clamp = value => Math.max(0, Math.min(1, value));
const ticker = 'വായനശാലയിൽ കുട്ടികളുടെ പുസ്തകമേള     •     കടൽത്തീരത്ത് വർണപ്പട്ടങ്ങൾ     •     വൈകുന്നേരം ചെറുമഴയ്ക്ക് സാധ്യത     •     ';
const newsHeadlines = {
  opening: 'സായാഹ്ന വാർത്തകൾ',
  books: 'വായനശാലയിൽ കുട്ടികളുടെ പുസ്തകമേള',
  kites: 'കടൽത്തീരത്ത് വർണപ്പട്ടങ്ങൾ',
  weather: 'വൈകുന്നേരം ചെറുമഴയ്ക്ക് സാധ്യത'
};

function photograph(c,photo,zoom=1,x=.5,y=.5,rippleTime) {
  if (!photo?.naturalWidth || !photo.complete) return false;
  const w=photo.naturalWidth/zoom, h=photo.naturalHeight/zoom;
  const left=(photo.naturalWidth-w)*x,top=(photo.naturalHeight-h)*y;
  c.drawImage(photo,left,top,w,h,0,0,512,288);
  if(rippleTime!==undefined) {
    // Refract the near-water reflections only. The horizon and the animals keep their silhouette.
    for(let row=214;row<288;row+=5) {
      const height=Math.min(5,288-row), depth=(row-214)/74;
      const shift=depth*Math.sin(row*.16+rippleTime*2)*w*.001;
      c.drawImage(photo,left+shift,top+row*h/288,w,height*h/288,0,row,512,height);
    }
  }
  return true;
}

function stationIdent(c,t) {
  sky(c,'#1c2636','#0c111b');
  c.save();c.translate(245,137);c.scale(1.7,.7);c.rotate(-.34);
  for(let i=0;i<8;i++) {
    c.strokeStyle=i%2?'#983342':'#62798c';c.lineWidth=i===4?4:1;
    c.beginPath();c.ellipse(0,0,46+i*10,68+i*8,t*.15+i*.17,0,tau);c.stroke();
  }
  c.restore();
  c.textAlign='center';text(c,'24',256,143,62,800);text(c,'വാർത്തകൾ',256,176,22);
  c.textAlign='left';
}

const anchorLayers=new WeakMap();
function anchorLayer(studio) {
  if(anchorLayers.has(studio))return anchorLayers.get(studio);
  const layer=document.createElementNS('http://www.w3.org/1999/xhtml','canvas');
  layer.width=620;layer.height=575;
  const face=layer.getContext('2d');
  face.drawImage(studio,334,0,620,575,0,0,620,575);
  face.globalCompositeOperation='destination-in';
  face.save();face.translate(305,277);face.scale(1,1.25);
  const feather=face.createRadialGradient(0,0,130,0,0,265);
  feather.addColorStop(0,'#fff');feather.addColorStop(.70,'#fff');feather.addColorStop(1,'#fff0');
  face.fillStyle=feather;face.fillRect(-306,-222,620,461);
  face.restore();
  anchorLayers.set(studio,layer);return layer;
}

function newsDesk(c,t,images) {
  const studio=images.get('tv-newsroom'), poses=images.get('tv-anchor-poses');
  if (!photograph(c,studio)) {stationIdent(c,t);return;}
  // Pose atlas coordinates are registered to the 1280 × 720 desk shot.
  const [open,round,spread]=tvMouthAt('news',t);
  c.save();c.scale(512/1280,288/720);
  const breath=Math.sin(t*1.52+.25), nod=open*.44+Math.sin(t*1.03)*.38;
  c.translate(640+Math.sin(t*.8)*1.35,527+.9*breath+nod);
  c.rotate(.0063*Math.sin(t*.58)+.0025*Math.sin(t*1.15));c.translate(-640,-527);
  c.drawImage(anchorLayer(studio),334,0);
  if (!poses?.naturalWidth || !poses.complete) {c.restore();return;}
  if(open>.025) {
    const width=160*(.99+.035*spread-.025*round), height=112*(.97+.03*open);
    c.globalAlpha=clamp(open*1.55);
    c.drawImage(poses,0,84,160,112,637-width/2,335-(335-299)*height/112,width,height);
  }
  // Blinks close quickly then release over several frames. Cutaways hide the longer eye rest.
  const blinkTimes=[2.78,4.48,12.15,21.85,25.61,29.08];
  for(const when of blinkTimes) {
    const elapsed=t-when;
    if(elapsed<0 || elapsed>=.23) continue;
    c.globalAlpha=clamp(Math.min(elapsed/.066,(.23-elapsed)/.13));
    c.drawImage(poses,0,0,224,84,524,185,224,84);
    break;
  }
  c.restore();
}

function newsGraphics(c,segment,t) {
  // Broadcast-safe corner bug; headline and crawl occupy the bottom sixth of the frame.
  polygon(c,'#b41c34',445,13,495,13,491,39,441,39);
  c.textAlign='center';text(c,'24',468,35,24,800);
  c.textAlign='left';
  c.fillStyle='#1b1b25e0';c.fillRect(16,201,81,17);
  text(c,segment.id==='weather'?'കാലാവസ്ഥ':segment.id==='opening'?'വാർത്താമുറി':'കേരളം',22,213,10,700);
  c.fillStyle='#f1efed';c.fillRect(0,219,512,41);
  c.fillStyle='#c82339';c.fillRect(0,219,7,41);
  text(c,newsHeadlines[segment.id],16,246,19,700,'#232939');
  c.fillStyle='#a71932';c.fillRect(0,260,512,28);
  c.save();c.beginPath();c.rect(85,260,427,28);c.clip();
  c.font='600 13px "Noto Malayalam", sans-serif';c.fillStyle='#fff';
  const width=c.measureText(ticker).width;
  const offset=width ? 83-t*25%width : 83;
  for(let x=offset;x<512 && width>0;x+=width) c.fillText(ticker,x,280);
  c.restore();
  c.fillStyle='#64172b';c.fillRect(0,260,79,28);
  text(c,'വാർത്തകൾ',6,280,12,700);
}

function newsBulletin(c,t,segment,images) {
  const report=segment.id==='books'?'tv-book-fair':segment.id==='kites'?'tv-kites':null;
  const p=clamp((t-segment.start)/(segment.end-segment.start));
  if(!report || !photograph(c,images.get(report),1.012+.065*p,segment.id==='books'?.72:.25,.36)) {
    newsDesk(c,t,images);
  }
  newsGraphics(c,segment,t);
}

function stationBug(c,channel,x,y) {
  c.save();c.textAlign='right';
  c.shadowColor='#071610';c.shadowBlur=4;
  text(c,channel.name,x,y,15,700);
  c.restore();
}

function programmeCaption(c,channel,caption) {
  const band=c.createLinearGradient(0,207,0,288);
  band.addColorStop(0,'#090d1200');band.addColorStop(1,'#090d12de');
  c.fillStyle=band;c.fillRect(0,207,512,81);
  c.fillStyle=channel.accent;c.fillRect(21,237,3,34);
  text(c,channel.title,32,249,17,700);text(c,caption,32,269,12,500,'#f2e8da');
}

export function paintProgramme(c,index,playhead,images) {
  const channel=tvChannels[index], timing=tvCues[channel.id], t=playhead%timing.duration;
  // During the short pause between two stories, keep the last story on screen.
  const part=timing.segments.findLastIndex(segment=>segment.start<=t);
  const segment=timing.segments[Math.max(0,part)], p=clamp((t-segment.start)/(segment.end-segment.start));
  if(index===0) {newsBulletin(c,t,segment,images);return;}
  if(index===1) {
    jungle(c,t);
    // Colourful station bug leaves the cartoon action clear.
    c.save();c.fillStyle='#fff4cc';c.fillRect(412,13,78,25);
    ellipse(c,412,25.5,12,12.5,'#fff4cc');ellipse(c,490,25.5,12,12.5,'#fff4cc');
    c.textAlign='center';text(c,channel.name,451,30,12,800,'#9a380d');c.restore();
  } else if(index===2) {
    const zoom=segment.id==='mudra'?1.33+.12*p:segment.id==='rhythm'?1.12-.07*p:1.02+.06*p;
    if(!photograph(c,images.get('tv-dance'),zoom,.67,segment.id==='mudra'?.72:.32))culture(c,t);
    stationBug(c,channel,495,33);
  } else {
    const dawn=segment.id==='dawn', detail=segment.id==='boat' && p>.55;
    const shot=dawn?images.get('tv-canoe'):images.get('tv-backwater');
    // The boat passes first; cut to the kingfisher when the narrator names it.
    const zoom=detail?1.75+p*.1:dawn?1.015+.07*p:1.12+.09*p;
    if(!photograph(c,shot,zoom,detail?.96:.12,detail?.24:.49,detail?undefined:t))backwater(c,t);
    stationBug(c,channel,495,33);
  }
  if(t<3.8 || timing.duration-t<2.4) programmeCaption(c,channel,channel.strap[Math.max(0,part)]);
}
