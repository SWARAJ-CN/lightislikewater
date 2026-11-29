import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {Vector3} from 'three';
import {buildApartment} from '../client/src/game/environments/apartment.js';
import {reachableHand} from '../client/src/game/mechanics/handContact.js';
import {createTelevisionAudio} from '../client/src/game/audio/tvAudio.js';
import {tvChannels} from '../client/src/game/environments/tvProgrammes.js';
import {tvCues, tvMouthAt} from '../client/src/game/audio/tvCues.js';

test('the hall remote is hand-reachable, cycles in both directions and opens the tuned channel', async t=>{
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  const apt=buildApartment(), from=new Vector3(1.43,0,4.23);
  t.after(()=>apt.dispose());
  const keys=apt.objects.nearby(from,apt.obstacles).filter(item=>item.id.startsWith('tv-'));
  assert.equal(keys.length,3);
  assert.equal(apt.objects.nearby(new Vector3(1.43,0,2.9),apt.obstacles).some(item=>item.id.startsWith('tv-')),false);
  for(const key of keys)for(const child of ['Joel','Toto'])
    assert.ok(reachableHand(from,key.contact,apt.obstacles,child,0,key.id),child+' '+key.id);
  assert.equal(apt.tv.channel.id,'news');
  assert.equal(apt.objects.use('tv-previous').sound,'tap');
  assert.equal(apt.tv.channel.id,'nature');
  for (const channel of tvChannels) {
    apt.objects.use('tv-next');
    assert.equal(apt.tv.channel,channel);
    assert.equal(apt.objects.use('tv-guide').television,channel.id);
    assert.ok((await stat(new URL('../client/public/audio/tv-'+channel.id+'.mp3',import.meta.url))).size>45000);
    assert.match(channel.title,/[\u0d00-\u0d7f]/u);
    apt.tv.update(.1,from,{volume:.6,muted:false},false,true);
  }
});

test('TV audio discards stale tunes, resumes at playhead and releases the audio graph',async t=>{
  const original=globalThis.fetch,requests=[],sources=[];
  globalThis.fetch=(url,{signal})=>new Promise(resolve=>requests.push({url,signal,resolve}));
  t.after(()=>{globalThis.fetch=original;});
  const parameter={value:0,setTargetAtTime(){},setValueAtTime(){}};
  const node=()=>({connect(target){return target;},disconnect(){this.disconnected=true;}});
  const gain={...node(),gain:parameter},filter={...node(),frequency:{},Q:{}};
  const context={state:'running',currentTime:0,createGain:()=>gain,createBiquadFilter:()=>filter,
    createBufferSource:()=>{
      const source={...node(),start(at,offset){this.offset=offset;},stop(){this.stopped=true;}};
      sources.push(source);return source;
    }, decodeAudioData:async()=>({duration:10})};
  const speaker=createTelevisionAudio(()=>({context,output:node()}));
  const play=(id,paused=false,time)=>speaker.update(id,.5,paused,time);
  const resolve=async i=>{requests[i].resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});await new Promise(r=>setImmediate(r));};
  play('news');play('culture');
  assert.equal(requests[0].signal.aborted,true);
  await resolve(0);play('culture');
  assert.equal(sources.length,0);
  await resolve(1);assert.equal(play('culture',false,1.1),1.1);
  assert.equal(sources.length,1);
  assert.equal(sources[0].loop,true);
  assert.equal(sources[0].offset,1.1);
  context.currentTime=3.25;
  assert.equal(play('culture',false,1.55),4.35);
  play('culture',true);
  assert.equal(sources[0].stopped,true);
  context.currentTime=8;play('culture');
  assert.equal(sources[1].offset,4.35);
  play('nature');assert.equal(sources[1].disconnected,true);
  speaker.dispose();await resolve(2);play('nature');
  assert.equal(requests.length,3);
  assert.equal(sources.length,2);
  assert.ok(gain.disconnected && filter.disconnected && requests[2].signal.aborted);
});

test('the newsreader articulates during the recorded Malayalam copy and closes her mouth for the ident',()=>{
  const news=tvCues.news;
  assert.deepEqual(news.segments.map(segment=>segment.id),['opening','books','kites','weather']);
  assert.ok(Math.abs(Buffer.from(news.mouth,'base64').length/(3*news.rate) - news.duration)<.05);
  assert.deepEqual(tvMouthAt('news',.42),[0,0,0]);
  for(const {start,end} of news.segments) {
    let peak=0;
    for(let t=start;t<end;t+=1/25)peak=Math.max(peak,tvMouthAt('news',t)[0]);
    assert.ok(peak>.45);
  }
  assert.deepEqual(tvMouthAt('news',news.duration+.42),[0,0,0]);
  assert.deepEqual(tvMouthAt('nature',2.1),[0,0,0]);
});
