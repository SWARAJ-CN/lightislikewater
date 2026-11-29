import {voiceBanks} from './voiceBanks.js';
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
    track.audio.onended=null;
    track.audio.pause();
    track.audio.removeAttribute('src');
    track.audio.load();
  }
}

// Equalize perceived levels of the casts before applying the user's master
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
  track.audio.onended=()=>{
    if(current===track && track.audio.ended) {
      track.ended=true;
      track.onPlaybackEnd?.();
    }
  };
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
  const clip=performanceClip ?? voiceBanks[useGame.getState().settings.voiceLanguage]?.[line];
  return clip?playClip(line.split(': ')[0],clip,'/voices/'+clip.file):null;
}
export function playStudioSignature() {
  return playClip('Studio',{duration:3.15},'/audio/studio-signature.wav');
}

function syncVoice() {
  const track=current;
  if(!track) return;
  const {settings,modal,playing,openingPaused}=useGame.getState();
  const paused=Boolean(document.hidden || !playing || (modal && (!['sequence','departure','cinematic','complete','opening'].includes(modal) || modal==='opening' && openingPaused)));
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
      track.onPlaybackEnd?.();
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

// A working transport supplies its own end event. A silent recording follows its
// authored duration; a text-only hint gets a short reading interval.
function watchGameplayText(text, track, finish) {
  let timer, lastTick = null, cancelled = false;
  let remaining = Math.min(5500, Math.max(2400, 900 + text.split(/\s+/).length * 310));

  function update() {
    if (cancelled) return;
    clearTimeout(timer);
    const now = performance.now();
    if (lastTick !== null) remaining -= now - lastTick;
    lastTick = null;
    const {playing, modal} = useGame.getState();
    if (!playing || document.hidden || (modal && modal !== 'complete')) return;

    if (track) {
      if (current !== track) {
        finish();
        return;
      }
      const elapsed = voiceTime(track);
      const silent = track.failed || track.blocked || track.audio?.error;
      if (track.ended || (silent && elapsed >= track.duration)) {
        finish();
        return;
      }
      // Advance the fallback clock even when the speaking character is off camera.
      timer = setTimeout(update, 200);
    } else if (remaining <= 0) {
      finish();
    } else {
      lastTick = now;
      timer = setTimeout(update, remaining);
    }
  }

  if (track) track.onPlaybackEnd = update;
  return {
    update,
    cancel() {
      cancelled = true;
      clearTimeout(timer);
      if (track) {
        track.onPlaybackEnd = null;
        if (current === track) stopVoice();
      }
    }
  };
}

export function connectDialogue() {
  const watchers = {line: null, hint: null};

  function replace(field, text) {
    watchers[field]?.cancel();
    watchers[field] = null;
    if (!text) return;
    const track = field === 'line' ? playVoice(text) : null;
    const watcher = watchGameplayText(text, track, () => {
      if (watchers[field] === watcher && useGame.getState()[field] === text) {
        useGame.setState({[field]: ''});
      }
    });
    watchers[field] = watcher;
    watcher.update();
  }

  function syncPlayback() {
    syncVoice();
    watchers.line?.update();
    watchers.hint?.update();
  }

  const unsub = useGame.subscribe((s, p) => {
    const newScene = s.modal !== p.modal && (p.modal === 'complete' ||
      ['intro', 'sequence', 'departure', 'cinematic', 'ending', 'opening'].includes(s.modal));
    if (!s.playing || s.runId !== p.runId || newScene) {
      replace('line', '');
      replace('hint', '');
      if (!s.playing) stopVoice();
      if (s.line || s.hint) useGame.setState({line: '', hint: ''});
      return;
    }
    if (s.line !== p.line || (s.line && s.settings.voiceLanguage!==p.settings.voiceLanguage)) replace('line', s.line);
    if (s.hint !== p.hint) replace('hint', s.hint);
    if (s.modal !== p.modal || s.settings !== p.settings || s.openingPaused !== p.openingPaused) syncPlayback();
  });
  document.addEventListener('visibilitychange',syncPlayback);
  document.addEventListener('click',resumeOutput,true);
  document.addEventListener('keydown',resumeOutput,true);
  return ()=>{
    unsub();document.removeEventListener('visibilitychange',syncPlayback);
    document.removeEventListener('click',resumeOutput,true);document.removeEventListener('keydown',resumeOutput,true);
    replace('line','');replace('hint','');
    stopVoice();
  };
}
