import mongoose from 'mongoose';
const {
  Schema,
  model
} = mongoose;
const owner = {
  type: Schema.Types.ObjectId,
  ref: 'User',
  required: true,
  unique: true
};
export const User = model('User', new Schema({
  username: {
    type: String,
    required: true,
    maxlength: 32
  },
  email: {
    type: String,
    required: true,
    unique: true,
    maxlength: 254
  },
  passwordHash: {
    type: String,
    required: true,
    select: false
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  versionKey: false
}));
export const PlayerProgress = model('PlayerProgress', new Schema({
  userId: owner,
  unlockedLevels: [Number],
  completedLevels: [Number],
  collectibles: [String],
  achievements: [String],
  currentLevel: Number,
  checkpoint: Schema.Types.Mixed,
  lastPlayedAt: Date,
  revision: Number
}, {
  versionKey: false
}));
export const GameSettings = model('GameSettings', new Schema({
  userId: owner,
  audioSettings: Schema.Types.Mixed,
  graphicsSettings: Schema.Types.Mixed,
  controlSettings: Schema.Types.Mixed,
  language: String,
  revision: Number
}, {
  versionKey: false
}));
