const cron = require('node-cron');
const Event = require('../models/Event');
const WishlistItem = require('../models/WishlistItem');
const User = require('../models/User');
const Membership = require('../models/Membership');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
// Keep undelivered reminders queued by FCM for up to 4 weeks so a phone that
// was offline still gets them once it reconnects.
const PUSH_TTL_SECONDS = 2419200;

// `data` is what the phone reads when the reminder is tapped, to open the
// plan or task it is about.
async function sendExpoPush(token, title, body, data) {
  await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: token,
      title,
      body,
      data,
      sound: 'default',
      priority: 'high',
      ttl: PUSH_TTL_SECONDS,
    }),
  });
}

// Runs every minute, checks for due reminders that haven't been sent yet.
async function checkReminders({ send = sendExpoPush } = {}) {
  const now = new Date();
  const dueFilter = { reminderEnabled: true, reminderSent: false, reminderAt: { $lte: now } };
  const [dueEvents, dueTasks] = await Promise.all([
    Event.find(dueFilter),
    WishlistItem.find({ ...dueFilter, purchased: false }),
  ]);

  const due = [
    ...dueEvents.map((doc) => ({ doc, kind: 'event', title: doc.title, body: doc.notes || 'Podsetnik' })),
    // A task's reminder is only useful while it's still open; checked-off
    // items are excluded by the query above.
    ...dueTasks.map((doc) => ({ doc, kind: 'wishlistItem', title: `📋 ${doc.title}`, body: doc.notes || 'Podsetnik za zadatak' })),
  ];
  if (due.length === 0) return;

  // Tokens grouped BY HOUSEHOLD. Reminders are shared within a household, but
  // must never cross between them — sending to every registered device would
  // push one couple's plans onto a stranger's phone.
  const householdIds = [...new Set(due.map(({ doc }) => String(doc.household)).filter(Boolean))];
  //
  // Members come from memberships, not from the user's own household field:
  // that field is only the first household an account had, so a task in a
  // second one (made later, or joined) used to reach nobody.
  const memberships = await Membership.find({ household: { $in: householdIds }, status: 'active' }).select('user household');
  const users = await User.find({
    _id: { $in: [...new Set(memberships.map((m) => String(m.user)))] },
    expoPushToken: { $nin: [null, ''] },
  }).select('expoPushToken');
  const tokenOf = new Map(users.map((u) => [String(u._id), u.expoPushToken]));

  const tokensByHousehold = {};
  for (const m of memberships) {
    const token = tokenOf.get(String(m.user));
    if (!token) continue;
    const key = String(m.household);
    if (!tokensByHousehold[key]) tokensByHousehold[key] = [];
    if (!tokensByHousehold[key].includes(token)) tokensByHousehold[key].push(token);
  }

  for (const { doc, kind, title, body } of due) {
    const data = { entityType: kind, entityId: String(doc._id), household: String(doc.household), action: 'reminder' };
    const tokens = tokensByHousehold[String(doc.household)] || [];
    if (tokens.length === 0) {
      // Nobody in that household has a push token yet — leave reminderSent
      // false so it's retried automatically once a device registers, instead
      // of silently marking a reminder "sent" that was never delivered.
      console.log(`Skipping reminder for ${doc._id} — no registered push tokens in its household`);
      continue;
    }
    let delivered = 0;
    for (const token of tokens) {
      try {
        await send(token, title, body, data);
        delivered++;
      } catch (err) {
        console.error(`Failed to send push for ${doc._id}:`, err.message);
      }
    }
    if (delivered === 0) continue;
    doc.reminderSent = true;
    await doc.save();
  }
}

function startReminderCron() {
  cron.schedule('* * * * *', () => {
    checkReminders().catch((err) => console.error('Reminder check failed:', err));
  });
  console.log('Reminder cron job started (runs every minute)');
}

module.exports = { startReminderCron, checkReminders };
