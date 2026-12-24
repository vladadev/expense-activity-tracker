const express = require('express');
const mongoose = require('mongoose');
const WishlistItem = require('../models/WishlistItem');
const Category = require('../models/Category');
const requireAuth = require('../middleware/auth');
const { requireHousehold } = require('../middleware/auth');
const once = require('../middleware/once');
const { CURRENCIES } = require('../config/categories');
const { logAction } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);
router.use(requireHousehold);
router.use(once);

// Shared household view — both users see and can edit the full wishlist.
router.get('/items', async (req, res) => {
  const { category } = req.query;
  const query = { household: req.householdId };
  if (category) query.category = category;
  const items = await WishlistItem.find(query)
    .populate('addedBy', 'name')
    .populate('purchasedBy', 'name')
    .sort({ order: 1, createdAt: -1 });
  res.json({ items });
});

// PUT /items/reorder — bulk-persist a manual sort order. Must be registered
// before /items/:id so "reorder" isn't parsed as an item id.
router.put('/items/reorder', async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids array is required' });
  }
  // A client that reorders while a create is still in flight can send the
  // placeholder id it is using locally. Casting that to an ObjectId throws,
  // so it is refused up front with an answer the caller can act on.
  if (!ids.every((id) => mongoose.Types.ObjectId.isValid(id))) {
    return res.status(400).json({ error: 'ids must all be valid ids' });
  }
  await Promise.all(ids.map((id, index) => WishlistItem.updateOne({ _id: id, household: req.householdId }, { order: index })));
  res.json({ ok: true });
});

// GET /items/:id — one record, for a notification that is tapped. 404 for a
// record of another household, one deleted since, or an id that is not one.
router.get('/items/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const item = await WishlistItem.findOne({ _id: req.params.id, household: req.householdId });
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json({ item });
});

router.post('/items', async (req, res) => {
  const { category, title, price, currency, link, notes, reminderEnabled, reminderAt } = req.body;
  if (!category || !title) {
    return res.status(400).json({ error: 'category and title are required' });
  }
  const folder = await Category.findOne({ _id: category, household: req.householdId, scope: { $in: ['wishlist', 'todo'] } });
  if (!folder) return res.status(400).json({ error: 'Unknown wishlist folder' });
  if (currency && !CURRENCIES.includes(currency)) {
    return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
  }

  // New items go to the end of the unpurchased list.
  const last = await WishlistItem.findOne({ household: req.householdId, category }).sort({ order: -1 }).select('order');
  const item = await WishlistItem.create({
    household: req.householdId,
    category,
    title,
    price: price ?? null,
    currency: currency || null,
    link: link || '',
    notes: notes || '',
    order: (last?.order ?? -1) + 1,
    reminderEnabled: !!reminderEnabled,
    reminderAt: reminderEnabled && reminderAt ? new Date(reminderAt) : null,
    addedBy: req.userId,
  });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'create',
    entityType: 'wishlistItem',
    entityId: item._id.toString(),
    details: { title: item.title, folder: folder.name },
  });

  res.status(201).json({ item });
});

router.put('/items/:id', async (req, res) => {
  const { title, price, currency, link, notes, purchased, category, reminderEnabled, reminderAt } = req.body;
  const item = await WishlistItem.findOne({ _id: req.params.id, household: req.householdId });
  if (!item) return res.status(404).json({ error: 'Item not found' });

  const before = { title: item.title, purchased: item.purchased };

  if (title) item.title = title;
  if (price !== undefined) item.price = price;
  if (currency !== undefined) {
    if (currency && !CURRENCIES.includes(currency)) {
      return res.status(400).json({ error: `currency must be one of ${CURRENCIES.join(', ')}` });
    }
    item.currency = currency || null;
  }
  if (link != null) item.link = link;
  if (notes != null) item.notes = notes;
  if (purchased != null && purchased !== item.purchased) {
    item.purchased = purchased;
    if (purchased) {
      item.purchasedAt = new Date();
      item.purchasedBy = req.userId;
    } else {
      // Un-checking puts the item back at the end of the unpurchased list.
      item.purchasedAt = null;
      item.purchasedBy = null;
      const last = await WishlistItem.findOne({ household: req.householdId, category: item.category, purchased: false })
        .sort({ order: -1 })
        .select('order');
      item.order = (last?.order ?? -1) + 1;
    }
  }
  if (category) {
    const folder = await Category.findOne({ _id: category, household: req.householdId, scope: { $in: ['wishlist', 'todo'] } });
    if (!folder) return res.status(400).json({ error: 'Unknown wishlist folder' });
    item.category = category;
  }
  if (reminderEnabled != null) {
    item.reminderEnabled = !!reminderEnabled;
    if (!reminderEnabled) item.reminderAt = null;
  }
  if (reminderAt !== undefined) {
    const nextAt = reminderAt ? new Date(reminderAt) : null;
    // Rescheduling to a new time re-arms an already-delivered reminder.
    if (String(nextAt) !== String(item.reminderAt)) item.reminderSent = false;
    item.reminderAt = nextAt;
  }

  await item.save();

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'update',
    entityType: 'wishlistItem',
    entityId: item._id.toString(),
    details: { before, after: { title: item.title, purchased: item.purchased } },
  });

  res.json({ item });
});

router.delete('/items/:id', async (req, res) => {
  const item = await WishlistItem.findOne({ _id: req.params.id, household: req.householdId });
  if (!item) return res.status(404).json({ error: 'Item not found' });

  logAction({
    userId: req.userId,
    userName: req.userName,
    householdId: req.householdId,
    action: 'delete',
    entityType: 'wishlistItem',
    entityId: item._id.toString(),
    details: { title: item.title },
  });

  await item.deleteOne();
  res.json({ ok: true });
});

module.exports = router;
