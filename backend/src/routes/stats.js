const express = require('express');
const Expense = require('../models/Expense');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const { withDefaults } = require('../utils/plain');
const fields = require('../utils/fields');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);

// A leap year, and a day for the hour that summer time takes or gives.
const YEAR_MS = 367 * 24 * 60 * 60 * 1000;

// The rollups are keyed by category and by a person's name, which are things
// people type. `dict()` has no prototype, so a name such as `__proto__` is an
// ordinary key there instead of the parent of every object in the process.
const dict = () => Object.create(null);

function emptyCurrencyBucket() {
  return {
    total: 0,
    personalTotal: 0,
    togetherTotal: 0,
    byCategory: dict(),
    // Same category rollup split by expense type, so clients can filter
    // charts to personal/together without refetching raw expenses.
    byCategoryPersonal: dict(),
    byCategoryTogether: dict(),
    byOwner: dict(),
  };
}

// GET /api/stats/:date  (YYYY-MM-DD) — full breakdown for one day, grouped by currency.
// No cross-currency conversion — each currency gets its own totals so figures
// always match exactly what was actually spent.
router.get('/:date', async (req, res) => {
  const { date: start } = fields.read(req.params, { date: fields.planDay });
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const expenses = withDefaults(
    Expense,
    await Expense.find({ household: req.householdId, date: { $gte: start, $lt: end } }).populate('owner', 'name').lean()
  );

  const byCurrency = dict();

  for (const e of expenses) {
    if (!byCurrency[e.currency]) byCurrency[e.currency] = emptyCurrencyBucket();
    const bucket = byCurrency[e.currency];

    bucket.total += e.amount;
    if (e.type === 'personal') bucket.personalTotal += e.amount;
    else bucket.togetherTotal += e.amount;

    bucket.byCategory[e.category] = (bucket.byCategory[e.category] || 0) + e.amount;

    const ownerName = e.owner?.name || 'Unknown';
    if (!bucket.byOwner[ownerName]) {
      bucket.byOwner[ownerName] = { total: 0, personal: 0, together: 0 };
    }
    bucket.byOwner[ownerName].total += e.amount;
    bucket.byOwner[ownerName][e.type] += e.amount;
  }

  res.json({ date: req.params.date, byCurrency, expenses });
});

// GET /api/stats/range/:from/:to — for monthly graphs, grouped by day then currency,
// plus a currency-level rollup (byCategory, byOwner) covering the whole range.
router.get('/range/:from/:to', async (req, res) => {
  const { from: start, to } = fields.read(req.params, { from: fields.planDay, to: fields.planDay });
  const end = new Date(to);
  end.setDate(end.getDate() + 1);
  if (end - start > YEAR_MS) throw new fields.Invalid('to', 'date', 'A year at most');

  // Not lean, unlike the routes around it: this one selects a few fields, and
  // putting defaults back on a lean read would add the ones it left out. It
  // reads one month and only older app builds still call it.
  const expenses = await Expense.find({ household: req.householdId, date: { $gte: start, $lt: end } })
    .select('date amount currency type category owner')
    .populate('owner', 'name');

  const byDay = dict();
  const byCurrency = dict();

  for (const e of expenses) {
    const day = e.date.toISOString().slice(0, 10);
    if (!byDay[day]) byDay[day] = dict();
    if (!byDay[day][e.currency]) byDay[day][e.currency] = { total: 0, personal: 0, together: 0 };
    byDay[day][e.currency].total += e.amount;
    byDay[day][e.currency][e.type] += e.amount;

    if (!byCurrency[e.currency]) byCurrency[e.currency] = emptyCurrencyBucket();
    const bucket = byCurrency[e.currency];
    bucket.total += e.amount;
    if (e.type === 'personal') bucket.personalTotal += e.amount;
    else bucket.togetherTotal += e.amount;
    bucket.byCategory[e.category] = (bucket.byCategory[e.category] || 0) + e.amount;
    const typeCats = e.type === 'personal' ? bucket.byCategoryPersonal : bucket.byCategoryTogether;
    typeCats[e.category] = (typeCats[e.category] || 0) + e.amount;

    const ownerName = e.owner?.name || 'Unknown';
    if (!bucket.byOwner[ownerName]) bucket.byOwner[ownerName] = { total: 0, personal: 0, together: 0 };
    bucket.byOwner[ownerName].total += e.amount;
    bucket.byOwner[ownerName][e.type] += e.amount;
  }

  // Raw (trimmed) expense list lets the client compute per-person filtered
  // views without a refetch; the aggregates above stay for older app builds.
  res.json({ from: req.params.from, to: req.params.to, byDay, byCurrency, expenses });
});

module.exports = router;
