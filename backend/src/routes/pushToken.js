const express = require('express');
const requireAuth = require('../middleware/auth');
const { isPushToken } = require('../utils/pushToken');
const { ownPhone } = require('../utils/phones');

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
  await ownPhone(req.sessionId, expoPushToken);
  res.json({ ok: true });
});

module.exports = router;
