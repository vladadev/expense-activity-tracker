// The arithmetic behind the plan form: one-tap times and reminders, and the
// "in 2 days" under the big day. Plans still store what they always did — a
// day, a start time or none, and an absolute reminder time — so nothing here
// is new to the server.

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

export function relativeDay(date, today) {
  const count = Math.round((new Date(`${date}T12:00:00`) - new Date(`${today}T12:00:00`)) / (24 * HOUR));
  if (count === 0) return { key: 'today', count };
  if (count === 1) return { key: 'tomorrow', count };
  if (count === -1) return { key: 'yesterday', count };
  return count > 0 ? { key: 'inDays', count } : { key: 'daysAgo', count: -count };
}
