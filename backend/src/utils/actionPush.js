const User = require('../models/User');
const Membership = require('../models/Membership');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
// Same allowlist as the in-app bell feed — money/planning entities only,
// no logins or category housekeeping.
const NOTIFIABLE_ENTITIES = ['expense', 'event', 'savings', 'income', 'wishlistItem'];
// Keep undelivered pushes queued by FCM for up to 4 weeks, so a phone that
// was offline gets everything the moment it reconnects (WhatsApp-style).
const PUSH_TTL_SECONDS = 2419200;
// List activity (adding items, checking them off) is batched: wait this long
// after the LAST action, then send one aggregated push instead of one per item.
const LIST_FLUSH_MS = 10 * 60 * 1000;

// One digest per person AND household: somebody in two households must not have
// what they did in one announced to the members of the other.
// "userId:householdId" -> { userId, userName, householdId, addedTitles: [], checkedTitles: [], uncheckedTitles: [], timer }
const pendingListActivity = new Map();

function formatAmount(amount, currency) {
  if (amount == null) return '';
  let formatted;
  try {
    formatted = Number(amount).toLocaleString('sr-RS');
  } catch (e) {
    formatted = String(amount);
  }
  return currency ? `${formatted} ${currency}` : formatted;
}

function itemsWord(n) {
  if (n === 1) return 'stavka';
  if (n >= 2 && n <= 4) return 'stavke';
  return 'stavki';
}

async function expoTransport(message) {
  await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
}

// Tests replace the transport to see what would have been sent; null puts
// the real one back.
let transport = expoTransport;
function setPushTransport(fn) {
  transport = fn || expoTransport;
}

// `data` rides along unseen: it is what the phone reads when the push is
// tapped, to open the record it is about ({ entityType, entityId(s),
// household, action }).
async function sendToPeople(userIds, title, body, data) {
  if (userIds.length === 0) return;
  const recipients = await User.find({
    _id: { $in: userIds },
    expoPushToken: { $nin: [null, ''] },
  }).select('expoPushToken');
  await Promise.all(
    recipients.map((r) =>
      transport({
        to: r.expoPushToken,
        title,
        body: body || undefined,
        data: data || undefined,
        sound: 'default',
        priority: 'high',
        ttl: PUSH_TTL_SECONDS,
      })
    )
  );
}

// Everybody in the household except the ones named, usually whoever did it.
async function sendToMembers(householdId, except, title, body, data) {
  // Scoped to the actor's household: without this filter, every household on
  // the server would receive every other household's activity.
  if (!householdId) return;
  // Members come from memberships, not from each account's own household
  // field: that field is only the first household an account had, so
  // activity in a second one (made later, or joined) used to reach nobody.
  const memberships = await Membership.find({ household: householdId, status: 'active' }).select('user');
  const skip = new Set(except.map(String));
  await sendToPeople(memberships.map((m) => String(m.user)).filter((id) => !skip.has(id)), title, body, data);
}

const sendToOthers = (userId, householdId, title, body, data) => sendToMembers(householdId, [userId], title, body, data);

function isPurchaseFlip(action, entityType, details) {
  return (
    entityType === 'wishlistItem' &&
    action === 'update' &&
    details &&
    details.before &&
    details.after &&
    details.before.purchased !== details.after.purchased
  );
}

// kind: 'added' | 'checked' | 'unchecked'
function queueListActivity({ userId, userName, householdId, kind, title, entityId }) {
  const key = `${userId}:${householdId}`;
  let pending = pendingListActivity.get(key);
  if (!pending) {
    pending = { userId, userName, householdId, addedTitles: [], checkedTitles: [], uncheckedTitles: [], entityIds: [], timer: null };
    pendingListActivity.set(key, pending);
  }
  if (entityId && !pending.entityIds.includes(String(entityId))) pending.entityIds.push(String(entityId));
  if (kind === 'added') pending.addedTitles.push(title || '?');
  else if (kind === 'checked') pending.checkedTitles.push(title || '?');
  else pending.uncheckedTitles.push(title || '?');

  if (pending.timer) clearTimeout(pending.timer);
  pending.timer = setTimeout(() => {
    flushListActivity(key).catch((err) => console.error('Failed to flush list push:', err.message));
  }, LIST_FLUSH_MS);
  // A pending digest must never be the reason the process stays alive: it is a
  // notification, not work worth delaying a shutdown for. Without this the
  // timer also outlives the database connection and fires against a closed
  // client.
  pending.timer.unref?.();
}

// Drop every pending digest without sending it. Called on shutdown, where the
// alternative is a timer firing after the database connection has gone.
function cancelPendingListActivity() {
  for (const pending of pendingListActivity.values()) {
    if (pending.timer) clearTimeout(pending.timer);
  }
  pendingListActivity.clear();
}

