import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {useGame} from '../client/src/store/game.js';
import {authenticate, logout, startSync} from '../client/src/services/cloud.js';
import {fresh, defaults} from '../shared/game-data/progress.js';

test('publish authenticated identity before cloud progress and keep guest and account saves distinct', async t => {
  const original = useGame.getState();
  const memory = new Map();
  const browser = new EventTarget();
  const descriptors = new Map();
  for (const [key, value] of Object.entries({
    window: browser, location: {protocol:'https:'},
    localStorage: {getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v)}
  })) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {configurable:true, value});
  }
  const guest = {...fresh(), openingSeen:true};
  useGame.setState({account:null, save:guest, settings:defaults, sync:''});
  memory.set('lumen.save.guest', JSON.stringify(guest));
  const account = {id:'test-profile', username:'Luz', token:'fixture-token'};
  let authResponse = account, download, upload;
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('/api/auth/')) return Response.json(authResponse);
    assert.equal(url, '/api/player');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (options.method === 'GET') return new Promise(resolve => {download = resolve;});
    writes.push(JSON.parse(options.body));
    return new Promise(resolve => {upload = resolve;});
  });
  const stop = startSync();
  t.after(() => {
    stop();
    useGame.setState(original, true);
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  authResponse = {};
  await assert.rejects(authenticate('login', {}), /Cloud service is unavailable/);
  assert.equal(useGame.getState().account, null);

  authResponse = account;
  await authenticate('register', {}, {voiceLanguage:'hi'});
  assert.deepEqual(useGame.getState().account, account);
  assert.deepEqual(JSON.parse(memory.get('lumen.account')), account);
  download(Response.json({error:'Offline'}, {status:503}));
  await nextTurn();
  assert.equal(useGame.getState().sync, 'Offline');
  assert.equal(useGame.getState().account.username, 'Luz');
  assert.equal(writes.length, 0);

  useGame.getState().patchSave({started:true, step:1});
  browser.dispatchEvent(new Event('online'));
  const remote = {...fresh(1), started:true, completed:[0]};
  download(Response.json({progress:remote, settings:{volume:0.2,language:'Français',voiceLanguage:'en'}}));
  await nextTurn();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].progress.level, 1);
  assert.equal(writes[0].progress.openingSeen, true);
  assert.equal(writes[0].settings.volume, 0.2);
  assert.equal(writes[0].settings.language, 'Français');
  assert.equal(writes[0].settings.voiceLanguage, 'hi');

  // A fresh store reads the account and its reconciled checkpoint from disk.
  const {useGame: returning} = await import('../client/src/store/game.js?returning-profile');
  assert.equal(returning.getState().account.username, 'Luz');
  assert.equal(returning.getState().save.level, 1);

  logout();
  upload(Response.json({error:'Old upload failed'}, {status:503}));
  await nextTurn();
  assert.equal(useGame.getState().sync, '');
  assert.equal(useGame.getState().account, null);
  assert.deepEqual(useGame.getState().save, guest);

  await authenticate('login', {});
  assert.equal(useGame.getState().account.username, 'Luz');
  assert.equal(useGame.getState().save.level, 1);
  logout();
  download(Response.json({progress:remote}));
  await nextTurn();
  assert.equal(writes.length, 1);
  assert.deepEqual(useGame.getState().save, guest);
});
