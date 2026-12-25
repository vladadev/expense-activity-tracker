const mongoose = require('mongoose');

// Somebody who had a good invite code and is waiting to be let in.
//
// A collection of its own rather than a third status on a membership: every
// check of who may see what reads memberships, and one that forgot to ask
// about the status would let them in. Nothing that guards data looks here.
const KEEP_DAYS = 7;

const joinRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
    // An approved one is deleted; a declined one stays so that whoever asked
    // can be told.
    status: { type: String, enum: ['waiting', 'declined'], default: 'waiting' },
    expiresAt: { type: Date, default: () => new Date(Date.now() + KEEP_DAYS * 24 * 60 * 60 * 1000) },
  },
  { timestamps: true }
);

joinRequestSchema.index({ user: 1, household: 1 }, { unique: true, partialFilterExpression: { status: 'waiting' } });
joinRequestSchema.index({ household: 1, status: 1 });
joinRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('JoinRequest', joinRequestSchema);
