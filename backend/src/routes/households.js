const express = require('express');
const mongoose = require('mongoose');
const Household = require('../models/Household');
const JoinRequest = require('../models/JoinRequest');
const Membership = require('../models/Membership');
const User = require('../models/User');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const {
  createHouseholdFor,
  membersOf,
  activeMembers,
  ownerOf,
  changeMembers,
  Refused,
  MAX_MEMBERS,
} = require('../utils/household');
const invite = require('../utils/invite');
const news = require('../utils/memberNews');
const { keyFor, take, giveBack, tooSoon } = require('../utils/slowDown');
const { cleanName, MAX_NAME } = require('../utils/names');

const router = express.Router();
router.use(requireAuth);

// An app that knows the ten-character code, and that joining has to be
// approved, says so with this. 1.3.0 as first installed does not.
const knowsApproval = (req) => req.body?.format === 2;

const same = (a, b) => String(a) === String(b);
const FULL = { error: 'This household is already full', code: 'FULL' };
const waiting = () => ({ status: 'waiting', expiresAt: { $gt: new Date() } });

// Answers with a refusal thrown by changeMembers; anything else goes on.
const refusing = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    res.status(err.status).json(err.body);
  }
};

// Somebody whose only household was the one they are no longer in gets a fresh
// empty one, rather than an app with nothing in it. Null when they have
// another.
async function homeIfNone(userId) {
  if (await Membership.exists({ user: userId, status: 'active' })) return null;
  return createHouseholdFor(await User.findById(userId));
}

// GET /api/households — every household the caller belongs to, oldest first.
// This is what the switcher in the app is built from, so it stays cheap: names
// and member counts, no contents.
router.get('/', async (req, res) => {
  const memberships = await Membership.find({ user: req.userId, status: 'active' }).sort({ joinedAt: 1 });
  const ids = memberships.map((m) => m.household);
  const households = await Household.find({ _id: { $in: ids } }).select('name');
  const byId = new Map(households.map((h) => [String(h._id), h]));

  const counts = await Membership.aggregate([
    { $match: { household: { $in: ids }, status: 'active' } },
    { $group: { _id: '$household', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));

  // What the caller asked to be let into. Without naming the household: until
  // they are approved it is not theirs to know anything about.
  const asked = await JoinRequest.find({ user: req.userId, expiresAt: { $gt: new Date() } }).sort({ createdAt: 1 }).lean();

  res.json({
    requests: asked.map((r) => ({ id: r._id, status: r.status, createdAt: r.createdAt })),
    households: memberships
      .map((m) => {
        const household = byId.get(String(m.household));
        if (!household) return null;
        return {
          id: household._id,
          name: household.name,
          memberCount: countById.get(String(household._id)) || 1,
          joinedAt: m.joinedAt,
        };
      })
      .filter(Boolean),
  });
});

// GET /api/households/mine — the household this request is acting in, plus its
// members.
router.get('/mine', requireHousehold, async (req, res) => {
  const household = await Household.findById(req.householdId);
  if (!household) return res.status(404).json({ error: 'Household not found' });

  const [members, active, requests] = await Promise.all([
    membersOf(household._id),
    activeMembers(household._id),
    JoinRequest.find({ household: household._id, ...waiting() }).sort({ createdAt: 1 }).populate('user', 'name email').lean(),
  ]);
  const live = household.inviteCodeExpiresAt > new Date() && (household.inviteCode || household.inviteCodeHash);

  res.json({
    household: {
      id: household._id,
      name: household.name,
      members,
      owner: ownerOf(household, active),
      requests: requests
        .filter((r) => r.user)
        .map((r) => ({ id: r._id, name: r.user.name, email: r.user.email, createdAt: r.createdAt })),
      canInvite: members.length < MAX_MEMBERS,
      // That a code is out and until when. The code itself was given to the
      // phone that made it, and is not kept in a form that can be read back.
      invite: live ? { expiresAt: household.inviteCodeExpiresAt } : null,
      // For 1.3.0 as first installed. Never echo an expired code back, it
      // would look joinable but fail.
      inviteCode: live ? household.inviteCode : null,
      inviteCodeExpiresAt: live && household.inviteCode ? household.inviteCodeExpiresAt : null,
    },
  });
});

// POST /api/households { name } — start another one. Someone can keep their
// own money separate from the one they share, which is the whole point of
// belonging to several.
router.post('/', async (req, res) => {
  const { name } = req.body;
  const householdName = name === undefined ? undefined : cleanName(name);
  if (householdName === null) {
    return res.status(400).json({ error: `Enter a household name of up to ${MAX_NAME} ordinary characters` });
  }

  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ error: 'Account no longer exists' });

  const household = await createHouseholdFor(user, householdName);
  res.status(201).json({ household: { id: household._id, name: household.name, memberCount: 1 } });
});

