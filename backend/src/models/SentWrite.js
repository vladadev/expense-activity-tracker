const mongoose = require('mongoose');

// A write the phone has numbered, and what it was answered.
//
// A phone that loses its connection cannot tell a request that never arrived
// from one whose answer was lost on the way back, so it sends it again. The
// number is how the second one is recognised: it gets the first one's answer
// instead of making a second record. See middleware/once.js.
const KEEP_DAYS = 8; // the phone gives up after seven

const sentWriteSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
  key: { type: String, required: true },
  // What was asked for, hashed: the same number on another request is a fault.
  fingerprint: { type: String, required: true },
  startedAt: { type: Date, required: true },
  // Both empty while the first request is still being worked on.
  status: { type: Number, default: null },
  body: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

sentWriteSchema.index({ user: 1, key: 1 }, { unique: true });
sentWriteSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });

module.exports = mongoose.model('SentWrite', sentWriteSchema);
