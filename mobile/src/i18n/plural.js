// Which plural form a count takes, by language.
//
// Serbian has three: 1, 21, 31 take one ("1 stavka"); 2–4, 22–24 take few
// ("3 stavke"); the rest, including 11–14, take other ("5 stavki"). English
// has two. A translation key opts in by having `_one` / `_few` variants beside
// it; the plain key is the `other` form, so a key without variants is unchanged.
//
// Hand-rolled for the same reason as the dates: Hermes has no full ICU, so
// Intl.PluralRules cannot be relied on.

export function pluralForm(count, language) {
  const n = Math.abs(Math.trunc(Number(count)));
  if (language === 'sr') {
    const last = n % 10;
    const lastTwo = n % 100;
    if (last === 1 && lastTwo !== 11) return 'one';
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'few';
    return 'other';
  }
  return n === 1 ? 'one' : 'other';
}
