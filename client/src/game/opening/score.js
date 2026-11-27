import {audioContext} from '../audio/sound.js';

// A damped piano with felt harmonics, stereo rain, glass and a bowed final chord.
// Notes follow story time so a manual dialogue advance can also move the score.
export function openingScore() {
  const ctx=audioContext();
  if (!ctx) return {volume(){},update(){},chime(){},dispose(){}};
  const bus=ctx.createGain(), weather=ctx.createGain(), sources=new Set();
  bus.gain.value=weather.gain.value=0;
  bus.connect(ctx.destination); weather.connect(bus);
  const noise=ctx.createBufferSource(), buffer=ctx.createBuffer(2,ctx.sampleRate*2,ctx.sampleRate);
  for(let channel=0;channel<2;channel++) {
    const samples=buffer.getChannelData(channel);
    let low=0;
    for(let i=0;i<samples.length;i++) {
      const white=Math.random()*2-1;
      low=.93*low+.07*white;
      samples[i]=low+.19*white;
    }
  }
  noise.buffer=buffer; noise.loop=true; noise.connect(weather);noise.start();
  let lastNote=-1,lastScene=-1,level=-1;
  function note(f,d,g,type='sine',attack=.014,glide=1) {
    const osc=ctx.createOscillator(),env=ctx.createGain(),t=ctx.currentTime;
    osc.type=type;osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(f*glide,t+d);
    env.gain.setValueAtTime(.00008,t);env.gain.exponentialRampToValueAtTime(g,t+attack);
    env.gain.exponentialRampToValueAtTime(.00008,t+d);
    osc.connect(env).connect(bus);sources.add(osc);osc.start(t);osc.stop(t+d+.02);
    osc.onended=()=>{osc.disconnect();env.disconnect();sources.delete(osc);};
  }
  function chime() {note(880,1.25,.041);note(1323,1.6,.021);note(2202,.75,.009);}
  function volume(settings,paused) {
    const next=paused || settings.muted || document.hidden ? 0 : settings.volume*.8;
    if(level!==next) {bus.gain.setTargetAtTime(next,ctx.currentTime,.065);level=next;}
    return next;
  }
  return {chime,volume,update(t,scene,settings,paused) {
    const next=volume(settings,paused);
    if(scene!==lastScene) {
      weather.gain.setTargetAtTime(scene===0?0:scene===1?.21:scene===2?.105:scene===3?.075:.028,ctx.currentTime,.5);
      if(scene===2 || scene===5) chime();
      if(scene===3) {note(175,1.5,.07,'triangle',.17,.53);note(690,.6,.027,'sine',.03,1.6);}
      lastScene=scene;
    }
    if(scene===0) return; // Leave the logo's three-note signature in the foreground.
    const step=Math.floor(t/1.25);
    if(!next || step===lastNote) return;
    lastNote=step;
    const f=[293.66,440,523.25,392,349.23,440,329.63,392][step%8];
    note(f,2.3,.057);note(f*2,1.2,.013);note(f*3.001,.36,.008);
    if(scene>=4 && step%3===0) {
      for(const ratio of [1,1.498,2,2.52]) note(130.81*ratio,4.2,.031,'triangle',1.22);
    } else if(step%4===0) note(f/2,3,.042);
    if(scene===3 && step%2===1) note(280,.33,.018,'sine',.035,1.9);
  },dispose() {
    const end=ctx.currentTime+.18;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(0,ctx.currentTime,.035);
    for(const source of sources) source.stop(end);
    noise.onended=()=>{noise.disconnect();weather.disconnect();bus.disconnect();};
    noise.stop(end);
  }};
}
