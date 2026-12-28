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
    // When this user last opened the notification bell — used to compute
    // their unread count. Null means "never opened it" (everything unread).
    notificationsSeenAt: { type: Date, default: null },
    // When a code mailed to the address came back. Null for the accounts from
    // before that was asked.
    emailConfirmedAt: { type: Date, default: null },
    // The language chosen in the app, for the mails. Null until it says.
    lang: { type: String, enum: ['sr', 'en', null], default: null },
    // Raised by every new password; tokens carrying an older one are refused.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// The signed-in user's name and legacy household are remembered between
// requests; a rename or a deleted account must not outlive the write.
forgetOnWrite(userSchema);

module.exports = mongoose.model('User', userSchema);
