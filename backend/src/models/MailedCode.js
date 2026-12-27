const mongoose = require('mongoose');

// A six-digit code that was mailed to an address, and how often it was asked
// for and guessed at. The address itself is not here, nor whether it has an
// account. See utils/mailedCodes.js.
const mailedCodeSchema = new mongoose.Schema({
  // What it is for and whose, the latter unreadable: 'reset:…', 'signup:…'.
  _id: String,
  codeHash: { type: String },
  expiresAt: { type: Date },
  sentAt: { type: Date },
  // Guesses at this code.
  tries: { type: Number },
  // Codes and wrong guesses since the day of counting began. A new code does
  // not clear these.
  windowStartedAt: { type: Date },
  codes: { type: Number },
  wrong: { type: Number },
  forgetAt: { type: Date, required: true },
});

mailedCodeSchema.index({ forgetAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('MailedCode', mailedCodeSchema);
