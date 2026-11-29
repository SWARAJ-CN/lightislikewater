import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, PlayerProgress, GameSettings } from '../models/player.js';
import { activityRouter } from './activity.js';
import { cleanSave, cleanSettings, fresh } from '../../shared/game-data/progress.js';
export const api = express.Router();
const err = (status, message) => Object.assign(new Error(message), {
  status
});
const secret = () => process.env.JWT_SECRET;
const identity = user => ({
  id: String(user._id),
  username: user.username,
  token: jwt.sign({}, secret(), {
    subject: String(user._id),
    expiresIn: '7d',
    issuer: 'lumen',
    audience: 'lumen-player',
    algorithm: 'HS256'
  })
});
export function credentials(payload, register = false) {
  const {
    email,
    password,
    username
  } = payload || {};
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 72) throw err(400, 'Enter a valid email and password.');
  if (register && (password.length < 10 || typeof username !== 'string' || !/^[\p{L}\p{N} _.-]{2,32}$/u.test(username.trim()))) throw err(400, 'Use a 2–32 character username and a password of at least 10 characters.');
  return {
    email: email.toLowerCase().trim(),
    password,
    username: register ? username.trim() : undefined
  };
}
export function authorize(req, res, next) {
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    const p = jwt.verify(token || '', secret(), {
      issuer: 'lumen',
      audience: 'lumen-player',
      algorithms: ['HS256']
    });
    if (!mongoose.isObjectIdOrHexString(p.sub)) throw Error();
    req.owner = p.sub;
    next();
  } catch {
    res.status(401).json({
      error: 'Sign in again to use your cloud save.'
    });
  }
}
api.get('/health', (req, res) => res.json({
  status: 'ok',
  cloud: mongoose.connection.readyState === 1 && !!secret() && secret().length >= 32
}));
api.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1 || !secret() || secret().length < 32) return res.status(503).json({
    error: 'Cloud saves are offline. Your adventure is saved on this device.'
  });
  next();
});
api.use('/activity', activityRouter(authorize));
const attempts = new Map();
const timer = setInterval(() => {
  for (const [key, v] of attempts) if (Date.now() > v.until) attempts.delete(key);
}, 60000);
timer.unref();
api.use('/auth', (req, res, next) => {
  const key = req.ip || 'local',
    now = Date.now();
  let val = attempts.get(key);
  if (!val || now > val.until) {
    val = {
      count: 0,
      until: now + 600000
    };
    attempts.set(key, val);
  }
  if (++val.count > 35) return res.status(429).json({
    error: 'Too many attempts. Try again in ten minutes.'
  });
  next();
});
api.post('/auth/register', async (req, res) => {
  const v = credentials(req.body, true),
    passwordHash = await bcrypt.hash(v.password, 12);
  try {
    const user = await User.create({
      username: v.username,
      email: v.email,
      passwordHash
    });
    res.status(201).json(identity(user));
  } catch (e) {
    if (e.code === 11000) throw err(409, 'An account already uses this email.');
    throw e;
  }
});
api.post('/auth/login', async (req, res) => {
  const v = credentials(req.body),
    user = await User.findOne({
      email: v.email
    }).select('+passwordHash');
  const ok = await bcrypt.compare(v.password, user?.passwordHash || '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW');
  if (!user || !ok) throw err(401, 'Email or password is incorrect.');
  res.json(identity(user));
});
api.use('/player', authorize);
api.get('/player', async (req, res) => {
  const [p, s] = await Promise.all([PlayerProgress.findOne({
    userId: req.owner
  }).lean(), GameSettings.findOne({
    userId: req.owner
  }).lean()]);
  res.json({
    progress: cleanSave(p?.checkpoint || fresh()),
    settings: s ? cleanSettings({
      ...s.audioSettings,
      ...s.graphicsSettings,
      ...s.controlSettings,
      language: s.language
    }) : null
  });
});
async function newer(Model, id, revision, fields) {
  // Guard each document independently. Retrying a partial save safely fills the missing half.
  try {
    await Model.updateOne({
      userId: id,
      $or: [{
        revision: {
          $lte: revision
        }
      }, {
        revision: {
          $exists: false
        }
      }]
    }, {
      $set: {
        ...fields,
        revision
      }
    }, {
      upsert: true
    });
  } catch (e) {
    if (e.code !== 11000) throw e;
    await Model.updateOne({
      userId: id,
      revision: {
        $lte: revision
      }
    }, {
      $set: {
        ...fields,
        revision
      }
    });
  }
}
api.put('/player', async (req, res) => {
  const raw = req.body;
  if (!raw || !raw.progress || typeof raw.progress !== 'object' || Array.isArray(raw.progress) || !raw.settings || typeof raw.settings !== 'object' || Array.isArray(raw.settings)) throw err(400, 'A progress checkpoint and settings object are required.');
  const p = cleanSave(raw.progress),
    s = cleanSettings(raw.settings),
    revision = p.updated || Date.now();
  await Promise.all([newer(PlayerProgress, req.owner, revision, {
    unlockedLevels: Array.from({
      length: Math.min(8, p.completed.length + 1)
    }, (_, i) => i + 1),
    completedLevels: p.completed.map(n => n + 1),
    collectibles: p.treasures,
    achievements: p.achievements,
    currentLevel: p.level + 1,
    checkpoint: p,
    lastPlayedAt: new Date()
  }), newer(GameSettings, req.owner, revision, {
    audioSettings: {
      volume: s.volume,
      muted: s.muted,
      voiceLanguage: s.voiceLanguage
    },
    graphicsSettings: {
      quality: s.quality,
      fps: s.fps,
      scale: s.scale
    },
    controlSettings: {
      keys: s.keys,
      sensitivity: s.sensitivity,
      hud: s.hud
    },
    language: s.language
  })]);
  res.json({
    saved: true
  });
});
