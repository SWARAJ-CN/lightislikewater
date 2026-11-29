import { useGame } from '../store/game.js';
import { onGameActivity } from './activityEvents.js';

const heartbeat = 15000;
const archiveKey = 'lumen.closedActivity.v1';
const maxEvents = 256;
const batchSize = 32;

function uuid(crypto) {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}
function presence(game, hidden) {
  if (hidden) return 'away';
  if (!game.playing) return 'menu';
  return game.ready && !game.modal ? 'playing' : 'paused';
}
function snapshot({save, settings, renderer, room, playing}) {
  return {
    level:save.level+1, step:save.step+1, brother:save.brother, light:save.light, sailing:save.sailing,
    completedLevels:save.completed.map(n => n+1), treasures:[...save.treasures], achievements:[...save.achievements],
    free:save.free, openingSeen:save.openingSeen, language:settings.language, quality:settings.quality,
    renderer:renderer || null, room:playing ? room || null : null
  };
}

export function startActivity({store=useGame, win=window, doc=document, request=fetch, now=Date.now,
  monotonic=()=>performance.now()} = {}) {
  if (!['http:', 'https:'].includes(win.location.protocol) || !win.crypto?.getRandomValues) return () => {};
  let current, delayed, disposed = false, suspended = false;
  let lastTick = monotonic();
  const sessions = new Set();

  // A closed tab can lose its final keepalive request. Save the bounded tail
  // for the next navigation in this tab. Credentials stay in the account store.
  function archive() {
    try {
      const closed = Array.from(sessions).filter(s=>s.state==='ended').slice(-4);
      const data = closed.map(({token,busy,nextAttempt,failures,halted,...saved})=>saved);
      if (data.length) win.sessionStorage.setItem(archiveKey,JSON.stringify(data));
      else win.sessionStorage.removeItem(archiveKey);
    } catch { /* The game can run with browser storage disabled. */ }
  }
  function open(game) {
    const owner = game.account?.id || null;
    const state = presence(game,doc.hidden);
    const view = snapshot(game);
    const s = {id:uuid(win.crypto), owner, guestKey:owner ? null : uuid(win.crypto), token:game.account?.token,
      initial:view, initialState:state, view, state, sequence:0, joined:false, flight:null,
      pending:[], activeMs:0, due:false, busy:false, halted:false, failures:0, nextAttempt:0};
    sessions.add(s);
    return s;
  }
  function accountTime() {
    const tick = monotonic();
    if (current?.state==='playing') current.activeMs = Math.min(60000, current.activeMs + Math.max(0,tick-lastTick));
    lastTick = tick;
  }
  function event(type, save, value) {
    record({type,level:save.level+1,step:save.step+1,...(value===undefined ? {} : {value})});
  }
  function record(data) {
    if (!current || current.state==='ended' || current.halted) return;
    if (current.pending.length === maxEvents) current.pending.shift();
    current.pending.push({...data,at:now()});
    schedule();
  }
  function schedule() {
    if (disposed || delayed!==undefined) return;
    delayed = win.setTimeout(()=>{
      delayed=undefined;
      flushCurrent();
    },750);
  }
  function makeBatch(s) {
    const events = s.pending.splice(0,batchSize);
    const last = s.pending.length===0;
    const batch = {sequence:s.sequence+1, events, snapshot:s.view,
      state:s.state==='ended' && !last ? 'away' : s.state, activeMs:Math.floor(s.activeMs)};
    s.activeMs -= batch.activeMs;
    s.due=!last;
    return batch;
  }
  async function send(s) {
    if (s.busy || s.halted || !sessions.has(s) || s.nextAttempt>now() || win.navigator.onLine===false) return;
    const account=store.getState().account;
    const token=s.owner && (account?.id===s.owner ? account.token : s.token);
    if (s.owner && !token) return;
    s.busy=true;
    let immediate=false;
    try {
      let path, body;
      if (!s.joined) {
        path='session'; body={snapshot:s.initial,state:s.initialState};
      } else {
        if (!s.flight && !s.due) return;
        s.flight ??= makeBatch(s);
        path='batch'; body=s.flight;
      }
      const response=await request('/api/activity/'+path,{
        method:'POST', keepalive:true, credentials:'same-origin',
        headers:{'Content-Type':'application/json', ...(token ? {Authorization:'Bearer '+token} : {})},
        body:JSON.stringify({...body,sessionId:s.id,...(s.owner ? {} : {guestKey:s.guestKey})}),
        ...(typeof AbortSignal!=='undefined' && AbortSignal.timeout ? {signal:AbortSignal.timeout(8000)} : {})
      });
      if (!response.ok) {
        if (response.status===409 && s.joined) {
          // A server-side recovery or a concurrent replay from a closed tab
          // may have changed the last accepted sequence. Read its receipt again.
          s.joined=false;
          throw Error('Refresh activity receipt');
        } else if ([400,401,403,409].includes(response.status)) {
          s.halted=true;
          if (s.state==='ended') sessions.delete(s);
        } else if (response.status===404 && s.joined) {
          s.joined=false;
          s.sequence=0;
          if (s.flight) s.flight.sequence=1;
        } else throw Error('Activity service unavailable');
        return;
      }
      const ack=await response.json();
      if (ack.sessionId!==s.id || !Number.isSafeInteger(ack.sequence)) throw Error('Missing activity receipt');
      s.failures=0; s.nextAttempt=0;
      if (!s.joined) {
        s.joined=true;
        if (s.flight && ack.sequence>=s.flight.sequence) s.flight=null;
        s.sequence=ack.sequence;
        if (s.flight) s.flight.sequence=ack.sequence+1;
      } else {
        if (ack.sequence<s.flight.sequence) throw Error('Unacknowledged activity batch');
        s.sequence=ack.sequence;
        s.flight=null;
      }
      if (ack.state==='ended') sessions.delete(s);
      else immediate=!!(s.due || s.flight);
    } catch {
      s.failures=Math.min(5,s.failures+1);
      s.nextAttempt=now()+Math.min(60000,1000 * 2**(s.failures-1));
    } finally {
      s.busy=false;
      if (s.state==='ended') archive();
      if (immediate) void send(s);
    }
  }
  function flushCurrent() {
    if (current && current.state!=='ended') {
      accountTime();
      current.due=true;
    }
    for (const session of sessions) void send(session);
  }
  function close(s) {
    if (!s || s.state==='ended') return;
    accountTime();
    s.state='ended'; s.closedAt=now(); s.due=true;
    // Expired credentials must never be silently attributed to a new guest.
    if (s.halted) sessions.delete(s);
    while (sessions.size>4) sessions.delete(sessions.values().next().value);
    archive();
    void send(s);
  }
  // Only restore sealed sessions. Opening another tab starts a distinct
  // identity and cannot end the opener's live session.
  try {
    const previous=JSON.parse(win.sessionStorage.getItem(archiveKey) || '[]');
    for (const saved of previous.slice(-4)) {
      if (saved.state==='ended' && saved.closedAt>now()-86400000 && Array.isArray(saved.pending) && saved.pending.length<=maxEvents) {
        sessions.add({...saved,token:null,busy:false,failures:0,nextAttempt:0,halted:false});
      }
    }
  } catch { /* A malformed archive does not block the journey. */ }
  current=open(store.getState());
  for (const s of sessions) void send(s);

  function visibility() {
    if (!current || current.state==='ended') return;
    accountTime();
    current.state=presence(store.getState(),suspended || doc.hidden);
    flushCurrent();
  }
  function reconnect() {
    for (const s of sessions) s.nextAttempt=0;
    flushCurrent();
  }
  function hide(e) {
    if (e.persisted) {
      suspended=true;
      visibility();
    }
    else close(current);
  }
  function show(e) {
    if (e.persisted) {
      suspended=false;
      visibility();
    }
  }
  const unsub=store.subscribe((next, prev)=>{
    if ((next.account?.id || null)!==current.owner) {
      close(current);
      current=open(next);
      lastTick=monotonic();
      reconnect();
      return;
    }
    if (current.state==='ended') return;
    if (next.account?.token && next.account.token!==current.token) {
      current.token=next.account.token;
      current.halted=false;
      reconnect();
    }
    accountTime();
    const nextState=presence(next,suspended || doc.hidden);
    const statusChanged=current.state!==nextState;
    current.state=nextState;
    const relevant=next.save!==prev.save || next.settings!==prev.settings || next.renderer!==prev.renderer ||
      next.playing!==prev.playing || next.room!==prev.room;
    if (relevant) current.view=snapshot(next);
    if (next.playing && next.runId!==prev.runId && next.modal!=='opening') event('game_started',next.save);
    if (next.playing && prev.modal==='opening' && next.modal==='intro') event('game_started',next.save);
    if (!next.playing && prev.playing) event('returned_to_menu',prev.save);
    if (next.playing && next.room && next.room!==prev.room) event('room_changed',next.save,next.room);
    if (next.playing && next.modal==='pause' && prev.modal!=='pause') event('paused',next.save);
    if (next.playing && !next.modal && prev.modal==='pause') event('resumed',next.save);
    if (next.save.openingSeen && !prev.save.openingSeen && prev.modal==='opening') event('opening_completed',next.save);
    if (next.settings!==prev.settings) {
      for (const k of Object.keys(next.settings)) {
        if (JSON.stringify(next.settings[k])!==JSON.stringify(prev.settings[k])) event('settings_changed',next.save,k);
      }
    }
    if (statusChanged) schedule();
  });
  const stopEvents=onGameActivity(record);
  win.addEventListener('pagehide',hide);
  win.addEventListener('pageshow',show);
  win.addEventListener('online',reconnect);
  doc.addEventListener('visibilitychange',visibility);
  const timer=win.setInterval(()=>{
    if (!suspended && !doc.hidden) flushCurrent();
  },heartbeat);
  return ()=>{
    disposed=true;
    unsub(); stopEvents();
    win.clearInterval(timer); win.clearTimeout(delayed);
    win.removeEventListener('pagehide',hide);
    win.removeEventListener('pageshow',show);
    win.removeEventListener('online',reconnect);
    doc.removeEventListener('visibilitychange',visibility);
    close(current);
  };
}
