import mlBank from './voice-bank-ml.json' with {type:'json'};
import bank from './voice-bank.json' with {type:'json'};
import {asset} from '../../services/assets.js';
import {useGame} from '../../store/game.js';

let current=null, context=null, media=null, primed=false;
const silentLead='data:audio/wav;base64,UklGRoQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YWAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=';

function resumeOutput() {
  if(context && context.state!=='running' && context.state!=='closed') context.resume().catch(()=>{});
  if(current?.blocked) {
    current.blocked=false;
    current.last=performance.now();
    current.stalled=0;
    if(current.audio.readyState>0) current.audio.currentTime=Math.min(current.time,current.duration);
    syncVoice();
  }
}

// Unlock both transports in the initiating click. The media element also serves
// browsers that can play MP3 but cannot decode that file into a Web Audio buffer.
export function unlockDialogue(ctx) {
  context=ctx || context;
  resumeOutput();
  if(primed || current || typeof Audio==='undefined') return;
  media ??= new Audio();
  media.src=silentLead;
  primed=true;
  media.play().catch(()=>{primed=false;});
}

function stopSource(track) {
  if(!track.source) return;
  track.source.onended=null;
  track.source.stop();
  track.source.disconnect();
  track.source=null;
}

export function stopVoice() {
  const track=current;
  if(!track) return;
  current=null;
  clearTimeout(track.deadline);
  track.request?.abort();
  stopSource(track);
  track.gain?.disconnect();
  if(track.audio) {
    track.audio.pause();
    track.audio.removeAttribute('src');
    track.audio.load();
  }
}

// Equalize perceived levels of the two casts before applying the user's master
// volume. Roll off only the loudest peaks so accented syllables retain headroom.
function balanceSpeech(buffer) {
  const pcm=buffer.getChannelData(0);
  let energy=0;
  for(let i=0;i<pcm.length;i++) energy+=pcm[i]*pcm[i];
  const gain=Math.min(3.6,.22/Math.max(.001,Math.sqrt(energy/pcm.length)));
  for(let c=0;c<buffer.numberOfChannels;c++) {
    const samples=buffer.getChannelData(c);
    for(let i=0;i<samples.length;i++) {
      const v=samples[i]*gain, a=Math.abs(v);
      samples[i]=a<.75?v:Math.sign(v)*(.75+.23*Math.tanh((a-.75)/.23));
    }
  }
}

function useMedia(track) {
  if(current!==track || track.audio) return;
  clearTimeout(track.deadline);
  track.request?.abort();
  stopSource(track);
  track.gain?.disconnect();
  track.gain=null;
  track.buffer=null;
  if(typeof Audio==='undefined') {track.failed=true;return;}
  track.audio=media ??= new Audio();
  track.audio.src=track.url;
  track.audio.load();
  if(track.time>0) track.audio.currentTime=Math.min(track.time,track.duration);
  syncVoice();
}

async function loadBuffer(track) {
  try {
    const response=await fetch(track.url,{signal:track.request.signal});
    if(!response.ok) throw Error('Audio asset unavailable');
    const buffer=await context.decodeAudioData(await response.arrayBuffer());
    if(current!==track || track.audio) return;
    if(context.state!=='running') {useMedia(track);return;}
    clearTimeout(track.deadline);
    if(track.speaker!=='Studio') balanceSpeech(buffer);
    track.buffer=buffer;
    track.gain=context.createGain();
    track.gain.connect(context.destination);
    syncVoice();
  } catch {if(current===track && !track.audio) useMedia(track);}
}

function playClip(speaker,clip,path) {
  stopVoice();
  const track={speaker,duration:clip.duration,url:asset(path),
    cues:Uint8Array.from(atob(clip.mouth || ''),c=>c.charCodeAt(0)),
    time:0,last:performance.now(),paused:false,ended:false,failed:false,blocked:false,
    pending:false,stalled:0};
  current=track;
  if(context?.state==='running') {
    track.request=new AbortController();
    track.deadline=setTimeout(()=>useMedia(track),3500);
    syncVoice();
    loadBuffer(track);
  } else useMedia(track);
  return track;
}

