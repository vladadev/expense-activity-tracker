const express = require('express');
const AuditLog = require('../models/AuditLog');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const { withDefaults } = require('../utils/plain');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);

// GET /api/audit-log?limit=100 — most recent actions first, shared household view.
router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, 500);
  const logs = withDefaults(AuditLog, await AuditLog.find({ household: req.householdId }).sort({ createdAt: -1 }).limit(limit).lean());
  res.json({ logs });
});

module.exports = router;
