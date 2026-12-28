const mongoose = require('mongoose');

// Wrong tries at something that can be guessed: a password, an invite code.
// Kept in the database rather than in memory, because memory is emptied by
// every restart, and every deploy is a restart. See utils/slowDown.js.
const attemptSchema = new mongoose.Schema({
  _id: String,
  // The part of the id before the colon: 'login', 'password', 'second', 'join'.
  about: { type: String, required: true },
  wrong: { type: Number, default: 0 },
  // No tries before this.
  until: { type: Date, default: null },
  forgetAt: { type: Date, required: true },
});

attemptSchema.index({ forgetAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Attempt', attemptSchema);
