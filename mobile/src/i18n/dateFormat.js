// Hermes (React Native's JS engine) often lacks full ICU locale data, so
// toLocaleDateString('sr-RS', ...) silently falls back to English on-device
// even though it works fine in a browser/dev environment. Format manually
// instead of trusting Intl for locales outside en-US.
const DAY_NAMES = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  sr: ['Nedelja', 'Ponedeljak', 'Utorak', 'Sreda', 'Četvrtak', 'Petak', 'Subota'],
};

const MONTH_NAMES = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  sr: ['januar', 'februar', 'mart', 'april', 'maj', 'jun', 'jul', 'avgust', 'septembar', 'oktobar', 'novembar', 'decembar'],
};

// e.g. "Wednesday, July 1, 2026" (en) / "Sreda, 1. jul 2026." (sr)
export function formatLongDate(dateString, language) {
  const d = new Date(dateString + 'T00:00:00');
  const day = DAY_NAMES[language]?.[d.getDay()] ?? DAY_NAMES.en[d.getDay()];
  const month = MONTH_NAMES[language]?.[d.getMonth()] ?? MONTH_NAMES.en[d.getMonth()];
  const date = d.getDate();
  const year = d.getFullYear();

  if (language === 'sr') {
    return `${day}, ${date}. ${month} ${year}.`;
  }
  return `${day}, ${month} ${date}, ${year}`;
}

const DAY_SHORT = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  sr: ['ned', 'pon', 'uto', 'sre', 'čet', 'pet', 'sub'],
};

// Compact day grouping header, e.g. "Wed, July 1" (en) / "sre, 1. jul" (sr).
// The year is appended only when it is not the current one — search results
// span years, a single month's list never does.
export function formatDayHeader(dateString, language) {
  const d = new Date(dateString + 'T00:00:00');
  const day = DAY_SHORT[language]?.[d.getDay()] ?? DAY_SHORT.en[d.getDay()];
  const month = MONTH_NAMES[language]?.[d.getMonth()] ?? MONTH_NAMES.en[d.getMonth()];
  const sameYear = d.getFullYear() === new Date().getFullYear();
  if (language === 'sr') {
    return `${day}, ${d.getDate()}. ${month}${sameYear ? '' : ` ${d.getFullYear()}.`}`;
  }
  return `${day}, ${month} ${d.getDate()}${sameYear ? '' : `, ${d.getFullYear()}`}`;
}

// e.g. "July 2026" (en) / "Jul 2026." (sr) — used for month navigation headings.
export function formatMonthYear(date, language) {
  const month = MONTH_NAMES[language]?.[date.getMonth()] ?? MONTH_NAMES.en[date.getMonth()];
  const year = date.getFullYear();
  return language === 'sr' ? `${month} ${year}.` : `${month} ${year}`;
}

// e.g. "19:00" — used where the date is already implied by context (a day's
// activity list) and only the time-of-day is useful.
export function formatTime(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

// e.g. "Jul 1, 14:30" (en) / "1. jul, 14:30" (sr) — used for shorter timestamps
export function formatShortDateTime(date, language) {
  const month = MONTH_NAMES[language]?.[date.getMonth()] ?? MONTH_NAMES.en[date.getMonth()];
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (language === 'sr') {
    return `${date.getDate()}. ${month}, ${hours}:${minutes}`;
  }
  return `${month} ${date.getDate()}, ${hours}:${minutes}`;
}

// The weekday alone, in lower case as it sits mid-sentence: "subota", "saturday".
export function weekdayName(dateString, language) {
  const d = new Date(dateString + 'T00:00:00');
  return (DAY_NAMES[language]?.[d.getDay()] ?? DAY_NAMES.en[d.getDay()]).toLowerCase();
}

// "u sredu", "on Wednesday". Serbian changes the ending there.
const ON_DAY_SR = ['nedelju', 'ponedeljak', 'utorak', 'sredu', 'četvrtak', 'petak', 'subotu'];

export function onWeekday(date, language) {
  return language === 'sr' ? `u ${ON_DAY_SR[date.getDay()]}` : `on ${DAY_NAMES.en[date.getDay()]}`;
}

// The short weekday of a moment: "pet", "Fri".
export function weekdayShort(date, language) {
  return DAY_SHORT[language]?.[date.getDay()] ?? DAY_SHORT.en[date.getDay()];
}

// The month's name alone, as it appears inside a sentence: "decembar", "December".
export function monthName(monthIndex, language) {
  return MONTH_NAMES[language]?.[monthIndex] ?? MONTH_NAMES.en[monthIndex];
}

// The line a receipt prints under its title: "sre 09.12.2026. · 05:42" (sr),
// "Wed Dec 9, 2026 · 05:42" (en). The time only when it is being written now
// for today, which is the only case in which the time means anything.
export function formatReceiptStamp(dateString, language, now = null) {
  const d = new Date(dateString + 'T00:00:00');
  const day = DAY_SHORT[language]?.[d.getDay()] ?? DAY_SHORT.en[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const date =
    language === 'sr'
      ? `${day} ${dd}.${mm}.${d.getFullYear()}.`
      : `${day} ${MONTH_NAMES.en[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
  if (!now) return date;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return today === dateString ? `${date} · ${formatTime(now)}` : date;
}

// The month as it reads after a day: "do 10. novembra", "November 10". Serbian
// takes the genitive there, which the plain names above do not carry.
const MONTH_GENITIVE_SR = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra'];

export function monthNameAfterDay(monthIndex, language) {
  return language === 'sr' ? MONTH_GENITIVE_SR[monthIndex] : MONTH_NAMES.en[monthIndex];
}
