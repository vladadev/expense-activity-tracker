const crypto = require('crypto');
const SentWrite = require('../models/SentWrite');

const KEY = /^[A-Za-z0-9-]{16,64}$/;
// Longer than any request takes. A claim older than this belongs to a server
// that stopped half way, and the next attempt takes it over.
const ABANDONED_MS = 60 * 1000;

// Lets a phone send the same write again without it being done twice. It asks
// for that with an Idempotency-Key header; a request without one, which is
// every request from 1.3.0 as first installed, goes through as always.
//
// The claim is made BEFORE the work, by inserting a row only one request can
// insert, so that two arriving at the same moment cannot both go ahead. Only
// a success is remembered: a refused request changed nothing, and may be
// corrected and sent again.
//
// After requireHousehold, never before it: a remembered answer holds records,
// and somebody who has left since must not be given it.
//
// What this cannot cover is a server that stops between saving the record and
// saving the answer. That one entry would be made again.
async function once(req, res, next) {
  const key = req.get('Idempotency-Key');
  if (key === undefined || req.method === 'GET') return next();
  if (!KEY.test(key)) return res.status(400).json({ error: 'Invalid Idempotency-Key' });

  const fingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify([req.method, req.originalUrl, String(req.householdId), req.body ?? null]))
    .digest('hex');
  const mine = { user: req.userId, key };
  const startedAt = new Date();

  try {
    await SentWrite.create({ ...mine, household: req.householdId, fingerprint, startedAt });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const earlier = await SentWrite.findOne(mine).lean();
    if (earlier && earlier.fingerprint !== fingerprint) {
      return res.status(422).json({ error: 'This key was used for another request' });
    }
    if (earlier && earlier.status) {
      return res.status(earlier.status).type('json').send(earlier.body);
    }
    const abandoned = await SentWrite.updateOne(
      { ...mine, status: null, startedAt: { $lt: new Date(Date.now() - ABANDONED_MS) } },
      { startedAt }
    );
    if (!abandoned.modifiedCount) {
      return res.status(425).json({ error: 'Still working on this one. Try again shortly.' });
    }
  }

  // Every route here answers with res.json, errors included. The outcome is
  // written down before the answer leaves, since the answer may not arrive.
  const answer = res.json.bind(res);
  res.json = (body) => {
    res.json = answer;
    const claim = { ...mine, startedAt };
    const done =
      res.statusCode < 300
        ? SentWrite.updateOne(claim, { status: res.statusCode, body: JSON.stringify(body) })
        : SentWrite.deleteOne(claim);
    done.catch((err) => console.error('Failed to remember a write:', err.message)).then(() => answer(body));
    return res;
  };
  next();
}

module.exports = once;
