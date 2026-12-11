// The home card's month, split by person: whoever is looking first, then the
// other members in the order they joined. "Yours" is what you entered —
// personal and shared alike — the same as "Moje" in Analiza, so the two never
// disagree. Only amounts in the card's currency count, as for the total.

function idOf(ref) {
  if (!ref) return '';
  return String(typeof ref === 'object' ? (ref._id ?? ref.id) : ref);
}

export function monthByPerson({ expenses, income, people, viewerId, currency }) {
  if (!people || people.length < 2) return [];
  const sumFor = (records, id) =>
    records.reduce((sum, r) => (r.currency === currency && idOf(r.owner) === id ? sum + (r.amount || 0) : sum), 0);
  const viewer = String(viewerId);
  const ordered = [...people.filter((p) => idOf(p) === viewer), ...people.filter((p) => idOf(p) !== viewer)];
  return ordered.map((p) => {
    const id = idOf(p);
    const spent = sumFor(expenses || [], id);
    const earned = sumFor(income || [], id);
    return { id, name: p.name, isViewer: id === viewer, spent, earned, left: earned - spent };
  });
}
