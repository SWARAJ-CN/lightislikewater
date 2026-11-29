import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { admin } from '../server/routes/admin.js';
import { ActivitySession, ActivityBatch } from '../server/models/activity.js';
import { User, PlayerProgress } from '../server/models/player.js';
import { presenceWindowMs } from '../shared/game-data/activity.js';
import { mongoTestOptions, startTestMongo } from './helpers/mongo.js';

const testToken = 'reporting-' + 'A'.repeat(40);

async function reportApi(t) {
  const old = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = testToken;
  const app = express();
  app.use('/api/admin', admin);
  app.use((error,_req,res,_next) => res.status(error.status || 500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    if (old === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = old;
    await new Promise(resolve => server.close(resolve));
  });
  return async (path, token = testToken) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/admin/' + path,
      { headers: token ? { authorization: 'Bearer ' + token } : {} });
    return { status: response.status, cache: response.headers.get('cache-control'), data: await response.json() };
  };
}

test('admin reports require a separate secret and fail closed during database outages', async t => {
  const get = await reportApi(t);
  for (const route of ['summary','sessions','players','events']) {
    assert.equal((await get(route,null)).status,401);
    assert.equal((await get(route,'ordinary.player.jwt')).status,401);
  }
  const offline = await get('sessions');
  assert.equal(offline.status,503);
  assert.equal(offline.cache,'private, no-store');
  process.env.ADMIN_API_TOKEN = '';
  assert.equal((await get('summary')).status,503);
});

test('admin reports reject malformed filters and cursors before querying MongoDB', async t => {
  const get = await reportApi(t);
  Object.defineProperty(mongoose.connection,'readyState',{ configurable:true, get:()=>1 });
  t.after(()=>delete mongoose.connection.readyState);
  for (const route of ['summary?userId=x','players?username%5B%24gt%5D=x','players?userId=1','players?limit=101',
    'events?cursor=no','events?level=9','events?type=bogus','sessions?state=unknown','sessions?online=maybe',
    'events?from=2026-02-30T00:00:00Z','players?from=2026-02-02T00:00:00Z&until=2026-02-01T00:00:00Z']) {
    assert.equal((await get(route)).status,400,route);
  }
  assert.equal((await get('unknown-route')).status,404);
});

test('real MongoDB admin reports deduplicate presence, page event batches and isolate private fields',
  mongoTestOptions, async t => {
    await startTestMongo(t);
    const get = await reportApi(t);
    const now = new Date(), stale = new Date(+now - presenceWindowMs - 1000);
    const [a,b,c] = Array.from({length:3},()=>new mongoose.Types.ObjectId());
    await User.collection.insertMany([a,b,c].map((_id,i)=>({_id,username:'Player '+i,email:'hidden'+i+'@test.invalid',
      passwordHash:'private-test-hash',createdAt:now})));
    await PlayerProgress.collection.insertOne({userId:a,currentLevel:2,completedLevels:[1],unlockedLevels:[1,2],achievements:[],collectibles:['Garden shell']});
    const ids = Array.from({length:6},()=>randomUUID());
    const sessions = [
      [a,'playing',now,1000], [a,'menu',now,2500], [b,'paused',stale,1750],
      [null,'away',now,0], [null,'playing',now,300], [a,'ended',now,200]
    ].map(([userId,state,lastSeenAt,activeMs],i)=>({_id:ids[i],userId,username:userId ? (userId===b?'Player 1':'Player 0') : 'Guest',
      lastSeenAt,joinedAt:stale,endedAt:state==='ended'?now:null,activeMs,state,totalEvents:i===0?5:1,
      network:{ip:'192.0.2.12',source:'fixture'},snapshot:{level:i===0?2:1},pending:{secret:'never'},guestKeyHash:'private-test-hash'}));
    await ActivitySession.collection.insertMany(sessions);
    const makeEvent=(type,level=1)=>({type,level,step:1,at:now});
    await ActivityBatch.collection.insertMany([
      {_id:ids[0]+':0',sessionId:ids[0],userId:a,username:'Player 0',receivedAt:stale,sequence:0,events:[makeEvent('joined')]},
      {_id:ids[0]+':1',sessionId:ids[0],userId:a,username:'Player 0',receivedAt:now,sequence:1,
        events:Array.from({length:4},()=>makeEvent('jump',2))},
      {_id:ids[4]+':0',sessionId:ids[4],userId:null,username:'Guest',receivedAt:stale,sequence:0,events:[makeEvent('joined')]}
    ]);
    const {data:summary} = await get('summary');
    assert.equal(summary.registeredPlayers,3);
    assert.equal(summary.sessions,6);
    assert.equal(summary.guestSessions,2);
    assert.equal(summary.onlineSessions,3);
    assert.equal(summary.playingSessions,2);
    assert.equal(summary.onlineSignedInPlayers,1);
    assert.equal(summary.activeMs,5750);
    assert.deepEqual(summary.currentLevelDistribution,[{level:2,players:1}]);
    const player=(await get('players?userId='+a)).data.items[0];
    assert.equal(player.username,'Player 0');
    assert.equal(player.sessions,3);
    assert.equal(player.onlineSessions,2);
    assert.equal(player.activeMs,3700);
    assert.equal(player.progress.currentLevel,2);
    assert.equal(player.email,undefined);
    assert.equal(player.passwordHash,undefined);
    assert.equal((await get('players?userId='+c)).data.items[0].sessions,0);
    assert.equal((await get('sessions?online=true&kind=account')).data.items.length,2);
    assert.equal((await get('sessions?online=false')).data.items.length,3);
    const session=(await get('sessions?sessionId='+ids[0])).data.items[0];
    assert.equal(session.network.ip,'192.0.2.12');
    assert.equal(session.guestKeyHash,undefined);
    assert.equal(session.pending,undefined);
    const url='events?userId='+a+'&level=2&limit=2';
    const p1=(await get(url)).data;
    assert.deepEqual(p1.items.map(e=>e.index),[3,2]);
    const p2=(await get(url+'&cursor='+p1.nextCursor)).data;
    assert.deepEqual(p2.items.map(e=>e.index),[1,0]);
    assert.equal(p2.nextCursor,null);
    assert.deepEqual((await get('events?kind=guest&type=joined')).data.items.map(e=>e.sessionId),[ids[4]]);
    await ActivityBatch.collection.insertMany([9,10].map(sequence => ({
      _id:ids[1]+':'+sequence, sessionId:ids[1], sequence, userId:a, username:'Player 0', receivedAt:now,
      events:[makeEvent('game_started')]
    })));
    const ties = 'events?sessionId='+ids[1].toUpperCase()+'&limit=1';
    const newer = (await get(ties)).data;
    const older = (await get(ties+'&cursor='+newer.nextCursor)).data;
    assert.deepEqual([...newer.items,...older.items].map(event => event.sequence),[10,9]);
    assert.equal(older.nextCursor,null);
    for (const [endpoint,key,total] of [['players','userId',3],['sessions','sessionId',6]]) {
      const seen=new Set();
      let cursor=null;
      do {
        const page=(await get(endpoint+'?limit=1'+(cursor?'&cursor='+cursor:''))).data;
        for(const row of page.items) {assert.ok(!seen.has(row[key]));seen.add(row[key]);}
        cursor=page.nextCursor;
      } while(cursor);
      assert.equal(seen.size,total);
    }
  });
