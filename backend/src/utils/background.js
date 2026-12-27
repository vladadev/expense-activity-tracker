// Work that goes on after the answer has been sent: looking up who a mail is
// for, and mailing it. Waiting for it would tell, by how long it takes, what
// the answer itself does not.
//
// Nobody is there to see it fail, so a failure is written down.
const { Sentry } = require('../config/sentry');

const running = new Set();

function inBackground(what, work) {
  const job = (async () => work())()
    .catch((err) => {
      console.error(`${what} failed:`, err.message);
      Sentry.captureException(err);
    })
    .finally(() => running.delete(job));
  running.add(job);
}

// When everything started so far is done. For the tests.
async function settled() {
  while (running.size) await Promise.all(running);
}

module.exports = { inBackground, settled };
