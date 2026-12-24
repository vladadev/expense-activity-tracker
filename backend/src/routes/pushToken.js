const express = require('express');
const User = require('../models/User');
const requireAuth = require('../middleware/auth');
const { isPushToken } = require('../utils/pushToken');

const router = express.Router();
// No requireHousehold here: registering a device token is about the account
// itself, and must keep working during the brief window before a freshly
// registered user has a household.
router.use(requireAuth);

router.post('/', async (req, res) => {
  const { expoPushToken } = req.body;
  if (!isPushToken(expoPushToken)) {
    return res.status(400).json({ error: 'A valid expoPushToken is required' });
  }
  // One phone, one account. Whoever used this phone before must not go on
  // having their household's notifications shown on it.
  await User.updateMany({ expoPushToken, _id: { $ne: req.userId } }, { expoPushToken: null });
  await User.findByIdAndUpdate(req.userId, { expoPushToken });
  res.json({ ok: true });
});

module.exports = router;
