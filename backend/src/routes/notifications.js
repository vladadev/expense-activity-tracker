const express = require('express');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const JoinRequest = require('../models/JoinRequest');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const { withDefaults } = require('../utils/plain');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);

// Only the "money & planning" entities are notification-worthy — logins,
// category renames, and push-token registration are too noisy to surface
// as a notification to your partner.
const NOTIFIABLE_ENTITIES = ['expense', 'event', 'savings', 'income', 'wishlistItem'];

// Who asked to come in, came and went is worth telling too, to an app that has
// words for it: 1.3.0 as first installed does not, and asks without `members`.
const kindsFor = (req) => (req.query.members === '1' ? [...NOTIFIABLE_ENTITIES, 'member'] : NOTIFIABLE_ENTITIES);

// Whether a request to come in can still be answered. Said here because the
// list leaves out the reader's own actions, their own answer among them, and
// a request that was taken back or ran out leaves no entry at all.
async function markWaiting(logs, household) {
  const asked = logs.filter((log) => log.entityType === 'member' && log.details?.change === 'asked');
  if (!asked.length) return;
  const waiting = await JoinRequest.find({ household, status: 'waiting', expiresAt: { $gt: new Date() } }).select('user').lean();
  const people = new Set(waiting.map((r) => String(r.user)));
  // Newest first: an older request by the same person was answered before.
  for (const log of asked) log.waiting = people.delete(String(log.entityId));
}

// GET /api/notifications — the OTHER person's actions only (per household
// transparency model, seeing your own actions echoed back isn't useful).
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, 200);
  const me = await User.findById(req.userId).select('notificationsSeenAt');

  const logs = await AuditLog.find({
    household: req.householdId,
    entityType: { $in: kindsFor(req) },
    user: { $ne: req.userId },
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  withDefaults(AuditLog, logs);
  await markWaiting(logs, req.householdId);

  const seenAt = me?.notificationsSeenAt;
  const notifications = logs.map((log) => ({
    ...log,
    read: seenAt ? log.createdAt <= seenAt : false,
  }));

  res.json({ notifications });
});

// GET /api/notifications/unread-count
router.get('/unread-count', async (req, res) => {
  const me = await User.findById(req.userId).select('notificationsSeenAt');

  const query = {
    household: req.householdId,
    entityType: { $in: kindsFor(req) },
    user: { $ne: req.userId },
  };
  if (me?.notificationsSeenAt) {
    query.createdAt = { $gt: me.notificationsSeenAt };
  }

  const count = await AuditLog.countDocuments(query);
  res.json({ count });
});

// POST /api/notifications/seen — marks "now" as the last-seen point, clearing the badge.
router.post('/seen', async (req, res) => {
  await User.findByIdAndUpdate(req.userId, { notificationsSeenAt: new Date() });
  res.json({ ok: true });
});

module.exports = router;
