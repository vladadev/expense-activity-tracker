import { openNotificationTarget } from '../src/utils/openNotification';

function deps(over = {}) {
  const calls = { navigate: [], toast: [], switchTo: [] };
  const records = over.records || {};
  return {
    calls,
    get: async (path) => {
      if (over.offline) throw new Error('Network Error');
      if (records[path]) return { data: records[path] };
      const err = new Error('Not found');
      err.response = { status: 404 };
      throw err;
    },
    navigate: (name, params) => calls.navigate.push([name, params]),
    toast: (message) => calls.toast.push(message),
    switchTo: async (id) => calls.switchTo.push(id),
    t: (key, vars) => (vars ? `${key}:${Object.values(vars).join(',')}` : key),
    households: [
      { id: 'h1', name: 'Vladimir & Tijana' },
      { id: 'h2', name: 'Test' },
    ],
    activeId: 'h1',
    findList: () => null,
    ...over,
  };
}

const into = (tab, screen, params) => ['Tabs', { screen: tab, params: { screen, initial: false, params } }];

test('an expense opens its form in Money, on its day', async () => {
  const expense = { _id: 'e1', date: '2026-12-13T00:00:00.000Z', amount: 900 };
  const d = deps({ records: { '/expenses/e1': { expense } } });
  expect(await openNotificationTarget({ entityType: 'expense', ids: ['e1'] }, d)).toBe('opened');
  expect(d.calls.navigate).toEqual([into('Finances', 'ExpenseForm', { date: '2026-12-13', expense })]);
});

test('income opens its form, savings the jar it went into', async () => {
  const entry = { _id: 's1', type: 'personal', owner: { _id: 'u7' }, currency: 'RSD' };
  const d = deps({ records: { '/income/i1': { entry: { _id: 'i1' } }, '/savings/s1': { entry } } });
  await openNotificationTarget({ entityType: 'income', ids: ['i1'] }, d);
  await openNotificationTarget({ entityType: 'savings', ids: ['s1'] }, d);
  expect(d.calls.navigate).toEqual([
    into('Finances', 'IncomeForm', { entry: { _id: 'i1' } }),
    into('Finances', 'Jar', { key: 'p:u7', currency: 'RSD' }),
  ]);
});

test('a plan opens in the calendar', async () => {
  const d = deps({ records: { '/events/v1': { event: { _id: 'v1', date: '2026-12-20T00:00:00.000Z' } } } });
  await openNotificationTarget({ entityType: 'event', ids: ['v1'] }, d);
  expect(d.calls.navigate).toEqual([into('Calendar', 'EventForm', { date: '2026-12-20', eventId: 'v1' })]);
});

test('list items open their list with the ones still there lit', async () => {
  const list = { _id: 'L', name: 'Namirnice' };
  const d = deps({
    records: { '/wishlist/items/a': { item: { _id: 'a', category: 'S' } }, '/wishlist/items/c': { item: { _id: 'c', category: 'S' } } },
    findList: (categoryId) => (categoryId === 'S' ? { list, sectionId: 'S' } : null),
  });
  expect(await openNotificationTarget({ entityType: 'wishlistItem', ids: ['a', 'b', 'c'] }, d)).toBe('opened');
  expect(d.calls.navigate).toEqual([into('Wishlist', 'WishlistFolder', { folder: list, sectionId: 'S', highlight: ['a', 'c'] })]);
});

test('a record deleted since says so instead of doing nothing', async () => {
  const d = deps();
  expect(await openNotificationTarget({ entityType: 'expense', ids: ['gone'] }, d)).toBe('gone');
  expect(d.calls.toast).toEqual(['notif.gone.expense']);
  expect(d.calls.navigate).toEqual([]);
});

test('no connection is not mistaken for deleted', async () => {
  const d = deps({ offline: true });
  expect(await openNotificationTarget({ entityType: 'income', ids: ['i1'] }, d)).toBe('offline');
  expect(d.calls.toast).toEqual(['notif.offline']);
});

test('a push from another household switches to it first, and says so', async () => {
  const d = deps({ records: { '/income/i1': { entry: { _id: 'i1' } } } });
  await openNotificationTarget({ entityType: 'income', ids: ['i1'], household: 'h2' }, d);
  expect(d.calls.switchTo).toEqual(['h2']);
  expect(d.calls.toast).toEqual(['notif.switched:Test']);
  expect(d.calls.navigate).toHaveLength(1);
});

test('a household no longer yours opens nothing', async () => {
  const d = deps();
  expect(await openNotificationTarget({ entityType: 'income', ids: ['i1'], household: 'h9' }, d)).toBe('not-member');
  expect(d.calls.toast).toEqual(['notif.notMember']);
  expect(d.calls.switchTo).toEqual([]);
});

test('a warning about two-step sign-in opens where it can be kept on', async () => {
  const d = deps();
  expect(await openNotificationTarget({ entityType: 'twoStep', ids: [] }, d)).toBe('opened');
  expect(d.calls.navigate).toEqual([['Settings', { screen: 'TwoStep', initial: false }]]);
});

test('nothing to open does nothing', async () => {
  const d = deps();
  expect(await openNotificationTarget(null, d)).toBe('nothing');
  expect(d.calls.toast).toEqual([]);
});
