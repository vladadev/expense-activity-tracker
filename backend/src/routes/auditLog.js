const express = require('express');
const AuditLog = require('../models/AuditLog');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const { withDefaults } = require('../utils/plain');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);

// GET /api/audit-log?limit=100&members=1 — most recent actions first, shared household view.
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, 500);
  // Who came and went, for an app that has words for it: 1.3.0 as first
  // installed does not, and asks without `members`.
  const kinds = req.query.members === '1' ? {} : { entityType: { $ne: 'member' } };
  const logs = withDefaults(AuditLog, await AuditLog.find({ household: req.householdId, ...kinds }).sort({ createdAt: -1 }).limit(limit).lean());
  res.json({ logs });
});

module.exports = router;
