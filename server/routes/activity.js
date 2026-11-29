import express from 'express';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import { ActivitySession, ActivityBatch } from '../models/activity.js';
import { User } from '../models/player.js';
import { networkDetails } from '../services/network.js';
import { chapters, landmarks } from '../../shared/game-data/chapters.js';
import { defaults } from '../../shared/game-data/progress.js';
import {languages} from '../../shared/game-data/languages.js';
import { eventTypes, sessionStates } from '../../shared/game-data/activity.js';
import { furnishingIds, householdActivityIds, consumedFoodIds } from '../../shared/game-data/furnishings.js';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const characters = ['Toto', 'Joel'];
const rooms = ['Bedroom', 'Living room', 'Kitchen'];
const treasures = chapters.map(c => c.treasure);
const achievements = ['Light keeper', 'First mate', 'Keeper of memories'];
const targets = Object.keys(landmarks);
const interactions = [...targets, ...furnishingIds, ...householdActivityIds, ...consumedFoodIds, 'door_open', 'door_close', 'sit', 'stand', 'sleep', 'wake', 'talk:Mother', 'talk:Father',
  ...['sketchbook', 'ceramic vase', 'copper kettle'].flatMap(prop => ['pickup:' + prop, 'release:' + prop])];
const clientEvents = eventTypes.filter(type => type !== 'joined' && type !== 'session_ended');
const acceptedValues = {
  objective_completed: targets, treasure_collected: treasures, achievement_unlocked: achievements,
  brother_changed: characters, light_changed: [0, 1, 2, 3, 4], boat_changed: [false, true],
  room_changed: rooms, interaction: interactions, settings_changed: Object.keys(defaults)
};
function error(status, message) { return Object.assign(new Error(message), { status }); }
function requireValid(condition) {
  if (!condition) throw error(400, 'Invalid activity payload.');
}
function record(value, fields) {
  requireValid(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => fields.includes(key)));
}
function integer(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
function list(value, allowed) {
  return Array.isArray(value) && value.length <= allowed.length && value.every(v => allowed.includes(v)) &&
    new Set(value).size === value.length;
}
function chapterStep(level, step) {
  return integer(level, 1, chapters.length) && integer(step, 1, chapters[level - 1].tasks.length);
}
function snapshot(value) {
  record(value, ['level', 'step', 'brother', 'light', 'sailing', 'completedLevels', 'treasures', 'achievements',
    'free', 'openingSeen', 'language', 'quality', 'room', 'renderer']);
  requireValid(chapterStep(value.level, value.step) && characters.includes(value.brother) &&
    integer(value.light, 0, 4) && ['sailing', 'free', 'openingSeen'].every(k => typeof value[k] === 'boolean') &&
    list(value.completedLevels, [1,2,3,4,5,6,7,8]) && list(value.treasures, treasures) && list(value.achievements, achievements) &&
    typeof value.language==='string' && Object.hasOwn(languages,value.language) && ['Low', 'Auto', 'High'].includes(value.quality) &&
    (value.room == null || rooms.includes(value.room)) && (value.renderer == null || ['WebGPU', 'WebGL 2'].includes(value.renderer)));
  return { ...value, room: value.room ?? null, renderer: value.renderer ?? null };
}
function events(value, now) {
  requireValid(Array.isArray(value) && value.length <= 32);
  return value.map(e => {
    record(e, ['type', 'level', 'step', 'at', 'value']);
    requireValid(clientEvents.includes(e.type) && chapterStep(e.level, e.step) && integer(e.at, 1, 8.64e15));
    const choices = acceptedValues[e.type];
    requireValid(choices ? choices.includes(e.value) : !Object.hasOwn(e, 'value'));
    return { ...e, at: new Date(Math.min(e.at, now.getTime())) };
  });
}
function identityFilter(req) {
  const { sessionId, guestKey } = req.body;
  requireValid(typeof sessionId === 'string' && uuid.test(sessionId));
  if (req.owner) {
    requireValid(guestKey === undefined);
    return { _id: sessionId.toLowerCase(), userId: req.owner };
  }
  requireValid(typeof guestKey === 'string' && uuid.test(guestKey));
  return { _id: sessionId.toLowerCase(), userId: null,
    guestKeyHash: createHash('sha256').update(guestKey.toLowerCase()).digest('hex') };
}
const ack = row => ({ sessionId: row._id, sequence: row.sequence, state: row.state });
const load = filter => ActivitySession.findOne(filter).select('+pending').lean();
async function flushHistory(row) {
  if (!row.pending) return;
  const { _id: sessionId, userId, username, sequence, lastSeenAt: receivedAt, state, snapshot } = row;
  const id = sessionId + ':' + sequence;
  try {
    await ActivityBatch.updateOne({ _id: id }, {
      $setOnInsert: { sessionId, userId, username, sequence, receivedAt, state, snapshot,
        events: row.pending.events, activeMs: row.pending.activeMs }
    }, { upsert: true });
  } catch (e) {
    if (e.code !== 11000) throw e; // Concurrent projection of the same immutable batch.
  }
  await ActivitySession.updateOne({ _id: sessionId, sequence }, { $unset: { pending: 1 } });
}

export async function repairActivityHistory() {
  const rows = await ActivitySession.find({ pending: { $exists: true } }).sort({ lastSeenAt: 1, _id: 1 })
    .limit(100).select('+pending').lean();
  for (const row of rows) await flushHistory(row);
}
// Ingress also drains its pending row before accepting the next sequence. The
// timer handles the case where a crash interrupted the last update of a visit.
let repairing = false;
const repairTimer = setInterval(async () => {
  if (repairing || mongoose.connection.readyState !== 1) return;
  repairing = true;
  try { await repairActivityHistory(); }
  catch { console.warn('Activity history retry deferred.'); }
  finally { repairing = false; }
}, 30_000);
repairTimer.unref();

function rateLimit(limit) {
  const counts = new Map();
  let reset = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= reset) { counts.clear(); reset = now + 60_000; }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const count = counts.get(ip) || 0;
    if (count >= limit || (!count && counts.size >= 20_000)) {
      return res.set('Retry-After', String(Math.ceil((reset-now)/1000))).status(429).json({ error: 'Activity rate limit reached.' });
    }
    counts.set(ip, count + 1);
    next();
  };
}

