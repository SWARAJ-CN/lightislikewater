import express from 'express';
import mongoose from 'mongoose';
import { createHash, timingSafeEqual } from 'node:crypto';
import { User, PlayerProgress } from '../models/player.js';
import { ActivitySession, ActivityBatch } from '../models/activity.js';
import { eventTypes, presenceWindowMs, sessionStates } from '../../shared/game-data/activity.js';

export const admin = express.Router();
const foreground = ['menu', 'playing', 'paused'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const objectId = /^[0-9a-f]{24}$/i;
const digest = token => createHash('sha256').update(token).digest();
const invalid = name => Object.assign(new Error('Invalid ' + name + '.'), { status: 400 });
const encode = tuple => Buffer.from(JSON.stringify(tuple)).toString('base64url');
const onlineSince = now => new Date(now.getTime() - presenceWindowMs);
const onlineMatch = now => ({ state: { $in: foreground }, lastSeenAt: { $gte: onlineSince(now) } });
const onlineExpr = now => ({ $and: [
  { $in: ['$state', foreground] }, { $gte: ['$lastSeenAt', onlineSince(now)] }
] });

admin.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const secret = process.env.ADMIN_API_TOKEN;
  if (!secret || secret.length < 32) return res.status(503).json({ error: 'Admin reporting is disabled.' });
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !timingSafeEqual(digest(token), digest(secret))) {
    return res.set('WWW-Authenticate', 'Bearer realm="game-admin"').status(401).json({ error: 'Admin credentials required.' });
  }
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Activity database is offline.' });
  next();
});

function parameters(req, allowed) {
  const q = req.query;
  for (const key of Object.keys(q)) {
    if (!allowed.includes(key) || typeof q[key] !== 'string' || !q[key].length || q[key].length > 300) throw invalid('query parameter');
  }
  return q;
}

function pageSize(value) {
  if (value === undefined) return 50;
  if (!/^(?:[1-9]\d?|100)$/.test(value)) throw invalid('limit');
  return Number(value);
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) throw invalid('timestamp');
  const d = new Date(value);
  if (!Number.isFinite(+d) || d.toISOString() !== (value.includes('.') ? value : value.replace('Z', '.000Z'))) throw invalid('timestamp');
  return d;
}

function dateRange(q, field) {
  const from = q.from && timestamp(q.from), until = q.until && timestamp(q.until);
  if (from && until && from >= until) throw invalid('date range');
  return from || until ? { [field]: { ...(from && { $gte: from }), ...(until && { $lt: until }) } } : {};
}

function userId(value) {
  if (!objectId.test(value)) throw invalid('userId');
  return new mongoose.Types.ObjectId(value);
}

function identityFilter(q) {
  if (q.kind !== undefined && !['guest','account'].includes(q.kind)) throw invalid('kind');
  if (q.userId && q.kind === 'guest') throw invalid('userId and kind combination');
  if (q.userId) return { userId: userId(q.userId) };
  if (q.kind === 'guest') return { userId: null };
  return q.kind === 'account' ? { userId: { $ne: null } } : {};
}

function levelNumber(s) {
  if (!/^[1-8]$/.test(s)) throw invalid('level');
  return Number(s);
}

// Cursors carry a route tag and a stable sort tuple. They contain no credentials.
function decode(value, route) {
  if (!value) return null;
  try {
    const a = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (!Array.isArray(a) || encode(a) !== value || a[0] !== route) throw invalid('cursor');
    if (route === 'players' && a.length === 2 && typeof a[1] === 'string' && objectId.test(a[1])) return a.slice(1);
    if (route === 'sessions' && a.length === 3 && typeof a[2] === 'string' && uuid.test(a[2])) return [timestamp(a[1]), a[2]];
    if (route === 'events' && a.length === 5 && typeof a[2] === 'string' && uuid.test(a[2])
        && Number.isSafeInteger(a[3]) && a[3] >= 0 && Number.isInteger(a[4]) && a[4] >= 0 && a[4] <= 32) {
      return [timestamp(a[1]), a[2], a[3], a[4]];
    }
  } catch { /* Hand-edited or stale cursor. */ }
  throw invalid('cursor');
}

function page(res, rows, limit, makeCursor) {
  const more = rows.length > limit;
  const items = rows.slice(0, limit);
  res.json({ items, nextCursor: more ? makeCursor(items.at(-1)) : null });
}

