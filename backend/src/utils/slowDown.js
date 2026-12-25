// Pauses after wrong guesses.
//
// Never a lock: whoever knows somebody's email could otherwise keep them out
// for good. The first tries are free, then each wrong one makes the wait twice
// as long, up to a quarter of an hour, and an hour of quiet forgets it all.
//
// A try is counted BEFORE it is checked. Checking first and counting the wrong
// ones afterwards lets any number that arrive together all be looked at.
const crypto = require('crypto');
const { ipKeyGenerator } = require('express-rate-limit');
const Attempt = require('../models/Attempt');

const FREE = 5;
const FIRST_PAUSE_S = 60;
const LONGEST_PAUSE_S = 15 * 60;
const FORGET_AFTER_MS = 60 * 60 * 1000;

// Seconds to wait after this many wrong ones.
function pauseFor(wrong) {
  if (wrong < FREE) return 0;
  return Math.min(FIRST_PAUSE_S * 2 ** Math.min(wrong - FREE, 10), LONGEST_PAUSE_S);
}

// Names what is being guessed at without writing it down: an email or an
// internet address must not be readable in the database.
function keyFor(about, ...parts) {
  const digest = crypto
    .createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['attempt', about, ...parts.map(String)]))
    .digest('hex');
  return `${about}:${digest}`;
}

// Where a request comes from. A home is given a whole range of the long (IPv6)
// addresses, so the range counts as one place, as it does for the limits.
const placeOf = (req) => ipKeyGenerator(req.ip || '', 56);

// Counts one try. 0 when it may go ahead, otherwise the seconds left to wait.
async function take(key) {
  for (let round = 0; round < 5; round++) {
    const now = new Date();
    try {
      // Straight to the driver: the new values depend on the old ones, which
      // has to be worked out inside the one write.
      await Attempt.collection.findOneAndUpdate(
        { _id: key, until: { $not: { $gt: now } } },
        [
          {
            $set: {
              about: key.split(':')[0],
              wrong: { $add: [{ $cond: [{ $gt: ['$forgetAt', now] }, { $ifNull: ['$wrong', 0] }, 0] }, 1] },
            },
          },
          {
            $set: {
              until: {
                $cond: [
                  { $lt: ['$wrong', FREE] },
                  null,
                  {
                    $add: [
                      now,
                      {
                        $multiply: [
                          1000,
                          { $min: [LONGEST_PAUSE_S, { $multiply: [FIRST_PAUSE_S, { $pow: [2, { $min: [10, { $subtract: ['$wrong', FREE] }] }] }] }] },
                        ],
                      },
                    ],
                  },
                ],
              },
              forgetAt: new Date(now.getTime() + LONGEST_PAUSE_S * 1000 + FORGET_AFTER_MS),
            },
          },
        ],
        { upsert: true }
      );
      return 0;
    } catch (err) {
      // The row exists but did not match: either it is in a pause, or another
      // first try made it a moment ago, and then this one goes round again.
      if (err.code !== 11000) throw err;
      const row = await Attempt.findById(key).select('until').lean();
      const left = row?.until ? row.until.getTime() - Date.now() : 0;
      if (left > 0) return Math.ceil(left / 1000);
    }
  }
  return 1;
}

// It was right: nothing is held against them.
async function forgive(key) {
  await Attempt.deleteOne({ _id: key });
}

// It was right, but says nothing about the ones before it. For an invite code:
// anybody can make a good one of their own, and using it must not wipe out the
// wrong ones they tried in between.
async function giveBack(key) {
  await Attempt.updateOne({ _id: key, wrong: { $gt: 0 } }, { $inc: { wrong: -1 }, $set: { until: null } });
}

function tooSoon(res, seconds) {
  const minutes = Math.ceil(seconds / 60);
  res.set('Retry-After', String(seconds));
  return res.status(429).json({
    error: `Too many wrong tries. Try again in ${minutes} min.`,
    code: 'SLOW_DOWN',
    retryAfter: seconds,
  });
}

module.exports = { FREE, pauseFor, keyFor, placeOf, take, forgive, giveBack, tooSoon };