// POST /api/households/invite { format: 2 } — make a code, cancelling the one
// before it.
router.post('/invite', requireHousehold, async (req, res) => {
  const memberCount = await Membership.countDocuments({ household: req.householdId, status: 'active' });
  if (memberCount >= MAX_MEMBERS) {
    return res.status(409).json(FULL);
  }
  res.json(await invite.mint(req.householdId, { old: !knowsApproval(req) }));
});

// DELETE /api/households/invite — cancel the code that is out.
router.delete('/invite', requireHousehold, async (req, res) => {
  await Household.updateOne({ _id: req.householdId }, invite.NONE);
  res.json({ ok: true });
});

// POST /api/households/join { code, format: 2 } — ask to be let in.
//
// A code gets somebody as far as the door. It may have been forwarded or
// photographed, so a member looks at who it is and opens. Until then they see
// nothing, not even whose household it is.
//
// Joining ADDS a household rather than moving between them. The caller keeps
// their own, which is where their private spending lives.
router.post('/join', async (req, res) => {
  const code = invite.clean(req.body.code);
  if (!code) return res.status(400).json({ error: 'Invite code is required' });

  const key = keyFor('join', req.userId);
  const wait = await take(key);
  if (wait > 0) return tooSoon(res, wait);

  const wrong = { error: 'That invite code is invalid or has expired', code: 'WRONG_CODE' };
  const household = await invite.findByCode(code);
  if (!household) return res.status(404).json(wrong);
  await giveBack(key);

  const mine = { user: req.userId, household: household._id };
  // Refused before the code is used up, so that it still works for whoever it
  // was meant for.
  if (await Membership.exists({ ...mine, status: 'active' })) {
    return res.status(409).json({ error: 'You are already in this household', code: 'ALREADY_IN' });
  }
  const already = { error: 'You have already asked. A member of the household has to approve it.', code: 'WAITING_APPROVAL' };
  if (await JoinRequest.exists({ ...mine, ...waiting() })) return res.status(409).json(already);
  if ((await Membership.countDocuments({ household: household._id, status: 'active' })) >= MAX_MEMBERS) {
    return res.status(409).json(FULL);
  }
  if (!(await invite.useUp(household._id, code))) return res.status(404).json(wrong);

  let request;
  try {
    // Earlier ones that were declined, or that nobody answered in time.
    await JoinRequest.deleteMany({ ...mine, $or: [{ status: 'declined' }, { expiresAt: { $lte: new Date() } }] });
    request = await JoinRequest.create(mine);
  } catch (err) {
    if (err.code !== 11000) throw err;
    return res.status(409).json(already);
  }

  const person = await User.findById(req.userId).select('name email').lean();
  await news.asked({ household, person });

  if (!knowsApproval(req)) {
    // It shows the words of a refusal, and has no other way of being told.
    return res.status(409).json({
      error: 'The request was sent. You will be in as soon as a member of the household approves it.',
      code: 'WAITING_APPROVAL',
    });
  }
  res.status(202).json({ request: { id: request._id, status: request.status, createdAt: request.createdAt } });
});

// DELETE /api/households/requests/:id — take back one's own request, or put
// away the note that it was declined.
router.delete('/requests/:id', async (req, res) => {
  const gone =
    mongoose.isValidObjectId(req.params.id) && (await JoinRequest.findOneAndDelete({ _id: req.params.id, user: req.userId }));
  if (!gone) return res.status(404).json({ error: 'No such request' });
  res.json({ ok: true });
});

const NO_REQUEST = { error: 'That request is no longer waiting', code: 'NOT_WAITING' };

// POST /api/households/requests/:id/approve — let them in. Any member can.
router.post('/requests/:id/approve', requireHousehold, refusing(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new Refused(404, NO_REQUEST);

  const { household, userId } = await changeMembers(req.householdId, async ({ household, session, members }) => {
    const request = await JoinRequest.findOneAndDelete({ _id: req.params.id, household: household._id, ...waiting() }, { session });
    if (!request) throw new Refused(404, NO_REQUEST);
    if (members.some((m) => same(m.user, request.user))) return { household, userId: request.user };
    // Undoes the deletion above: they go on waiting for a place.
    if (members.length >= MAX_MEMBERS) throw new Refused(409, FULL);
    await Membership.create([{ user: request.user, household: household._id }], { session });
    return { household, userId: request.user };
  });

  const person = await User.findById(userId).select('name').lean();
  if (person) await news.joined({ household, actor: { _id: req.userId, name: req.userName }, person });
  res.json({ household: { id: household._id, name: household.name, members: await membersOf(household._id) } });
}));

