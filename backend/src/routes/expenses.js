const express = require('express');
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const Category = require('../models/Category');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const once = require('../middleware/once');
const { withDefaults } = require('../utils/plain');
const fields = require('../utils/fields');
const { MAX_NAME } = require('../utils/names');
const { EXPENSE_TYPES, CURRENCIES, DEFAULT_CURRENCY } = require('../config/categories');
const { logAction } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);
router.use(once);

const FIELDS = {
  amount: fields.amount,
  category: fields.text(MAX_NAME),
  description: fields.text(fields.MAX.description),
  date: fields.moneyDay,
};
// Any day may be asked for; which days may be saved is up to each record.
const DAYS = { date: fields.planDay, from: fields.planDay, to: fields.planDay };

async function categoryExists(householdId, name) {
  return Category.exists({ household: householdId, scope: 'expense', name });
}

// GET /api/expenses?date=YYYY-MM-DD or ?from=YYYY-MM-DD&to=YYYY-MM-DD
// Returns expenses for BOTH users (shared household view), not just req.userId,
// since "together" expenses and each other's spend are meant to be visible.
router.get('/', async (req, res) => {
  const { date, from, to } = fields.read(req.query, DAYS);
  const query = { household: req.householdId };

  if (date) {
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    query.date = { $gte: date, $lt: end };
  } else if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }

  // Lean: Money reads the whole history through this route — see utils/plain.
  const expenses = withDefaults(Expense, await Expense.find(query).populate('owner', 'name').sort({ date: -1 }).lean());
  res.json({ expenses });
});

// GET /:id — one record, for a notification that is tapped. 404 for a
// record of another household, one deleted since, or an id that is not one.
router.get('/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const expense = await Expense.findOne({ _id: req.params.id, household: req.householdId }).populate('owner', 'name');
  if (!expense) return res.status(404).json({ error: 'Not found' });
  res.json({ expense });
});

router.post('/', async (req, res) => {
  const { type, currency } = req.body;
  const { amount, category, description, date } = fields.read(req.body, FIELDS);

  if (amount == null || !category || !type) {
    return res.status(400).json({ error: 'amount, category, and type are required' });
  }
  if (!(await categoryExists(req.householdId, category))) {
    throw fields.goneCategory('category', category);
  }
  if (!EXPENSE_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of ${EXPENSE_TYPES.join(', ')}` });
  }
  if (currency && !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
  }

  // Defaults to "now" unless the client explicitly passes a date
  // (e.g. logging an expense while browsing a past date in the calendar).
  const expense = await Expense.create({
    household: req.householdId,
    owner: req.userId,
    date: date || new Date(),
    amount,
    currency: currency || DEFAULT_CURRENCY,
    category,
    type,
    description: description || '',
  });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'create',
    entityType: 'expense',
    entityId: expense._id.toString(),
    details: { amount: expense.amount, currency: expense.currency, category: expense.category, type: expense.type, description: expense.description },
  });

  res.status(201).json({ expense });
});

router.put('/:id', async (req, res) => {
  const { type, currency } = req.body;
  const { amount, category, description, date } = fields.read(req.body, FIELDS);
  const expense = await Expense.findOne({ _id: req.params.id, household: req.householdId });

  if (!expense) return res.status(404).json({ error: 'Expense not found' });
  // Both accounts have full edit/delete privileges over all household data,
  // not just their own entries — this is a shared household tracker for 2 people.

  const before = { amount: expense.amount, currency: expense.currency, category: expense.category, type: expense.type, description: expense.description, date: expense.date };

  if (amount != null) expense.amount = amount;
  if (category) {
    if (!(await categoryExists(req.householdId, category))) {
      throw fields.goneCategory('category', category);
    }
    expense.category = category;
  }
  if (type) {
    if (!EXPENSE_TYPES.includes(type)) {
      return res.status(400).json({ error: `type must be one of ${EXPENSE_TYPES.join(', ')}` });
    }
    expense.type = type;
  }
  if (currency) {
    if (!CURRENCIES.includes(currency)) {
      return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
    }
    expense.currency = currency;
  }
  if (description != null) expense.description = description;
  if (date) expense.date = date;

  await expense.save();

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'expense',
    entityId: expense._id.toString(),
    details: { before, after: { amount: expense.amount, currency: expense.currency, category: expense.category, type: expense.type, description: expense.description, date: expense.date } },
  });

  res.json({ expense });
});

router.delete('/:id', async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, household: req.householdId });
  if (!expense) return res.status(404).json({ error: 'Expense not found' });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'delete',
    entityType: 'expense',
    entityId: expense._id.toString(),
    details: { amount: expense.amount, category: expense.category, type: expense.type, description: expense.description },
  });

  await expense.deleteOne();
  res.json({ ok: true });
});

module.exports = router;
