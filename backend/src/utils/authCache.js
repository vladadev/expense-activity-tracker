// Who the caller is and which household they may act in, remembered for a
// minute.
//
// Every request used to ask the database both questions, one after the other,
// before doing any work of its own: two round trips to Atlas, then the real
// query. A screen opening fires three or four requests at once, and each of
// them asked again for the same two answers.
//
// What makes this safe is not the minute. It is that ANY write to a user or a
// membership empties the whole cache — see `forgetOnWrite`, attached to both
// models, so a route added next year that changes memberships cannot forget
// to do it. Leaving a household therefore revokes access on the very next
// request, as it always did.
//
// The limit of that: it holds within one server process. Render runs one. If
// the service is ever scaled to several instances, a change made through one
// reaches the others only when their copy expires — up to TTL_MS later.

const TTL_MS = 60 * 1000;
// A ceiling, not a working size: a household app has a handful of entries.
// Reaching it means something is asking about far more users than exist, and
// starting over is cheaper than working out which entry to drop.
const MAX_ENTRIES = 5000;

const entries = new Map();
// Moves on every write. A lookup that was on its way to the database when a
// write happened may carry the answer from before it, so it is returned to
// its caller but not kept.
let generation = 0;

function read(key) {
  const hit = entries.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > TTL_MS) {
    entries.delete(key);
    return undefined;
  }
  return hit;
}

// `load` runs only on a miss. A null answer — no such user, no such
// membership — is not kept unless asked for: those requests fail anyway, and
// keeping them would only make a mistake in the invalidation matter more.
async function remember(key, load, { keepEmpty = false } = {}) {
  const hit = read(key);
  if (hit) return hit.value;

  const startedIn = generation;
  const value = await load();
  if (generation === startedIn && (value != null || keepEmpty)) {
    if (entries.size >= MAX_ENTRIES) entries.clear();
    entries.set(key, { at: Date.now(), value });
  }
  return value;
}

function forgetAll() {
  entries.clear();
  generation += 1;
}

// Every way Mongoose can write a document, as document, query or model
// middleware. Emptied both before and after: before, so a lookup that starts
// while the write is in flight is not kept; after, so one that read the old
// value just before the write landed is dropped.
const WRITES = [
  'save',
  'insertMany',
  'bulkWrite',
  'updateOne',
  'updateMany',
  'replaceOne',
  'findOneAndUpdate',
  'findOneAndReplace',
  'findOneAndDelete',
  'deleteOne',
  'deleteMany',
];

function forgetOnWrite(schema) {
  for (const op of WRITES) {
    // updateOne and deleteOne exist both on a query and on a document. The
    // options argument has to be left out entirely, not passed as undefined:
    // Mongoose would take undefined for the function and refuse to start.
    const head = op === 'updateOne' || op === 'deleteOne' ? [op, { document: true, query: true }] : [op];
    // No `next` parameter: Mongoose runs a hook that declares none as
    // synchronous and moves on when it returns.
    schema.pre(...head, function forgetBefore() {
      forgetAll();
    });
    schema.post(...head, function forgetAfter() {
      forgetAll();
    });
  }
}

function size() {
  return entries.size;
}

module.exports = { remember, forgetAll, forgetOnWrite, size, TTL_MS };
