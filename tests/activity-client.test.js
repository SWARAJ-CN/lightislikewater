import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createStore } from 'zustand/vanilla';
import { fresh, defaults } from '../shared/game-data/progress.js';
import { chapters } from '../shared/game-data/chapters.js';
import { startActivity } from '../client/src/services/activity.js';
import { gameActivity, onGameActivity } from '../client/src/services/activityEvents.js';
import { useGame } from '../client/src/store/game.js';

const settle = () => new Promise(resolve=>setImmediate(resolve));
const account = {id:'owner',username:'Explorer',token:'only-for-owner'};
function browser({protocol='https:', profile=null, archive=new Map()}={}) {
  const win=new EventTarget(), doc=new EventTarget(), calls=[], accepted=new Map();
  const store=createStore(()=>({account:profile,save:fresh(),settings:defaults,
    playing:false,modal:null,ready:false,runId:0}));
  let elapsed=0, timerId=0, stop, lost=false;
  const intervals=new Map(), timeouts=new Map();
  Object.assign(win,{location:{protocol},navigator:{onLine:true},crypto:webcrypto,
    sessionStorage:{
      getItem:key=>archive.get(key) ?? null,
      setItem:(key,value)=>archive.set(key,value),
      removeItem:key=>archive.delete(key)
    },
    setInterval:(fn,ms)=>{assert.equal(ms,15000);intervals.set(++timerId,fn);return timerId;},
    clearInterval:id=>intervals.delete(id),
    setTimeout:fn=>{timeouts.set(++timerId,fn);return timerId;}, clearTimeout:id=>timeouts.delete(id)
  });
  doc.hidden=false;
  const request=async (path,options)=>{
    const data=JSON.parse(options.body), headers=options.headers;
    calls.push({path,data,headers});
    let receipt=accepted.get(data.sessionId);
    if (path.endsWith('/session')) {
      if (!receipt) {
        receipt={sessionId:data.sessionId,sequence:0,state:data.state};
        accepted.set(data.sessionId,receipt);
      }
    } else {
      assert.ok(receipt);
      if (data.sequence===receipt.sequence+1) Object.assign(receipt,{sequence:data.sequence,state:data.state});
      else assert.ok(data.sequence<=receipt.sequence);
      if (lost) {lost=false;throw Error('Lost reply after commit');}
    }
    return {ok:true,json:async()=>({...receipt})};
  };
  return {win,doc,store,calls,accepted,archive,
    start(){stop=startActivity({store,win,doc,request,now:()=>1_800_000_000_000+elapsed,monotonic:()=>elapsed});},
    stop(){stop?.();}, loseReply(){lost=true;}, advance(ms){elapsed+=ms;},
    async tick(){for(const fn of intervals.values())fn();await settle();},
    async pending(){for(const [id,fn] of timeouts){timeouts.delete(id);fn();}await settle();},
    async hidden(flag){doc.hidden=flag;doc.dispatchEvent(new Event('visibilitychange'));await settle();},
    allEvents(){return calls.flatMap(c=>c.data.events || []);}
  };
}
test('online sessions report foreground gameplay time and semantic events with one-based chapter steps',async t=>{
  const b=browser();b.start();t.after(()=>b.stop());await settle();
  const [join]=b.calls;
  assert.equal(join.data.state,'menu');
  assert.match(join.data.guestKey,/^[a-f0-9-]{36}$/);
  assert.equal(join.data.snapshot.level,1);
  b.advance(10000);
  b.store.setState({playing:true,runId:1,modal:'intro',ready:false});
  b.advance(3000);
  b.store.setState({ready:true,modal:null,renderer:'WebGL 2',room:'Living room'});
  b.advance(6000);
  b.store.setState({modal:'pause'});
  b.advance(4000);
  await b.tick();
  assert.equal(b.calls.at(-1).data.activeMs,6000);
  assert.equal(b.calls.at(-1).data.state,'paused');
  b.store.setState({modal:null});
  b.advance(2500);await b.hidden(true);
  assert.equal(b.calls.at(-1).data.state,'away');
  assert.equal(b.calls.at(-1).data.activeMs,2500);
  b.advance(240000);await b.hidden(false);
  assert.equal(b.calls.at(-1).data.activeMs,0);
  b.advance(800);
  gameActivity('jump',b.store.getState().save);
  await b.pending();
  assert.equal(b.calls.at(-1).data.activeMs,800);
  assert.equal(b.calls.at(-1).data.snapshot.room,'Living room');
  assert.equal(b.calls.at(-1).data.snapshot.renderer,'WebGL 2');
  assert.deepEqual(b.allEvents().map(e=>e.type),['game_started','room_changed','paused','resumed','jump']);
  for (const e of b.allEvents()) {assert.equal(e.level,1);assert.equal(e.step,1);}
});
test('failed reply retries the identical sequence while new events and state remain buffered',async t=>{
  const b=browser();b.start();t.after(()=>b.stop());await settle();
  b.loseReply();
  gameActivity('jump',fresh());await b.pending();
  const original=b.calls.at(-1).data;
  b.win.navigator.onLine=false;
  gameActivity('interaction',fresh(),'pickup:sketchbook');
  b.store.setState({settings:{...defaults,language:'മലയാളം'}});
  await b.pending();
  assert.equal(b.calls.length,2);
  b.win.navigator.onLine=true;
  b.win.dispatchEvent(new Event('online'));await settle();
  assert.deepEqual(b.calls[2].data,original);
  assert.equal(b.calls[3].data.sequence,2);
  assert.equal(b.calls[3].data.snapshot.language,'മലയാളം');
  assert.deepEqual(b.calls[3].data.events.map(e=>e.value),['pickup:sketchbook','language']);
});
test('identity change seals each visit with its original credentials and does not transfer queued events',async t=>{
  const b=browser();b.start();t.after(()=>b.stop());await settle();
  const guest=b.calls[0].data;
  b.win.navigator.onLine=false;
  gameActivity('jump',fresh());
  b.store.setState({account});
  gameActivity('brother_changed',fresh(),'Joel');
  b.store.setState({account:null});
  b.win.navigator.onLine=true;
  b.win.dispatchEvent(new Event('online'));await settle();
  const joins=b.calls.filter(c=>c.path.endsWith('/session'));
  assert.equal(joins.length,3);
  const signed=joins.find(c=>c.headers.Authorization);
  assert.equal(signed.headers.Authorization,'Bearer '+account.token);
  assert.equal(signed.data.guestKey,undefined);
  const signedCalls=b.calls.filter(c=>c.data.sessionId===signed.data.sessionId);
  assert.deepEqual(signedCalls.flatMap(c=>c.data.events||[]).map(e=>e.type),['brother_changed']);
  assert.ok(signedCalls.every(c=>c.headers.Authorization==='Bearer '+account.token));
  assert.equal(signedCalls.at(-1).data.state,'ended');
  const guestCalls=b.calls.filter(c=>c.data.sessionId===guest.sessionId);
  assert.deepEqual(guestCalls.flatMap(c=>c.data.events||[]).map(e=>e.type),['jump']);
  assert.ok(guestCalls.every(c=>c.data.guestKey===guest.guestKey && !c.headers.Authorization));
  assert.equal(guestCalls.at(-1).data.state,'ended');
  assert.notEqual(joins.at(-1).data.guestKey,guest.guestKey);
});
test('a suspended page resumes its own visit and omits time spent in the back-forward cache',async t=>{
  const b=browser();b.start();t.after(()=>b.stop());await settle();
  const id=b.calls[0].data.sessionId;
  b.store.setState({playing:true,ready:true,runId:1});
  b.advance(2300);
  b.win.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));await settle();
  assert.equal(b.calls.at(-1).data.state,'away');
  assert.equal(b.calls.at(-1).data.activeMs,2300);
  b.advance(180000);
  b.win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));await settle();
  assert.equal(b.calls.at(-1).data.state,'playing');
  assert.equal(b.calls.at(-1).data.activeMs,0);
  assert.ok(b.calls.every(c=>c.data.sessionId===id));
});
test('a long outage retains a bounded recent event history and flushes it in ordered batches',async t=>{
  const b=browser();b.win.navigator.onLine=false;b.start();t.after(()=>b.stop());
  b.store.setState({playing:true,ready:true,runId:1});
  for (let i=0;i<300;i++) {b.advance(1000);gameActivity('jump',fresh());}
  await b.pending();
  assert.equal(b.calls.length,0);
  b.win.navigator.onLine=true;b.win.dispatchEvent(new Event('online'));await settle();
  const batches=b.calls.filter(c=>c.path.endsWith('/batch')).map(c=>c.data);
  assert.equal(batches.length,8);
  batches.forEach((batch,i)=>{assert.equal(batch.sequence,i+1);assert.equal(batch.events.length,32);});
  assert.equal(batches.reduce((sum,s)=>sum+s.activeMs,0),60000);
  assert.ok(batches[0].events[0].at<batches.at(-1).events.at(-1).at);
});
test('offline page-close tail resumes only with the matching user; standalone opens no connections',async t=>{
  const file=browser({protocol:'file:'});
  file.start();await file.tick();file.stop();assert.equal(file.calls.length,0);
  const first=browser({profile:account});first.win.navigator.onLine=false;first.start();
  gameActivity('jump',fresh());
  first.win.dispatchEvent(new Event('pagehide'));first.stop();
  assert.ok(first.archive.size);
  assert.ok(![...first.archive.values()].join('').includes(account.token));
  const next=browser({archive:first.archive});
  next.start();t.after(()=>next.stop());await settle();
  assert.equal(next.calls.length,1);
  assert.ok(next.calls[0].data.guestKey);
  next.store.setState({account});await settle();
  const restored=next.calls.find(c=>c.data.events?.some(e=>e.type==='jump'));
  assert.equal(restored.headers.Authorization,'Bearer '+account.token);
  assert.equal(restored.data.state,'ended');
  assert.equal(restored.data.guestKey,undefined);
});
test('game awards record the completed chapter, collectible and achievement using the real store action',()=>{
  const original=useGame.getState();
  const events=[],unsub=onGameActivity(e=>events.push(e));
  try {
    const save={...fresh(1),completed:[0],step:chapters[1].tasks.length-2};
    useGame.setState({save});
    useGame.getState().finishStep();
    useGame.getState().finishStep();
    assert.deepEqual(events.filter(e=>e.type==='objective_completed').map(e=>[e.level,e.step]),[[2,3],[2,4]]);
    assert.ok(events.some(e=>e.type==='treasure_collected' && e.value===chapters[1].treasure));
    assert.ok(events.some(e=>e.type==='chapter_completed' && e.level===2));
    assert.ok(events.some(e=>e.type==='achievement_unlocked' && e.value==='Light keeper'));
  } finally {unsub();useGame.setState(original,true);}
});