admin.get('/summary', async (req, res) => {
  parameters(req, []);
  const now = new Date();
  const [registeredPlayers, totals, activeAccounts, levelProgress] = await Promise.all([
    User.countDocuments({}),
    ActivitySession.aggregate([{ $group: {
      _id: null, sessions: { $sum: 1 }, guestSessions: { $sum: { $cond: [{ $eq: ['$userId', null] }, 1, 0] } },
      events: { $sum: '$totalEvents' }, activeMs: { $sum: '$activeMs' },
      onlineSessions: { $sum: { $cond: [onlineExpr(now), 1, 0] } },
      playingSessions: { $sum: { $cond: [{ $and: [onlineExpr(now), { $eq: ['$state','playing'] }] }, 1, 0] } }
    } }]),
    ActivitySession.aggregate([{ $match: { ...onlineMatch(now), userId: { $ne: null } } }, { $group: { _id: '$userId' } }, { $count: 'count' }]),
    PlayerProgress.aggregate([{ $group: { _id: '$currentLevel', players: { $sum: 1 } } }, { $sort: { _id: 1 } }])
  ]);
  const t = totals[0];
  res.json({ asOf: now, presenceWindowMs, registeredPlayers,
    sessions: t?.sessions || 0, guestSessions: t?.guestSessions || 0,
    onlineSessions: t?.onlineSessions || 0, onlineSignedInPlayers: activeAccounts[0]?.count || 0,
    playingSessions: t?.playingSessions || 0, events: t?.events || 0, activeMs: t?.activeMs || 0,
    currentLevelDistribution: levelProgress.map(p => ({ level: p._id, players: p.players }))
  });
});

admin.get('/players', async (req, res) => {
  const q = parameters(req, ['username','userId','limit','cursor','from','until']);
  const limit = pageSize(q.limit), cursor = decode(q.cursor, 'players'), now = new Date();
  const filter = dateRange(q, 'createdAt');
  if (q.userId) filter._id = userId(q.userId);
  if (q.username) {
    if (!/^[\p{L}\p{N} _.-]{2,32}$/u.test(q.username)) throw invalid('username');
    filter.username = q.username;
  }
  const rows = await User.aggregate([
    { $match: filter }, ...(cursor ? [{ $match: { _id: { $lt: userId(cursor[0]) } } }] : []),
    { $sort: { _id: -1 } }, { $limit: limit + 1 },
    { $project: { username: 1, createdAt: 1 } },
    { $lookup: { from: PlayerProgress.collection.name, localField: '_id', foreignField: 'userId', as: 'progress', pipeline: [
      { $project: { _id: 0, currentLevel: 1, completedLevels: 1, unlockedLevels: 1, collectibles: 1, achievements: 1, lastPlayedAt: 1 } }
    ] } },
    { $lookup: { from: ActivitySession.collection.name, localField: '_id', foreignField: 'userId', as: 'usage', pipeline: [
      { $group: { _id: null, sessions: { $sum: 1 }, activeMs: { $sum: '$activeMs' }, events: { $sum: '$totalEvents' },
        onlineSessions: { $sum: { $cond: [onlineExpr(now), 1, 0] } }, lastSeenAt: { $max: '$lastSeenAt' } } }
    ] } }
  ]);
  const players = rows.map(({ _id, username, createdAt, progress, usage }) => ({
    userId: String(_id), username, joinedAt: createdAt, progress: progress[0] || null,
    sessions: usage[0]?.sessions || 0, onlineSessions: usage[0]?.onlineSessions || 0,
    activeMs: usage[0]?.activeMs || 0, events: usage[0]?.events || 0, lastSeenAt: usage[0]?.lastSeenAt || null
  }));
  page(res, players, limit, last => encode(['players',last.userId]));
});