// POST /api/households/requests/:id/decline — they stay out, and are told.
router.post('/requests/:id/decline', requireHousehold, async (req, res) => {
  const request =
    mongoose.isValidObjectId(req.params.id) &&
    (await JoinRequest.findOneAndUpdate({ _id: req.params.id, household: req.householdId, ...waiting() }, { status: 'declined' }).populate('user', 'name'));
  if (!request) return res.status(404).json(NO_REQUEST);
  if (request.user) {
    await news.declined({ household: { _id: req.householdId }, actor: { _id: req.userId, name: req.userName }, person: request.user });
  }
  res.json({ ok: true });
});

// Typing the name out is the guard against an accidental, unrecoverable tap.
function mustBeNamed(household, confirmName) {
  if (typeof confirmName !== 'string' || confirmName.trim() !== household.name) {
    throw new Refused(400, { error: 'Confirmation text does not match the household name' });
  }
}

const NOT_OWNER = { error: 'Only the owner of the household can do that', code: 'NOT_OWNER' };

// Ends one membership. The code that is out goes with it: they may know it,
// and it would take them back to the door.
async function endMembership({ household, session }, userId, removedBy = null) {
  await Membership.updateOne(
    { user: userId, household: household._id, status: 'active' },
    { status: 'left', leftAt: new Date(), removedBy },
    { session }
  );
  await Household.updateOne({ _id: household._id }, invite.NONE, { session });
}

// POST /api/households/members/:userId/remove { confirmName } — the owner
// takes away somebody's access. What they entered stays, for the same reason
// as when somebody leaves.
router.post('/members/:userId/remove', requireHousehold, refusing(async (req, res) => {
  const { userId } = req.params;
  const household = await changeMembers(req.householdId, async (change) => {
    if (!same(ownerOf(change.household, change.members), req.userId)) throw new Refused(403, NOT_OWNER);
    if (same(userId, req.userId)) throw new Refused(409, { error: 'The owner cannot be removed, only leave' });
    if (!change.members.some((m) => same(m.user, userId))) throw new Refused(404, { error: 'They are not in this household' });
    mustBeNamed(change.household, req.body.confirmName);
    await endMembership(change, userId, req.userId);
    return change.household;
  });

  await homeIfNone(userId);
  const person = await User.findById(userId).select('name').lean();
  await news.removed({ household, actor: { _id: req.userId, name: req.userName }, person });
  res.json({ ok: true });
}));

// POST /api/households/owner { user } — the owner hands it to another member.
router.post('/owner', requireHousehold, refusing(async (req, res) => {
  const { user } = req.body;
  const household = await changeMembers(req.householdId, async ({ household, session, members }) => {
    if (!same(ownerOf(household, members), req.userId)) throw new Refused(403, NOT_OWNER);
    if (typeof user !== 'string' || !members.some((m) => same(m.user, user))) {
      throw new Refused(400, { error: 'The new owner has to be a member of the household' });
    }
    await Household.updateOne({ _id: household._id }, { owner: user }, { session });
    return household;
  });

  if (!same(user, req.userId)) {
    const person = await User.findById(user).select('name').lean();
    await news.owner({ household, actor: { _id: req.userId, name: req.userName }, person });
  }
  res.json({ ok: true, owner: user });
}));

// POST /api/households/leave { confirmName } — give up access to a household.
//
// Records the leaver created stay behind on purpose. Expenses are joint
// financial history: together entries were shared costs, and removing one
// person's rows would retroactively falsify every past month for whoever
// remains. Leaving revokes access; it does not rewrite the past.
router.post('/leave', requireHousehold, refusing(async (req, res) => {
  const household = await changeMembers(req.householdId, async (change) => {
    const { household, session, members } = change;
    mustBeNamed(household, req.body.confirmName);
    const others = members.filter((m) => !same(m.user, req.userId));
    if (others.length === 0) throw new Refused(409, { error: 'You are the only member, there is nothing to leave' });
    if (others.length === members.length) throw new Refused(403, { error: 'You are not a member of that household', code: 'NOT_A_MEMBER' });

    await endMembership(change, req.userId);
    // Written down now rather than worked out later, so that an owner who
    // comes back one day does not find it theirs again.
    if (same(ownerOf(household, members), req.userId)) {
      await Household.updateOne({ _id: household._id }, { owner: others[0].user }, { session });
    }
    return household;
  });

  const fresh = await homeIfNone(req.userId);
  await news.left({ household, person: { _id: req.userId, name: req.userName } });
  if (fresh) return res.json({ household: { id: fresh._id, name: fresh.name } });

  const next = await Membership.findOne({ user: req.userId, status: 'active' }).sort({ joinedAt: 1 });
  const nextHousehold = await Household.findById(next.household).select('name');
  res.json({ household: { id: nextHousehold._id, name: nextHousehold.name } });
}));

module.exports = router;
