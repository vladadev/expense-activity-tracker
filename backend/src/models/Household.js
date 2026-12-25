const mongoose = require('mongoose');

// A household is the tenancy boundary of the whole app: every expense, event,
// category, list and audit entry belongs to exactly one, and users only ever
// see data from their own. Before this existed, every account saw every
// record — fine for one couple, impossible once strangers share the server.
const householdSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // The code a partner types to ask to be let in, only as a hash. One at a
    // time, for a day, for one person. See utils/invite.js.
    inviteCodeHash: { type: String, default: null },
    inviteCodeExpiresAt: { type: Date, default: null },
    // The six-character code of 1.3.0 as first installed, which reads it back
    // and so needs it readable. Goes away with that version.
    inviteCode: { type: String, default: null, uppercase: true, trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Who may remove a member. Empty on households from before there was one,
    // and then it is the longest-standing member; see ownerOf.
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Raised by every change to who is in it, which makes two such changes
    // wait for each other; see changeMembers.
    membersVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Partial, NOT sparse. Sparse only skips documents where the field is absent,
// but `default: null` means the field is present-and-null on every household
// without a live code — which made the second such household collide. A
// partial index filters on the value, so only real string codes are indexed.
householdSchema.index(
  { inviteCode: 1 },
  { unique: true, partialFilterExpression: { inviteCode: { $type: 'string' } } }
);

householdSchema.index(
  { inviteCodeHash: 1 },
  { unique: true, partialFilterExpression: { inviteCodeHash: { $type: 'string' } } }
);

module.exports = mongoose.model('Household', householdSchema);