export function playVoice(line,performanceClip) {
  const clip=performanceClip ?? (useGame.getState().settings.voiceLanguage==='en'?bank:mlBank)[line];
  return clip?playClip(line.split(': ')[0],clip,'/voices/'+clip.file):null;
}
export function playStudioSignature() {
  return playClip('Studio',{duration:3.15},'/audio/studio-signature.wav');
}

function syncVoice() {
  const track=current;
  if(!track) return;
  const {settings,modal,playing,openingPaused}=useGame.getState();
  const paused=Boolean(document.hidden || !playing || (modal && (!['sequence','cinematic','complete','opening'].includes(modal) || modal==='opening' && openingPaused)));
  const level=settings.muted?0:settings.volume;
  if(track.paused!==paused) {voiceTime(track);track.last=performance.now();track.paused=paused;}
  if(track.gain) track.gain.gain.value=level;
  if(track.buffer) {
    if(paused) {stopSource(track);return;}
    if(track.source || track.ended) return;
    const source=context.createBufferSource();
    source.buffer=track.buffer;
    source.connect(track.gain);
    track.start=context.currentTime-track.time;
    track.source=source;
    source.onended=()=>{
      source.disconnect();
      if(track.source!==source) return;
      track.source=null;track.ended=true;track.last=performance.now();
      track.time=Math.max(track.time,track.buffer.duration);
    };
    source.start(0,Math.min(track.time,track.buffer.duration));
    return;
  }
  const audio=track.audio;
  if(!audio) return;
  audio.muted=settings.muted;
  audio.volume=settings.volume;
  if(paused) {track.requested=false;audio.pause();return;}
  if(track.requested || track.pending || track.blocked || track.failed || track.ended) return;
  track.requested=true;
  track.pending=true;
  audio.play().catch(e=>{
    if(current!==track) return;
    track.requested=false;
    if(e.name==='AbortError') return;
    if(e.name==='NotAllowedError') track.blocked=true;
    else track.failed=true;
  }).finally(()=>{
    track.pending=false;
    if(current===track && !track.paused && audio.paused && !track.failed && !track.blocked && !audio.ended) syncVoice();
  });
}

export function voiceTime(track=current) {
  if(!track) return 0;
  const now=performance.now(),dt=(now-track.last)/1000;
  track.last=now;
  if(track.paused) return track.time;
  if(track.audio?.ended) track.ended=true;
  if(track.source) {
    if(context.state==='running') track.time=Math.max(track.time,context.currentTime-track.start);
    else useMedia(track);
  } else if(track.ended || track.failed || track.audio?.error) track.time+=dt;
  else if(track.audio) {
    if(track.blocked) {track.time+=dt;return track.time;}
    track.stalled=track.audio.currentTime>track.time+.0001?0:track.stalled+dt;
    track.time=Math.max(track.time,track.audio.currentTime);
    if(track.stalled>6) {track.failed=true;track.audio.pause();}
  }
  return track.time;
}

export function expressionAt(role,out) {
  out.fill(0);
  if(!current || current.speaker!==role) return false;
  const time=voiceTime(),frame=time*25;
  if(time>=current.duration) return false;
  const a=Math.floor(frame)*3, blend=frame%1, cues=current.cues;
  for(let i=0;i<3;i++) out[i]=((cues[a+i]||0)*(1-blend)+(cues[a+3+i]||0)*blend)/255;
  out[3]=.10+.19*out[0]+.07*Math.sin(time*3.2);
  return true;
}

export function connectDialogue() {
  const unsub=useGame.subscribe((s,p)=>{
    if(!s.playing) {stopVoice();return;}
    if(s.line!==p.line && bank[s.line] && (!s.modal || s.modal==='complete')) playVoice(s.line);
    if(s.modal!==p.modal || s.settings!==p.settings || s.openingPaused!==p.openingPaused) syncVoice();
  });
  document.addEventListener('visibilitychange',syncVoice);
  document.addEventListener('click',resumeOutput,true);
  document.addEventListener('keydown',resumeOutput,true);
  return ()=>{
    unsub();document.removeEventListener('visibilitychange',syncVoice);
    document.removeEventListener('click',resumeOutput,true);document.removeEventListener('keydown',resumeOutput,true);
    stopVoice();
  };
}