async function flushListActivity(key) {
  const pending = pendingListActivity.get(key);
  pendingListActivity.delete(key);
  if (!pending) return;

  const parts = [];
  if (pending.addedTitles.length > 0) {
    parts.push(`Dodato ${pending.addedTitles.length} ${itemsWord(pending.addedTitles.length)} na listu`);
  }
  if (pending.checkedTitles.length > 0) {
    parts.push(`Čekirano ${pending.checkedTitles.length} ${itemsWord(pending.checkedTitles.length)} ✓`);
  }
  if (pending.uncheckedTitles.length > 0) {
    parts.push(`Vraćeno ${pending.uncheckedTitles.length} ${itemsWord(pending.uncheckedTitles.length)}`);
  }
  if (parts.length === 0) return;

  const names = [...pending.addedTitles, ...pending.checkedTitles, ...pending.uncheckedTitles];
  const body = names.slice(0, 5).join(', ') + (names.length > 5 ? '…' : '');
  await sendToOthers(pending.userId, pending.householdId, `${pending.userName} · ${parts.join(' · ')}`, body, {
    entityType: 'wishlistItem',
    entityIds: pending.entityIds.slice(-20),
    household: String(pending.householdId),
    action: 'batch',
  });
}

// Serbian copy — both household accounts run the app in Serbian.
function buildMessage(action, entityType, details = {}) {
  const d = action === 'update' && details.after ? details.after : details;
  switch (entityType) {
    case 'expense': {
      const titles = { create: 'Novi trošak', update: 'Izmenjen trošak', delete: 'Obrisan trošak' };
      const parts = [formatAmount(d.amount, d.currency), d.category].filter(Boolean).join(' · ');
      return { title: titles[action], body: d.description ? `${parts} (${d.description})` : parts };
    }
    case 'event': {
      const titles = { create: 'Nova aktivnost', update: 'Izmenjena aktivnost', delete: 'Obrisana aktivnost' };
      return { title: titles[action], body: d.title || '' };
    }
    case 'savings': {
      const titles = { create: 'Nova štednja', update: 'Izmenjena štednja', delete: 'Obrisana štednja' };
      const direction = d.direction === 'withdrawal' ? 'Podizanje' : 'Ulog';
      const body = [`${direction}: ${formatAmount(d.amount, d.currency)}`, d.description].filter(Boolean).join(' · ');
      return { title: titles[action], body };
    }
    case 'income': {
      const titles = { create: 'Novi prihod', update: 'Izmenjen prihod', delete: 'Obrisan prihod' };
      const body = [formatAmount(d.amount, d.currency), d.description].filter(Boolean).join(' · ');
      return { title: titles[action], body };
    }
    case 'wishlistItem': {
      const titles = { create: 'Nova stavka na listi', update: 'Izmenjena stavka na listi', delete: 'Obrisana stavka sa liste' };
      const body = [d.title, d.folder].filter(Boolean).join(' · ');
      return { title: titles[action], body };
    }
    default:
      return null;
  }
}

// Mirror of the in-app bell feed as real phone notifications: whatever one
// household member does, the OTHER member's phone gets pinged. The actor
// never gets a push for their own action. Check-off toggles are debounced
// into one aggregated push; everything else goes out immediately.
async function pushActionToPartner({ userId, userName, householdId, action, entityType, entityId, details }) {
  if (!NOTIFIABLE_ENTITIES.includes(entityType)) return;
  if (!householdId) return;

  // List item adds and check-off toggles are batched into one digest push
  // (adding a whole shopping list must not fire one push per item).
  if (entityType === 'wishlistItem' && action === 'create') {
    queueListActivity({ userId, userName, householdId, kind: 'added', title: details?.title, entityId });
    return;
  }
  if (isPurchaseFlip(action, entityType, details)) {
    queueListActivity({
      userId,
      userName,
      householdId,
      kind: details.after.purchased ? 'checked' : 'unchecked',
      title: details.after.title,
      entityId,
    });
    return;
  }

  const message = buildMessage(action, entityType, details);
  if (!message || !message.title) return;
  await sendToOthers(userId, householdId, `${userName} · ${message.title}`, message.body, {
    entityType,
    entityId: entityId ? String(entityId) : null,
    household: String(householdId),
    action,
  });
}

// Sends every pending digest now instead of when its timer runs out.
async function flushPendingListActivity() {
  const keys = [...pendingListActivity.keys()];
  for (const key of keys) clearTimeout(pendingListActivity.get(key).timer);
  await Promise.all(keys.map(flushListActivity));
}

module.exports = { sendToPeople, sendToMembers, pushActionToPartner, cancelPendingListActivity, flushPendingListActivity, setPushTransport };
