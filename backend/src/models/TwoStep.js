const mongoose = require('mongoose');

// The second step of one account. No row, no second step. How it works is in
// utils/twoStep.js.
const twoStepSchema = new mongoose.Schema({
  // The account.
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Shared with the app for codes, sealed: see utils/secretBox.js.
  secret: { type: String, required: true },
  // Null until the first code has shown that the app for codes has the secret.
  confirmedAt: { type: Date, default: null },
  // The half-minute of the last code used. Only a later one is good.
  lastStep: { type: Number, default: 0 },
  // The codes to keep, as marks. A used one is taken out.
  codes: { type: [String], default: [] },
  // Asked to be turned off by somebody with neither phone nor codes.
  offAt: { type: Date, default: null },
  // Started and never confirmed: forgotten then. Gone once it is confirmed.
  startedUntil: { type: Date },
});

twoStepSchema.index({ startedUntil: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('TwoStep', twoStepSchema);
