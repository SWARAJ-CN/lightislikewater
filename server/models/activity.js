import mongoose from 'mongoose';
import { eventTypes, sessionStates } from '../../shared/game-data/activity.js';

const { Schema, model } = mongoose;
const part = fields => new Schema(fields, { _id: false });
const snapshot = part({
  level: Number, step: Number, brother: String, light: Number, sailing: Boolean,
  completedLevels: [Number], treasures: [String], achievements: [String], free: Boolean,
  openingSeen: Boolean, language: String, quality: String, renderer: String, room: String
});
const network = part({
  ip: String, country: String, region: String, city: String, timezone: String, source: String
});
const event = part({
  type: { type: String, enum: eventTypes }, at: Date, level: Number, step: Number,
  // The ingestion allowlist limits each event's value to one primitive type.
  value: Schema.Types.Mixed
});
const fields = {
  userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  username: { type: String, required: true },
  sequence: { type: Number, required: true },
  snapshot: { type: snapshot, required: true },
  state: { type: String, enum: sessionStates, required: true },
  activeMs: { type: Number, required: true }
};
const session = new Schema({
  _id: String,
  ...fields,
  joinedAt: Date, lastSeenAt: Date, endedAt: { type: Date, default: null },
  network, totalEvents: Number, guestKeyHash: { type: String, select: false },
  // Written atomically with the counters and snapshot. This single-slot outbox
  // can be replayed after a process crash, even on a standalone Mongo server.
  pending: { type: part({ events: [event], activeMs: Number }), select: false }
}, { versionKey: false });
session.index({ lastSeenAt: -1 });
session.index({ userId: 1, lastSeenAt: -1 });
session.index({ joinedAt: -1, _id: -1 });
session.index({ lastSeenAt: 1, _id: 1 }, { partialFilterExpression: { pending: { $exists: true } } });
const batch = new Schema({
  _id: String, sessionId: { type: String, required: true }, ...fields,
  receivedAt: { type: Date, required: true }, events: [event]
}, { versionKey: false });
batch.index({ sessionId: 1, sequence: 1 });
batch.index({ sessionId: 1, receivedAt: -1, sequence: -1 });
batch.index({ userId: 1, receivedAt: -1 });
batch.index({ receivedAt: -1, sessionId: -1, sequence: -1 });

export const ActivitySession = model('ActivitySession', session);
export const ActivityBatch = model('ActivityBatch', batch);
