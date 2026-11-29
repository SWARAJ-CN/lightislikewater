import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {useGame} from '../client/src/store/game.js';
import {incidentalLines} from '../shared/game-data/scenes.js';
import {voiceBanks} from '../client/src/game/audio/voiceBanks.js';
import english from '../client/src/game/audio/voice-bank.json' with {type:'json'};

const {board,disembark}=incidentalLines;
const hint='Inspect the switch first.';

async function setup(t, playbackError) {
  const original=useGame.getState();
  const doc=new EventTarget();
  let audio;
  class Media extends EventTarget {
    constructor() {
      super();
      audio=this;
      this.addEventListener('ended',event=>this.onended?.(event));
    }
    load() {this.currentTime=0;this.ended=false;this.paused=true;}
    play() {
      if(playbackError)return Promise.reject(playbackError);
      this.paused=false;
      return Promise.resolve();
    }
    pause() {this.paused=true;}
    removeAttribute(name) {delete this[name];}
    finish() {
      this.ended=true;
      this.paused=true;
      this.dispatchEvent(new Event('ended'));
    }
  }
  const descriptors=new Map();
  for(const [key,value] of Object.entries({document:doc,Audio:Media})) {
    descriptors.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{configurable:true,value});
  }
  t.mock.timers.enable({apis:['Date','setTimeout']});
  t.mock.method(performance,'now',()=>Date.now());
  useGame.setState({playing:true,modal:null,line:'',hint:'',settings:{...original.settings,voiceLanguage:'en'}});
  // The production module retains one unlocked media element for the browser session.
  const {connectDialogue}=await import('../client/src/game/audio/dialogue.js?'+encodeURIComponent(t.name));
  const disconnect=connectDialogue();
  t.after(()=>{
    disconnect();
    useGame.setState(original,true);
    for(const [key,descriptor] of descriptors) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  return {doc,get audio(){return audio;},tick:ms=>t.mock.timers.tick(ms)};
}

test('gameplay speech follows native playback while HUD hints expire independently',async t=>{
  const player=await setup(t);
  useGame.setState({line:board});
  await nextTurn();
  const audio=player.audio;
  assert.equal(audio.src,'/voices/'+english[board].file);
  useGame.setState({hint});
  player.tick(400);
  useGame.getState().open('journal');
  assert.equal(audio.paused,true);
  player.tick(12_000);
  assert.equal(useGame.getState().line,board);
  assert.equal(useGame.getState().hint,hint);

  useGame.getState().close();
  assert.equal(audio.paused,false);
  audio.currentTime=4;
  player.tick(4000);
  assert.equal(useGame.getState().hint,'');
  assert.equal(useGame.getState().line,board,'a healthy recording can outlast its timing metadata');
  audio.finish();
  assert.equal(useGame.getState().line,'');
  useGame.setState({line:board});
  assert.equal(audio.src,'/voices/'+english[board].file,'the same interaction can speak again');
});

test('an obsolete media callback cannot clear the next subtitle, and scenes discard gameplay feedback',async t=>{
  const player=await setup(t);
  useGame.setState({line:board});
  const audio=player.audio;
  const firstEnded=audio.onended;
  useGame.setState({line:disembark,hint});
  audio.ended=true;
  firstEnded();
  audio.ended=false;
  assert.equal(useGame.getState().line,disembark);
  assert.equal(audio.src,'/voices/'+english[disembark].file);

  useGame.getState().open('sequence');
  assert.equal(audio.paused,true);
  assert.equal(audio.onended,null);
  useGame.getState().close();
  assert.equal(useGame.getState().line,'');
  assert.equal(useGame.getState().hint,'');

  useGame.setState({line:board,hint,modal:'complete'});
  useGame.getState().open('intro');
  useGame.getState().close();
  assert.equal(useGame.getState().line,'');
  assert.equal(useGame.getState().hint,'');
  useGame.setState({line:board,hint});
  useGame.getState().home();
  assert.equal(useGame.getState().line,'');
  assert.equal(useGame.getState().hint,'');
});

test('a failed voice keeps its subtitle for the recording duration spent in visible gameplay',async t=>{
  const player=await setup(t,new DOMException('Unavailable recording','NotSupportedError'));
  useGame.setState({line:disembark});
  await nextTurn();
  const duration=Math.ceil(english[disembark].duration*1000);
  const half=Math.floor(duration/2);
  player.tick(half);
  player.doc.hidden=true;
  player.doc.dispatchEvent(new Event('visibilitychange'));
  player.tick(12_000);
  assert.equal(useGame.getState().line,disembark);
  player.doc.hidden=false;
  player.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(useGame.getState().line,disembark);
  player.tick(duration-half+250);
  assert.equal(useGame.getState().line,'');
});


test('changing subtitle language preserves playback and changing spoken language revoices the active line',async t=>{
  const player=await setup(t);
  useGame.setState({line:board});
  await nextTurn();
  const audio=player.audio;
  audio.currentTime=.35;
  useGame.getState().setSettings({language:'हिन्दी'});
  assert.equal(audio.src,'/voices/'+english[board].file);
  assert.equal(audio.currentTime,.35);

  const oldEnded=audio.onended;
  useGame.getState().setSettings({voiceLanguage:'fr'});
  assert.equal(audio.src,'/voices/'+voiceBanks.fr[board].file);
  assert.equal(audio.currentTime,0);
  oldEnded();
  assert.equal(useGame.getState().line,board);
  assert.equal(useGame.getState().settings.language,'हिन्दी');
  audio.finish();
  assert.equal(useGame.getState().line,'');
});