admin.get('/sessions', async (req, res) => {
  const q = parameters(req, ['limit','cursor','from','until','userId','sessionId','kind','level','state','online']);
  const limit = pageSize(q.limit), cursor = decode(q.cursor,'sessions'), now = new Date();
  const filter = { ...identityFilter(q), ...dateRange(q,'joinedAt') };
  if (q.sessionId) {
    if (!uuid.test(q.sessionId)) throw invalid('sessionId');
    filter._id = q.sessionId.toLowerCase();
  }
  if (q.level) filter['snapshot.level'] = levelNumber(q.level);
  if (q.state) {
    if (!sessionStates.includes(q.state)) throw invalid('state');
    filter.state = q.state;
  }
  const constraints = [];
  if (cursor) constraints.push({ $or: [{ joinedAt: { $lt: cursor[0] } }, { joinedAt: cursor[0], _id: { $lt: cursor[1] } }] });
  if (q.online !== undefined) {
    if (!['true','false'].includes(q.online)) throw invalid('online');
    constraints.push(q.online === 'true' ? onlineMatch(now) : { $nor: [onlineMatch(now)] });
  }
  if (constraints.length) filter.$and = constraints;
  const rows = await ActivitySession.find(filter).select(
    '_id userId username joinedAt lastSeenAt endedAt state totalEvents activeMs ' +
    'snapshot.level snapshot.step snapshot.brother snapshot.light snapshot.sailing snapshot.completedLevels snapshot.treasures ' +
    'snapshot.achievements snapshot.free snapshot.openingSeen snapshot.language snapshot.quality snapshot.renderer snapshot.room ' +
    'network.ip network.country network.region network.city network.timezone network.source')
    .sort({ joinedAt: -1, _id: -1 }).limit(limit + 1).lean();
  const sessions = rows.map(({ _id, userId, username, joinedAt, lastSeenAt, endedAt, state, totalEvents, activeMs, snapshot, network }) => ({
    sessionId: _id, userId, username, joinedAt, lastSeenAt, endedAt, state, online: foreground.includes(state) && lastSeenAt >= onlineSince(now),
    events: totalEvents, activeMs, snapshot, network
  }));
  page(res, sessions, limit, last => encode(['sessions',last.joinedAt.toISOString(),last.sessionId]));
});

admin.get('/events', async (req, res) => {
  const q = parameters(req, ['limit','cursor','from','until','userId','kind','sessionId','level','type']);
  const limit = pageSize(q.limit), cursor = decode(q.cursor,'events');
  const filter = { ...identityFilter(q), ...dateRange(q,'receivedAt') };
  if (q.sessionId) {
    if (!uuid.test(q.sessionId)) throw invalid('sessionId');
    filter.sessionId = q.sessionId.toLowerCase();
  }
  if (q.type && !eventTypes.includes(q.type)) throw invalid('type');
  const level = q.level && levelNumber(q.level);
  filter.events = { $elemMatch: { ...(q.type ? { type: q.type } : { type: { $exists: true } }), ...(level && { level }) } };
  // Keep the cursor batch in the scan. A page can end halfway through it.
  if (cursor) filter.$or = [
    { receivedAt: { $lt: cursor[0] } },
    { receivedAt: cursor[0], sessionId: { $lt: cursor[1] } },
    { receivedAt: cursor[0], sessionId: cursor[1], sequence: { $lte: cursor[2] } }
  ];
  const batches = ActivityBatch.find(filter).select('_id sessionId userId username receivedAt sequence events')
    .sort({ receivedAt: -1, sessionId: -1, sequence: -1 }).lean().cursor({ batchSize: Math.min(32, limit + 1) });
  const rows = [];
  let nextCursor = null;
  try {
    for await (const batch of batches) {
      const sameBatch = cursor && batch.sessionId === cursor[1] && batch.sequence === cursor[2];
      const end = sameBatch ? Math.min(batch.events.length, cursor[3]) : batch.events.length;
      for (let i = end-1; i >= 0; i--) {
        const { type, at, level: eventLevel, step, value } = batch.events[i];
        if ((q.type && type !== q.type) || (level && eventLevel !== level)) continue;
        if (rows.length === limit) return res.json({ items: rows, nextCursor });
        rows.push({ sessionId: batch.sessionId, userId: batch.userId, username: batch.username, sequence: batch.sequence,
          index: i, receivedAt: batch.receivedAt, type, at, level: eventLevel, step, ...(value !== undefined && { value }) });
        nextCursor = encode(['events',batch.receivedAt.toISOString(),batch.sessionId,batch.sequence,i]);
      }
    }
    res.json({ items: rows, nextCursor: null });
  } finally { await batches.close(); }
});

admin.use((_req, res) => res.status(404).json({ error: 'Unknown admin report.' }));
