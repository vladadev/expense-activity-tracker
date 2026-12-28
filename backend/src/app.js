// Must come before the routes: it patches Express's router so a rejected
// async handler becomes a normal 500 instead of a request that hangs.
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const { useLimits } = require('./middleware/limits');
const { Invalid, textQuery } = require('./utils/fields');
const { Sentry } = require('./config/sentry');

const authRoutes = require('./routes/auth');
const twoStepRoutes = require('./routes/twoStep');
const expenseRoutes = require('./routes/expenses');
const eventRoutes = require('./routes/events');
const statsRoutes = require('./routes/stats');
const pushTokenRoutes = require('./routes/pushToken');
const auditLogRoutes = require('./routes/auditLog');
const categoryRoutes = require('./routes/categories');
const savingsRoutes = require('./routes/savings');
const wishlistRoutes = require('./routes/wishlist');
const incomeRoutes = require('./routes/income');
const notificationRoutes = require('./routes/notifications');
const householdRoutes = require('./routes/households');

const app = express();

// Two machines stand in front of the server: Cloudflare, then Render. Measured
// on the live server on 25 December 2026. One too few, and everybody who comes
// through the same Cloudflare machine shares one limit; one too many, and a
// caller can write any address they like into the request.
app.set('trust proxy', 2);

app.use(helmet());
app.use(cors());
// Responses were going out as raw JSON. The list and history endpoints return
// the household's full set of items/expenses, which compresses by roughly 80%
// — on a phone connection that is the difference between a screen appearing
// and a screen arriving.
app.use(compression());
// Cap request bodies — nothing this API accepts is anywhere near this size,
// and an unbounded limit is a free memory-exhaustion vector.
app.use(express.json({ limit: '100kb' }));

app.get('/health', (req, res) => res.json({ ok: true }));

// Rate limits are real behaviour, but a test suite legitimately fires hundreds
// of requests in seconds and would trip them. Disabled only under NODE_ENV=test,
// except in the file that tests them.
if (process.env.NODE_ENV !== 'test' || process.env.LIMITS_IN_TESTS === 'on') {
  useLimits(app);
}
app.use('/api', textQuery);
app.use('/api/auth', authRoutes);
app.use('/api/auth/two-step', twoStepRoutes.own);
app.use('/api/auth/second-step', twoStepRoutes.signIn);
app.use('/api/expenses', expenseRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/push-token', pushTokenRoutes);
app.use('/api/audit-log', auditLogRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/savings', savingsRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/income', incomeRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/households', householdRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Sentry's own express handler, registered after all routes and before our
// error middleware. It attaches request context (route, method, headers) that
// a bare captureException call would miss. Filtered so only genuine server
// faults are reported — client mistakes like 400/413 are expected traffic and
// would bury the real problems.
Sentry.setupExpressErrorHandler(app, {
  shouldHandleError(error) {
    const status = error.status || error.statusCode || 500;
    return status >= 500;
  },
});

app.use((err, req, res, next) => {
  // Client-caused errors get an accurate status and a message the app can
  // show; anything else is logged server-side and reported generically so
  // internals (stack traces, driver errors) never reach the client.
  if (err instanceof Invalid) return res.status(err.status).json(err.body);
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request is too large.' });
  }
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Malformed request body.' });
  }
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid data submitted.' });
  }
  // Reporting is handled by setupExpressErrorHandler above; this only decides
  // what the client sees. Internals (stack traces, driver errors) never leak.
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
