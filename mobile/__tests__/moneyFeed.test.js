import { buildFeed } from '../src/utils/moneyFeed';

const V = { _id: 'u1', name: 'Vladimir' };
const T = { _id: 'u2', name: 'Tijana' };
const LISTS = {
  expenses: [
    { _id: 'e1', category: 'Gorivo', description: 'NIS', amount: 3500, currency: 'RSD', date: '2026-09-30T08:00:00Z', owner: V },
    { _id: 'e2', category: 'Hrana', description: 'Maxi', amount: 4320, currency: 'RSD', date: '2026-09-30T09:00:00Z', owner: T },
    { _id: 'e3', category: 'Hrana', description: 'Lidl', amount: 900, currency: 'RSD', date: '2026-08-12T09:00:00Z', owner: T },
    { _id: 'e4', category: 'Put', amount: 40, currency: 'EUR', date: '2026-09-29T09:00:00Z', owner: V },
  ],
  income: [{ _id: 'i1', description: 'Plata', amount: 84000, currency: 'RSD', date: '2026-09-29T07:00:00Z', owner: V }],
  savings: [{ _id: 's1', type: 'personal', direction: 'deposit', amount: 5000, currency: 'RSD', date: '2026-09-29T10:00:00Z', owner: T }],
};
const base = { kind: 'all', currency: 'RSD', ownerName: null, from: '2026-09-01', to: '2026-09-30', query: '' };

test('all three kinds, grouped by day, newest day first', () => {
  const days = buildFeed(LISTS, base);
  expect(days.map((d) => d.date)).toEqual(['2026-09-30', '2026-09-29']);
  expect(days[1].data.map((r) => `${r.type}:${r.id}`).sort()).toEqual(['income:i1', 'savings:s1']);
});

test('a day\'s total is income less spending; savings moves money between pockets, not out', () => {
  const days = buildFeed(LISTS, base);
  expect(days[0].total).toBe(-7820);
  expect(days[1].total).toBe(84000);
});

test('each filter keeps its own kind', () => {
  expect(buildFeed(LISTS, { ...base, kind: 'savings' }).flatMap((d) => d.data).map((r) => r.id)).toEqual(['s1']);
  expect(buildFeed(LISTS, { ...base, kind: 'income' }).flatMap((d) => d.data).map((r) => r.id)).toEqual(['i1']);
  expect(buildFeed(LISTS, { ...base, kind: 'expense' }).flatMap((d) => d.data).map((r) => r.id).sort()).toEqual(['e1', 'e2']);
});

test('one person, one currency', () => {
  expect(buildFeed(LISTS, { ...base, ownerName: 'Tijana' }).flatMap((d) => d.data).map((r) => r.id).sort()).toEqual(['e2', 's1']);
  expect(buildFeed(LISTS, { ...base, currency: 'EUR' }).flatMap((d) => d.data).map((r) => r.id)).toEqual(['e4']);
});

test('a search looks through every month, not just the one shown', () => {
  expect(buildFeed(LISTS, { ...base, query: 'lidl' }).flatMap((d) => d.data).map((r) => r.id)).toEqual(['e3']);
});

test('an entry still waiting for a connection is listed but not yet summed', () => {
  const waiting = { _id: 'q1', category: 'Gorivo', amount: 100, currency: 'RSD', date: '2026-09-30', owner: V, pending: true };
  const [day] = buildFeed({ ...LISTS, expenses: [...LISTS.expenses, waiting] }, base);
  expect(day.data.map((r) => r.id)).toContain('q1');
  expect(day.total).toBe(-7820);
});
