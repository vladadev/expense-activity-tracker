const mongoose = require('mongoose');
const authCache = require('./authCache');
const Household = require('../models/Household');
const Category = require('../models/Category');
const Membership = require('../models/Membership');
const User = require('../models/User');
const { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_EVENT_CATEGORIES } = require('../config/categories');

// Six is a household, not a company. The number exists so an invite code
// cannot quietly become a public door.
const MAX_MEMBERS = 6;

// Every new account gets its own household immediately, so the app is fully
// usable alone — inviting a partner is an optional step afterwards, not a
// prerequisite for doing anything.
async function createHouseholdFor(user, name) {
  const household = await Household.create({
    name: name || `${user.name}'s household`,
    createdBy: user._id,
    owner: user._id,
  });

  const defaults = [
    ...DEFAULT_EXPENSE_CATEGORIES.map((n) => ({ name: n, scope: 'expense' })),
    ...DEFAULT_EVENT_CATEGORIES.map((n) => ({ name: n, scope: 'event' })),
  ];
  await Category.insertMany(
    defaults.map(({ name: categoryName, scope }, index) => ({
      household: household._id,
      name: categoryName,
      scope,
      order: index,
      createdBy: user._id,
    }))
  );

  await Membership.create({ user: user._id, household: household._id });

  // The legacy field records a person's FIRST household and is not maintained
  // after that. It survives only so a request from an app version that does
  // not send the household header still has somewhere to land; membership is
  // the real answer.
  if (!user.household) {
    user.household = household._id;
    await user.save();
  }
  return household;
}

// Live members of a household, oldest first. The order is not decoration: a
// member's colour comes from their position in this list.
async function membersOf(householdId) {
  const memberships = await Membership.find({ household: householdId, status: 'active' })
    .sort({ joinedAt: 1 })
    .select('user joinedAt');

  const users = await User.find({ _id: { $in: memberships.map((m) => m.user) } }).select('name email');
  const byId = new Map(users.map((u) => [String(u._id), u]));

  return memberships
    .map((m) => {
      const user = byId.get(String(m.user));
      if (!user) return null;
      return { _id: user._id, name: user.name, email: user.email, joinedAt: m.joinedAt };
    })
    .filter(Boolean);
}

// The people in it now, the longest-standing first.
const activeMembers = (householdId, session = null) =>
  Membership.find({ household: householdId, status: 'active' }).sort({ joinedAt: 1, _id: 1 }).session(session);

// Who owns it: whoever is written down, for as long as they are in it, and
// otherwise the longest-standing member. `members` as activeMembers gives them.
function ownerOf(household, members) {
  const written = household.owner && members.find((m) => String(m.user) === String(household.owner));
  const owner = written || members[0];
  return owner ? owner.user : null;
}

// Thrown out of changeMembers to undo everything and answer with this.
class Refused extends Error {
  constructor(status, body) {
    super(body.error);
    this.status = status;
    this.body = body;
  }
}

// Every change to who is in a household goes through here, one at a time.
//
// Counting the members and then adding one let everybody who arrived together
// count the same number, and a household of six ended up with nine; two people
// leaving together each saw the other still there. Writing to the household
// first makes the second change wait for the first and then start over, seeing
// what the first one did.
async function changeMembers(householdId, work) {
  let result;
  try {
    await mongoose.connection.transaction(async (session) => {
      const household = await Household.findOneAndUpdate({ _id: householdId }, { $inc: { membersVersion: 1 } }, { new: true, session });
      if (!household) throw new Refused(404, { error: 'Household not found' });
      result = await work({ household, session, members: await activeMembers(householdId, session) });
    });
  } finally {
    // The models empty this as they write, which here is before the change can
    // be seen: a request in between would remember the old answer.
    authCache.forgetAll();
  }
  return result;
}

// For an account from before memberships existed: it has no membership of any
// kind, only the old field. One that has left somewhere does have a record,
// marked left, and for it the old field would be a way back in.
async function legacyHousehold(user) {
  if (!user.household || (await Membership.exists({ user: user._id }))) return null;
  return user.household;
}

// The household a sign-in is written down in: the longest-standing one the
// person is STILL in. Not `user.household`, which keeps naming the first one
// after they have left it, and would show those who stayed when they sign in.
async function signInHousehold(user) {
  const oldest = await Membership.findOne({ user: user._id, status: 'active' })
    .sort({ joinedAt: 1 })
    .select('household')
    .lean();
  return oldest ? oldest.household : legacyHousehold(user);
}

// Whether an id sent by the app names somebody who is in this household now.
async function isMember(userId, householdId) {
  if (typeof userId !== 'string' || !mongoose.isValidObjectId(userId)) return false;
  return Boolean(await Membership.exists({ user: userId, household: householdId, status: 'active' }));
}

module.exports = {
  createHouseholdFor,
  membersOf,
  activeMembers,
  ownerOf,
  changeMembers,
  Refused,
  isMember,
  legacyHousehold,
  signInHousehold,
  MAX_MEMBERS,
};
