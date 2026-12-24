const mongoose = require('mongoose');
const { forgetOnWrite } = require('../utils/authCache');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Which household's data this account sees. Every signup creates one, so
    // in practice this is never null after registration.
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', default: null, index: true },
    expoPushToken: { type: String, default: null },
    // When this user last opened the notification bell — used to compute
    // their unread count. Null means "never opened it" (everything unread).
    notificationsSeenAt: { type: Date, default: null },
    // A forgotten password: a six-digit code mailed to the account, stored
    // only as a hash, good for 15 minutes and five tries.
    resetCodeHash: { type: String, default: null },
    resetCodeExpiresAt: { type: Date, default: null },
    resetCodeSentAt: { type: Date, default: null },
    resetAttempts: { type: Number, default: 0 },
    // How many codes were mailed and how many guesses were wrong since the day
    // of counting began. A new code does not clear these.
    resetWindowStartedAt: { type: Date, default: null },
    resetCodesInWindow: { type: Number, default: 0 },
    resetWrongInWindow: { type: Number, default: 0 },
    // Raised by every new password; tokens carrying an older one are refused.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// The signed-in user's name and legacy household are remembered between
// requests; a rename or a deleted account must not outlive the write.
forgetOnWrite(userSchema);

module.exports = mongoose.model('User', userSchema);
