import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { activityRouter, repairActivityHistory } from '../server/routes/activity.js';
import { authorize } from '../server/routes/api.js';
import { ActivitySession, ActivityBatch } from '../server/models/activity.js';
import { User } from '../server/models/player.js';
import { mongoTestOptions, startTestMongo } from './helpers/mongo.js';

const snapshot = {
  level: 1, step: 1, brother: 'Toto', light: 0, sailing: false,
  completedLevels: [], treasures: [], achievements: [], free: false, openingSeen: true,
  language: 'മലയാളം', quality: 'Auto', room: null, renderer: 'WebGL 2'
};
const batch = {
  snapshot, state: 'playing', sequence: 1, activeMs: 60_000,
  events: [{ type: 'interaction', at: Date.now(), level: 1, step: 1, value: 'photo' }]
};

async function listen(t) {
  const app = express();
  app.use(express.json({limit:'24kb'}), activityRouter(authorize));
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({error: 'Request failed'}));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return async (path, body, token) => {
    const reply = await fetch(base + '/' + path, {method: 'POST',
      headers: {'Content-Type':'application/json', ...(token ? {authorization:'Bearer ' + token} : {})},
      body: JSON.stringify(body)});
    return {status: reply.status, data: await reply.json()};
  };
}

test('activity endpoints validate identities, snapshots and event types before writing', async t => {
  const post = await listen(t);
  const guest = {sessionId: randomUUID(), guestKey: randomUUID()};
  assert.equal((await post('session', {sessionId: guest.sessionId, snapshot})).status, 400);
  assert.equal((await post('session', {...guest, snapshot, ip:'127.0.0.1'})).status, 400);
  assert.equal((await post('session', {...guest, snapshot, username:'someone'})).status, 400);
  assert.equal((await post('session', {...guest, snapshot}, 'invalid')).status, 401);
  assert.equal((await post('session', {...guest, snapshot:{...snapshot, step:50}})).status, 400);
  assert.equal((await post('batch', {...guest, ...batch, activeMs:60_001})).status, 400);
  assert.equal((await post('batch', {...guest, ...batch, events:Array(33).fill(batch.events[0])})).status, 400);
  for (const event of [{type:'joined'}, {type:'jump',value:10}, {type:'interaction',value:'arbitrary text'}]) {
    assert.equal((await post('batch', {...guest, ...batch, events:[{at:Date.now(), level:1, step:1, ...event}]})).status, 400);
  }
});

test('MongoDB persists ordered guest and account history across retries, write failures and concurrent batches',
  mongoTestOptions, async t => {
    await startTestMongo(t);
    await Promise.all([User.init(), ActivitySession.init(), ActivityBatch.init()]);
    const post = await listen(t);
    const guest = {sessionId: randomUUID(), guestKey: randomUUID()};
    const start = () => post('session', {...guest, snapshot});
    const send = (sequence, changes={}) => post('batch', {...guest, ...batch, sequence, ...changes});
    const read = () => ActivitySession.findById(guest.sessionId).select('+guestKeyHash +pending').lean();
    const history = () => ActivityBatch.find({sessionId: guest.sessionId}).sort({sequence:1}).lean();
    assert.deepEqual((await Promise.all([start(), start()])).map(r=>r.status), [200,200]);
    assert.equal((await post('session', {...guest, guestKey:randomUUID(), snapshot})).status, 409);
    assert.equal((await send(1, {guestKey:randomUUID()})).status, 404);
    const initial = await read();
    assert.equal(initial.username, 'Guest');
    assert.equal(initial.userId, null);
    assert.equal(initial.network.ip, '127.0.0.1');
    assert.equal(initial.network.source, 'non-public');
    assert.match(initial.guestKeyHash, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(initial).includes(guest.guestKey), false);
    assert.deepEqual((await history()).map(b=>b.events[0].type), ['joined']);
    assert.equal((await send(3)).data.expectedSequence, 1);
    assert.deepEqual((await Promise.all([send(1),send(1)])).map(r=>r.data.sequence), [1,1]);
    const played = await read();
    assert.ok(played.activeMs <= played.lastSeenAt - played.joinedAt);
    assert.equal(played.totalEvents, 2);
    assert.equal((await send(1, {state:'away'})).data.state, 'playing');

    // Fail after the single-document CAS commits, before the history write.
    const original = ActivityBatch.updateOne.bind(ActivityBatch);
    let fail = true;
    t.mock.method(ActivityBatch, 'updateOne', (...args) => {
      if (fail) { fail = false; throw Error('Injected write failure'); }
      return original(...args);
    });
    assert.equal((await send(2, {state:'paused', events:[], activeMs:0})).status, 500);
    assert.ok((await read()).pending);
    await repairActivityHistory();
    assert.equal((await read()).pending, undefined);
    assert.equal((await send(2, {state:'paused', events:[], activeMs:0})).status, 200);
    assert.equal((await send(3, {state:'paused',events:[],activeMs:0})).status, 200);
    assert.deepEqual((await history()).map(b=>b.sequence), [0,1,2]);
    assert.equal((await send(4, {state:'ended',events:[],activeMs:0})).status, 200);
    assert.equal((await send(5)).status, 409);
    assert.equal((await start()).data.state, 'ended');
    const all = await history();
    assert.deepEqual(all.map(b=>b.sequence), [0,1,2,4]);
    assert.deepEqual(all.flatMap(b=>b.events.map(e=>e.type)), ['joined','interaction','session_ended']);
    assert.equal((await read()).activeMs, all.reduce((sum,b)=>sum+b.activeMs,0));

    const oldSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'activity-test-only-' + randomUUID();
    t.after(() => {
      if (oldSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = oldSecret;
    });
    const user = await User.create({username:'Sailor', email:'qa@example.test', passwordHash:'test-only'});
    const token = jwt.sign({},process.env.JWT_SECRET,{subject:user.id, issuer:'lumen',audience:'lumen-player',expiresIn:60});
    const signedIn = {sessionId:randomUUID(),snapshot};
    assert.equal((await post('session', signedIn, token)).status, 200);
    const signedRow = await ActivitySession.findById(signedIn.sessionId).lean();
    assert.equal(String(signedRow.userId), user.id);
    assert.equal(signedRow.username, user.username);
    assert.equal((await post('batch', {...batch,sessionId:signedIn.sessionId,guestKey:randomUUID()})).status, 404);
    assert.equal((await post('batch', {...batch,sessionId:guest.sessionId}, token)).status, 404);
    assert.equal((await post('batch', {...batch,sessionId:signedIn.sessionId}, token)).status, 200);
  });
