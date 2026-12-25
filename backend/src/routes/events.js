const express = require('express');
const Event = require('../models/Event');
const Category = require('../models/Category');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const once = require('../middleware/once');
const { withDefaults } = require('../utils/plain');
const fields = require('../utils/fields');
const { MAX_NAME } = require('../utils/names');
const { logAction } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);
router.use(once);

const FIELDS = {
  title: fields.text(fields.MAX.title),
  type: fields.text(MAX_NAME),
  notes: fields.text(fields.MAX.notes),
  date: fields.planDay,
  startTime: fields.time,
  reminderEnabled: fields.flag,
  reminderAt: fields.planDay,
};
const DAYS = { date: fields.planDay, from: fields.planDay, to: fields.planDay };

async function categoryExists(householdId, name) {
  return Category.exists({ household: householdId, scope: 'event', name });
}

// Shared household view — both users see all events (plans, birthdays, reminders).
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

  // All-day entries (startTime null) sort above timed ones within the same
  // day, ordered by their manual `order`; timed entries follow by clock time.
  const events = withDefaults(
    Event,
    await Event.find(query).populate('owner', 'name').sort({ date: 1, startTime: 1, order: 1 }).lean()
  );
  res.json({ events });
});

// PUT /reorder — manual ordering of all-day entries. Registered before /:id
// so "reorder" isn't parsed as an event id.
router.put('/reorder', async (req, res) => {
  const { ids } = fields.read(req.body, { ids: fields.ids });
  await Promise.all(ids.map((id, index) => Event.updateOne({ _id: id, household: req.householdId }, { order: index })));
  res.json({ ok: true });
});

router.get('/:id', async (req, res) => {
  const event = await Event.findOne({ _id: req.params.id, household: req.householdId }).populate('owner', 'name');
  if (!event) return res.status(404).json({ error: 'Event not found' });
  res.json({ event });
});

router.post('/', async (req, res) => {
  const { title, type, notes, date, startTime, reminderEnabled, reminderAt } = fields.read(req.body, FIELDS);

  if (!title || !type) {
    return res.status(400).json({ error: 'title and type are required' });
  }
  if (!(await categoryExists(req.householdId, type))) {
    throw fields.goneCategory('type', type);
  }

  // New all-day entries go to the end of that day's all-day group.
  const eventDate = date || new Date();
  let order = 0;
  if (!startTime) {
    const dayEnd = new Date(eventDate);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const last = await Event.findOne({ household: req.householdId, date: { $gte: eventDate, $lt: dayEnd }, startTime: null })
      .sort({ order: -1 })
      .select('order');
    order = (last?.order ?? -1) + 1;
  }

  const event = await Event.create({
    household: req.householdId,
    owner: req.userId,
    date: eventDate,
    type,
    title,
    notes: notes || '',
    startTime: startTime || null,
    order,
    reminderEnabled: !!reminderEnabled,
    reminderAt: reminderAt || null,
  });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'create',
    entityType: 'event',
    entityId: event._id.toString(),
    details: { title: event.title, type: event.type },
  });

  res.status(201).json({ event });
});

router.put('/:id', async (req, res) => {
  const { title, type, notes, date, startTime, reminderEnabled, reminderAt } = fields.read(req.body, FIELDS);
  const event = await Event.findOne({ _id: req.params.id, household: req.householdId });
  if (!event) return res.status(404).json({ error: 'Event not found' });

  const before = { title: event.title, type: event.type, notes: event.notes, date: event.date };

  if (title) event.title = title;
  if (type) {
    if (!(await categoryExists(req.householdId, type))) {
      throw fields.goneCategory('type', type);
    }
    event.type = type;
  }
  if (notes != null) event.notes = notes;
  if (date) event.date = date;
  if (startTime !== undefined) event.startTime = startTime;
  if (reminderEnabled != null) event.reminderEnabled = reminderEnabled;
  if (reminderAt !== undefined) {
    event.reminderAt = reminderAt;
    event.reminderSent = false; // reset so a changed reminder time fires again
  }

  await event.save();

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'event',
    entityId: event._id.toString(),
    details: { before, after: { title: event.title, type: event.type, notes: event.notes, date: event.date } },
  });

  res.json({ event });
});

router.delete('/:id', async (req, res) => {
  const event = await Event.findOne({ _id: req.params.id, household: req.householdId });
  if (!event) return res.status(404).json({ error: 'Event not found' });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'delete',
    entityType: 'event',
    entityId: event._id.toString(),
    details: { title: event.title, type: event.type },
  });

  await event.deleteOne();
  res.json({ ok: true });
});

module.exports = router;
