// The arithmetic behind the plan form: one-tap times and reminders, and the
// "in 2 days" under the big day. Plans still store what they always did — a
// day, a start time or none, and an absolute reminder time — so nothing here
// is new to the server.

import { formatTime, weekdayShort } from '../i18n/dateFormat';

export const TIME_PRESETS = { morning: '09:00', evening: '19:00' };

// An all-day plan has no start; for reminding, it starts at nine.
const ALL_DAY_START = '09:00';
const HOUR = 60 * 60 * 1000;

function at(date, time) {
  return new Date(`${date}T${time || ALL_DAY_START}:00`);
}

export function shiftDay(date, n) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 'start' | 'hour' | 'day' -> the moment to ring.
export function reminderFor(date, startTime, preset) {
  if (preset === 'hour') return new Date(at(date, startTime).getTime() - HOUR);
  if (preset === 'day') return at(shiftDay(date, -1), startTime);
  return at(date, startTime);
}

// Which preset a saved reminder is, so editing a plan shows its chip lit.
export function reminderPresetOf(date, startTime, reminderAt) {
  const when = new Date(reminderAt).getTime();
  for (const preset of ['start', 'hour', 'day']) {
    if (reminderFor(date, startTime, preset).getTime() === when) return preset;
  }
  return 'custom';
}

// What a new plan rings with until someone picks: an all-day plan the morning
// of its day, a plan with a time an hour before it starts.
export function defaultReminderPreset(startTime) {
  return startTime ? 'hour' : 'start';
}

// What a new plan starts with: the reminder its time calls for, switched on
// only while that moment is still ahead. The server sends a reminder whose
// moment has passed at once, so a plan for this morning made in the evening
// would otherwise ping the whole household the second it is saved.
export function defaultReminder(date, startTime, now) {
  const preset = defaultReminderPreset(startTime);
  return { preset, enabled: reminderFor(date, startTime, preset) > now };
}

// The moment under each reminder choice, as short as it can be said: the time
// alone on the plan's own day, "pet 09:00" on another.
export function reminderShort(when, planDate, language) {
  const day = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
  return day === planDate ? formatTime(when) : `${weekdayShort(when, language)} ${formatTime(when)}`;
}

export function relativeDay(date, today) {
  const count = Math.round((new Date(`${date}T12:00:00`) - new Date(`${today}T12:00:00`)) / (24 * HOUR));
  if (count === 0) return { key: 'today', count };
  if (count === 1) return { key: 'tomorrow', count };
  if (count === -1) return { key: 'yesterday', count };
  return count > 0 ? { key: 'inDays', count } : { key: 'daysAgo', count: -count };
}
