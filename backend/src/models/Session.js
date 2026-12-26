const mongoose = require('mongoose');
const { forgetOnWrite } = require('../utils/authCache');

// One device that is signed in. Gone from here means signed out, on the very
// next request. How the tokens work is in utils/sessions.js.
const sessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  // What the long token begins with. Random, and never shown to anybody: the
  // _id is on the list of devices and can be guessed from another one.
  family: { type: String, required: true, unique: true },
  refreshHash: { type: String, required: true },
  previousHash: { type: String, default: null },
  // Counts the renewals. `confirmed` once a token from the latest one has been
  // used, which is how the server knows that its answer arrived.
  generation: { type: Number, default: 0 },
  confirmed: { type: Boolean, default: false },
  rotatedAt: { type: Date, default: Date.now },
  // The account's token version. Behind it, the password has changed since.
  tv: { type: Number, default: 0 },
  // The token of before that this was exchanged for, hashed.
  exchanged: { type: String, default: null },
  device: { type: String, default: null },
  expoPushToken: { type: String, default: null, index: true },
  createdAt: { type: Date, default: Date.now },
  lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
forgetOnWrite(sessionSchema);

module.exports = mongoose.model('Session', sessionSchema);
