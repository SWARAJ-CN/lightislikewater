import test from 'node:test';
import assert from 'node:assert/strict';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { app } from '../server/server.js';
import { User, PlayerProgress, GameSettings } from '../server/models/player.js';
import { fresh, defaults } from '../shared/game-data/progress.js';
function http(method, url, body, token) {
  return new Promise((resolve, reject) => {
    const chunks = [],
      socket = new Duplex({
        read() {},
        write(chunk, encoding, done) {
          chunks.push(Buffer.from(chunk));
          done();
        }
      });
    socket.remoteAddress = '127.0.0.1';
    const req = new IncomingMessage(socket),
      res = new ServerResponse(req);
    req.method = method;
    req.url = url;
    req.headers = {
      host: 'localhost',
      ...(token ? {
        authorization: 'Bearer ' + token
      } : {})
    };
    req.httpVersion = '1.1';
    if (body) {
      const b = Buffer.from(JSON.stringify(body));
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(b.length);
      req.push(b);
    }
    req.push(null);
    req.complete = true;
    res.assignSocket(socket);
    res.on('finish', () => {
      const raw = Buffer.concat(chunks).toString().split('\r\n\r\n').slice(1).join('\r\n\r\n');
      try {
        resolve({
          status: res.statusCode,
          data: JSON.parse(raw)
        });
      } catch (e) {
        reject(e);
      }
    });
    app(req, res);
  });
}
test('REST health and guest availability without MongoDB', async () => {
  assert.deepEqual((await http('GET', '/api/health')).data, {
    status: 'ok',
    cloud: false
  });
  assert.equal((await http('GET', '/api/player')).status, 503);
});
test('authorization, bcrypt, registration, login and player REST round-trip with model doubles', async t => {
  const old = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-only-' + String(1).repeat(40);
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1
  });
  t.after(() => {
    delete mongoose.connection.readyState;
    if (old === undefined) delete process.env.JWT_SECRET;else process.env.JWT_SECRET = old;
  });
  const users = new Map(),
    progress = new Map(),
    settings = new Map();
  t.mock.method(User, 'create', async data => {
    if (users.has(data.email)) throw Object.assign(Error(), {
      code: 11000
    });
    const u = {
      ...data,
      _id: new mongoose.Types.ObjectId()
    };
    users.set(data.email, u);
    return u;
  });
  t.mock.method(User, 'findOne', query => ({
    select: async () => users.get(query.email)
  }));
  for (const [model, store] of [[PlayerProgress, progress], [GameSettings, settings]]) {
    t.mock.method(model, 'findOne', q => ({
      lean: async () => store.get(q.userId) || null
    }));
    t.mock.method(model, 'updateOne', async (q, changes) => {
      const prev = store.get(q.userId);
      if (!prev || prev.revision <= changes.$set.revision) store.set(q.userId, changes.$set);
    });
  }
  const form = {
    email: 'toto@example.test',
    username: 'Toto',
    password: 'brass-lamp-keepsake'
  };
  assert.equal((await http('POST', '/api/auth/register', {
    ...form,
    email: {
      $ne: null
    }
  })).status, 400);
  const reg = await http('POST', '/api/auth/register', form);
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  const saved = users.get(form.email);
  assert.ok(await bcrypt.compare(form.password, saved.passwordHash));
  assert.equal(saved.password, undefined);
  assert.equal((await http('POST', '/api/auth/register', form)).status, 409);
  assert.equal((await http('POST', '/api/auth/login', {
    ...form,
    password: 'wrong'
  })).status, 401);
  const login = await http('POST', '/api/auth/login', form);
  assert.equal(login.status, 200);
  const token = login.data.token;
  assert.equal((await http('GET', '/api/player', null, 'invalid')).status, 401);
  assert.equal((await http('PUT', '/api/player', {
    progress: []
  }, token)).status, 400);
  const checkpoint = {
    ...fresh(2),
    started: true,
    completed: [0, 1],
    treasures: ['Garden shell', 'Lantern ember'],
    updated: Date.now()
  };
  const put = await http('PUT', '/api/player', {
    progress: checkpoint,
    settings: {
      ...defaults,
      hud: {...defaults.hud, handedness: 'left', scale: 1.15,
        positions: {...defaults.hud.positions, tools: {x: .33, y: .72}}},
      volume: .2,
      fps: 30,
      language: 'हिन्दी',
      voiceLanguage: 'fr'
    }
  }, token);
  assert.equal(put.status, 200);
  const data = (await http('GET', '/api/player', null, token)).data;
  assert.equal(data.progress.level, 2);
  assert.equal(data.settings.volume, .2);
  assert.equal(data.settings.fps, 30);
  assert.equal(data.settings.hud.handedness, 'left');
  assert.equal(data.settings.hud.scale, 1.15);
  assert.deepEqual(data.settings.hud.positions.tools, {x: .33, y: .72});
  assert.equal(data.settings.language, 'हिन्दी');
  assert.equal(data.settings.voiceLanguage, 'fr');
  assert.deepEqual(data.progress.achievements, ['Light keeper']);
  const other = (await http('POST', '/api/auth/register', {
    ...form,
    email: 'joel@example.test',
    username: 'Joel'
  })).data;
  assert.equal((await http('GET', '/api/player', null, other.token)).data.progress.level, 0);
});