export function activityRouter(authorize) {
  const router = express.Router();
  router.use((req, res, next) => req.headers.authorization === undefined ? next() : authorize(req, res, next));
  router.post('/session', rateLimit(90), async (req, res) => {
    record(req.body, ['sessionId', 'guestKey', 'state', 'snapshot']);
    const filter = identityFilter(req), state = req.body.state ?? 'menu', progress = snapshot(req.body.snapshot);
    requireValid(sessionStates.includes(state) && state !== 'ended');
    let row = await load(filter);
    if (!row) {
      const user = req.owner ? await User.findById(req.owner).select('username').lean() : null;
      if (req.owner && !user) throw error(401, 'Sign in again to record this visit.');
      const network = await networkDetails(req);
      const now = new Date();
      const joined = { type: 'joined', at: now, level: progress.level, step: progress.step };
      try {
        const created = await ActivitySession.create({ ...filter, username: user?.username ?? 'Guest', network,
          joinedAt: now, lastSeenAt: now, endedAt: null, activeMs: 0, totalEvents: 1, sequence: 0, state,
          snapshot: progress, pending: { events: [joined], activeMs: 0 } });
        row = created.toObject();
      } catch (e) {
        if (e.code !== 11000) throw e;
        row = await load(filter);
        if (!row) throw error(409, 'Session identity conflict.');
      }
    }
    await flushHistory(row);
    res.json(ack(row));
  });
  router.post('/batch', rateLimit(900), async (req, res) => {
    record(req.body, ['sessionId', 'guestKey', 'sequence', 'events', 'snapshot', 'activeMs', 'state']);
    const filter = identityFilter(req), { sequence, state, activeMs } = req.body;
    requireValid(integer(sequence, 1, Number.MAX_SAFE_INTEGER) && integer(activeMs, 0, 60_000) && sessionStates.includes(state));
    const progress = snapshot(req.body.snapshot), items = events(req.body.events, new Date());
    let row = await load(filter);
    if (!row) throw error(404, 'Activity session unavailable.');
    await flushHistory(row);
    if (sequence <= row.sequence) return res.json(ack(row));
    if (row.endedAt) throw error(409, 'Activity session has ended.');
    if (sequence !== row.sequence + 1) return res.status(409).json({ error: 'Missing prior batch.', expectedSequence: row.sequence + 1 });
    const now = new Date(Math.max(Date.now(), row.lastSeenAt.getTime()));
    if (state === 'ended') items.push({ type: 'session_ended', at: now, level: progress.level, step: progress.step });
    const credit = Math.min(activeMs, now-row.lastSeenAt);
    const changed = state !== row.state || !isDeepStrictEqual(progress, row.snapshot);
    const update = { sequence, state, snapshot: progress, lastSeenAt: now, endedAt: state === 'ended' ? now : null };
    if (items.length || changed) update.pending = { events: items, activeMs: credit };
    row = await ActivitySession.findOneAndUpdate({ ...filter, sequence: sequence-1, endedAt: null, pending: { $exists: false } }, {
      $set: update,
      $inc: { activeMs: credit, totalEvents: items.length }
    }, { returnDocument: 'after' }).select('+pending').lean();
    if (!row) {
      // Another request advanced this same visit before our conditional write.
      row = await load(filter);
      if (!row || row.sequence < sequence) throw error(409, 'Retry activity batch.');
    }
    await flushHistory(row);
    res.json(ack(row));
  });
  return router;
}
