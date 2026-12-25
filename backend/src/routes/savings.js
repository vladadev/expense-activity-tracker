const express = require('express');
const mongoose = require('mongoose');
const Savings = require('../models/Savings');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const once = require('../middleware/once');
const { withDefaults } = require('../utils/plain');
const fields = require('../utils/fields');
const { CURRENCIES, DEFAULT_CURRENCY } = require('../config/categories');
const { logAction } = require('../utils/audit');
const { isMember } = require('../utils/household');

const NOT_A_MEMBER = 'owner must be a member of this household';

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

// Shared household view — both users see all savings entries (personal and together),
// same transparency model as expenses/events.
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
  const entries = withDefaults(Savings, await Savings.find(query).populate('owner', 'name').sort({ date: -1 }).lean());
  res.json({ entries });
});

// GET /api/savings/summary — running balance per type/owner/currency.
router.get('/summary', async (req, res) => {
  const entries = withDefaults(Savings, await Savings.find({ household: req.householdId }).populate('owner', 'name').lean());

  // Keyed by what people typed, so without a prototype: on a plain object a
  // name like `__proto__` is not a new key but the parent of every object in
  // the process, other households' included.
  const personal = Object.create(null); // { [ownerName]: { [currency]: balance } }
  const together = Object.create(null); // { [currency]: balance }

  for (const e of entries) {
    const signedAmount = e.direction === 'withdrawal' ? -e.amount : e.amount;
    if (e.type === 'personal') {
      const ownerName = e.owner?.name || 'Unknown';
      if (!personal[ownerName]) personal[ownerName] = Object.create(null);
      personal[ownerName][e.currency] = (personal[ownerName][e.currency] || 0) + signedAmount;
    } else {
      together[e.currency] = (together[e.currency] || 0) + signedAmount;
    }
  }

  res.json({ personal, together });
});

// GET /:id — one record, for a notification that is tapped. 404 for a
// record of another household, one deleted since, or an id that is not one.
router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const entry = await Savings.findOne({ _id: req.params.id, household: req.householdId }).populate('owner', 'name');
  if (!entry) return res.status(404).json({ error: 'Not found' });
  res.json({ entry });
});

router.post('/', async (req, res) => {
  const { type, owner, direction, currency } = req.body;
  const { amount, description, date } = fields.read(req.body, FIELDS);

  if (!type || !direction || amount == null) {
    return res.status(400).json({ error: 'type, direction, and amount are required' });
  }
  if (!['personal', 'together'].includes(type)) {
    return res.status(400).json({ error: 'type must be personal or together' });
  }
  if (!['deposit', 'withdrawal'].includes(direction)) {
    return res.status(400).json({ error: 'direction must be deposit or withdrawal' });
  }
  if (currency && !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
  }

  if (type === 'personal' && owner && !(await isMember(owner, req.householdId))) {
    return res.status(400).json({ error: NOT_A_MEMBER });
  }

  const entry = await Savings.create({
    household: req.householdId,
    type,
    owner: type === 'personal' && owner ? owner : req.userId,
    direction,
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
    entityType: 'savings',
    entityId: entry._id.toString(),
    details: { type: entry.type, direction: entry.direction, amount: entry.amount, currency: entry.currency, description: entry.description },
  });

  res.status(201).json({ entry });
});

router.put('/:id', async (req, res) => {
  const { type, owner, direction, currency } = req.body;
  const { amount, description, date } = fields.read(req.body, FIELDS);
  const entry = await Savings.findOne({ _id: req.params.id, household: req.householdId });
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  const before = { type: entry.type, owner: entry.owner, direction: entry.direction, amount: entry.amount, currency: entry.currency, description: entry.description };

  if (type) {
    if (!['personal', 'together'].includes(type)) {
      return res.status(400).json({ error: 'type must be personal or together' });
    }
    entry.type = type;
  }
  // The app sends the owner back with every edit. Unchanged is always fine:
  // the entries of somebody who has left stay, and can still be corrected.
  if (entry.type === 'personal' && owner && owner !== String(entry.owner)) {
    if (!(await isMember(owner, req.householdId))) return res.status(400).json({ error: NOT_A_MEMBER });
    entry.owner = owner;
  }
  if (direction) {
    if (!['deposit', 'withdrawal'].includes(direction)) {
      return res.status(400).json({ error: 'direction must be deposit or withdrawal' });
    }
    entry.direction = direction;
  }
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
    entityType: 'savings',
    entityId: entry._id.toString(),
    details: { before, after: { direction: entry.direction, amount: entry.amount, currency: entry.currency, description: entry.description } },
  });

  res.json({ entry });
});

router.delete('/:id', async (req, res) => {
  const entry = await Savings.findOne({ _id: req.params.id, household: req.householdId });
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'delete',
    entityType: 'savings',
    entityId: entry._id.toString(),
    details: { type: entry.type, direction: entry.direction, amount: entry.amount, currency: entry.currency, description: entry.description },
  });

  await entry.deleteOne();
  res.json({ ok: true });
});

module.exports = router;
