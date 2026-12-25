const express = require('express');
const mongoose = require('mongoose');
const Income = require('../models/Income');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const once = require('../middleware/once');
const { withDefaults } = require('../utils/plain');
const fields = require('../utils/fields');
const { CURRENCIES, DEFAULT_CURRENCY } = require('../config/categories');
const { logAction } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);
router.use(once);

const FIELDS = {
  amount: fields.amount,
  description: fields.text(fields.MAX.description),
  date: fields.moneyDay,
};
// Any day may be asked for; which days may be saved is up to each record.
const DAYS = { from: fields.planDay, to: fields.planDay };

// Shared household view — both users see all income entries, same
// transparency model as expenses/savings/events.
router.get('/', async (req, res) => {
  const { from, to } = fields.read(req.query, DAYS);
  const query = { household: req.householdId };
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) {
      const end = new Date(to);
      end.setDate(end.getDate() + 1);
      query.date.$lt = end;
    }
  }
  const entries = withDefaults(Income, await Income.find(query).populate('owner', 'name').sort({ date: -1 }).lean());
  res.json({ entries });
});

// GET /:id — one record, for a notification that is tapped. 404 for a
// record of another household, one deleted since, or an id that is not one.
router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const entry = await Income.findOne({ _id: req.params.id, household: req.householdId }).populate('owner', 'name');
  if (!entry) return res.status(404).json({ error: 'Not found' });
  res.json({ entry });
});

router.post('/', async (req, res) => {
  const { currency } = req.body;
  const { amount, description, date } = fields.read(req.body, FIELDS);
  if (amount == null) {
    return res.status(400).json({ error: 'amount is required' });
  }
  if (currency && !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
  }

  const entry = await Income.create({
    household: req.householdId,
    owner: req.userId,
    amount,
    currency: currency || DEFAULT_CURRENCY,
    description: description || '',
    date: date || new Date(),
  });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'create',
    entityType: 'income',
    entityId: entry._id.toString(),
    details: { amount: entry.amount, currency: entry.currency, description: entry.description },
  });

  res.status(201).json({ entry });
});

router.put('/:id', async (req, res) => {
  const { currency } = req.body;
  const { amount, description, date } = fields.read(req.body, FIELDS);
  const entry = await Income.findOne({ _id: req.params.id, household: req.householdId });
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  const before = { amount: entry.amount, currency: entry.currency, description: entry.description };

  if (amount != null) entry.amount = amount;
  if (currency) {
    if (!CURRENCIES.includes(currency)) {
      return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
    }
    entry.currency = currency;
  }
  if (description != null) entry.description = description;
  if (date) entry.date = date;

  await entry.save();

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'income',
    entityId: entry._id.toString(),
    details: { before, after: { amount: entry.amount, currency: entry.currency, description: entry.description } },
  });

  res.json({ entry });
});

router.delete('/:id', async (req, res) => {
  const entry = await Income.findOne({ _id: req.params.id, household: req.householdId });
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'delete',
    entityType: 'income',
    entityId: entry._id.toString(),
    details: { amount: entry.amount, currency: entry.currency, description: entry.description },
  });

  await entry.deleteOne();
  res.json({ ok: true });
});

module.exports = router;
