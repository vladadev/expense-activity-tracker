import {
  groupNotifications,
  filterRows,
  sectionRows,
  notificationTarget,
  previousAmount,
} from '../src/utils/notificationFeed';

// A log as GET /notifications returns it.
let seq = 0;
function log(over = {}) {
  seq += 1;
  return {
    _id: `log${seq}`,
    user: 'tijana',
    userName: 'Tijana',
    action: 'create',
    entityType: 'expense',
    entityId: `rec${seq}`,
    details: { amount: 900, currency: 'RSD', category: 'Pokloni' },
    createdAt: '2026-12-13T21:26:00.000Z',
    read: false,
    ...over,
  };
}
const at = (hhmm, day = '13') => `2026-12-${day}T${hhmm}:00.000Z`;

describe('groupNotifications', () => {
  test('one person adding several of the same within minutes becomes one row, newest first', () => {
    const rows = groupNotifications([
      log({ createdAt: at('21:26') }),
      log({ createdAt: at('21:25') }),
      log({ createdAt: at('21:20') }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].logs).toHaveLength(3);
    expect(rows[0].createdAt).toBe(at('21:26'));
  });

  test('a gap longer than ten minutes, another person, or another kind starts a new row', () => {
    const rows = groupNotifications([
      log({ createdAt: at('21:26') }),
      log({ createdAt: at('21:05') }),
      log({ createdAt: at('21:04'), user: 'vladimir', userName: 'Vladimir' }),
      log({ createdAt: at('21:03'), entityType: 'income' }),
      log({ createdAt: at('21:02'), action: 'update' }),
    ]);
    expect(rows.map((r) => r.logs.length)).toEqual([1, 1, 1, 1, 1]);
  });

  test('edits and deletions stay on their own', () => {
    const rows = groupNotifications([
      log({ action: 'update', createdAt: at('21:26') }),
      log({ action: 'update', createdAt: at('21:25') }),
      log({ action: 'delete', createdAt: at('21:24') }),
      log({ action: 'delete', createdAt: at('21:23') }),
    ]);
    expect(rows).toHaveLength(4);
  });

  test('list items group only within the same list', () => {
    const rows = groupNotifications([
      log({ entityType: 'wishlistItem', details: { title: 'Mleko', folder: 'Namirnice' }, createdAt: at('19:02') }),
      log({ entityType: 'wishlistItem', details: { title: 'Jaja', folder: 'Namirnice' }, createdAt: at('19:01') }),
      log({ entityType: 'wishlistItem', details: { title: 'Tiganj', folder: 'Za stan' }, createdAt: at('19:00') }),
    ]);
    expect(rows.map((r) => r.logs.length)).toEqual([2, 1]);
  });

  test('a row is unread while any of its entries is', () => {
    const rows = groupNotifications([log({ read: true, createdAt: at('21:26') }), log({ read: false, createdAt: at('21:25') })]);
    expect(rows[0].read).toBe(false);
  });
});

describe('filterRows', () => {
  const rows = groupNotifications([
    log({ entityType: 'expense', createdAt: at('10:00') }),
    log({ entityType: 'income', createdAt: at('09:00') }),
    log({ entityType: 'savings', createdAt: at('08:00') }),
    log({ entityType: 'event', details: { title: 'Rođendan' }, createdAt: at('07:00') }),
    log({ entityType: 'wishlistItem', details: { title: 'Mleko' }, createdAt: at('06:00') }),
  ]);
  test.each([
    ['all', 5],
    ['money', 3],
    ['plan', 1],
    ['lists', 1],
  ])('%s keeps %i', (filter, n) => {
    expect(filterRows(rows, filter)).toHaveLength(n);
  });
});

describe('sectionRows', () => {
  test('unread first under "new", the rest by day, newest day first', () => {
    const rows = groupNotifications([
      log({ read: false, createdAt: at('21:26', '13') }),
      log({ read: true, entityType: 'income', createdAt: at('09:00', '13') }),
      log({ read: true, entityType: 'event', createdAt: at('10:00', '12') }),
    ]);
    const sections = sectionRows(rows);
    expect(sections.map((s) => s.key)).toEqual(['new', '2026-12-13', '2026-12-12']);
    expect(sections[0].data).toHaveLength(1);
  });
});

describe('notificationTarget', () => {
  test('a created or edited record is opened by its id', () => {
    expect(notificationTarget(log({ entityType: 'income', entityId: 'abc', action: 'update' }))).toEqual({
      entityType: 'income',
      ids: ['abc'],
    });
  });

  test('a deletion opens nothing', () => {
    expect(notificationTarget(log({ action: 'delete' }))).toBeNull();
  });

  test('a group opens the list of its items', () => {
    const [row] = groupNotifications([
      log({ entityType: 'wishlistItem', entityId: 'i1', details: { folder: 'N' }, createdAt: at('19:02') }),
      log({ entityType: 'wishlistItem', entityId: 'i2', details: { folder: 'N' }, createdAt: at('19:01') }),
    ]);
    expect(notificationTarget(row)).toEqual({ entityType: 'wishlistItem', ids: ['i1', 'i2'] });
  });

  test('push data opens the same way', () => {
    expect(notificationTarget({ entityType: 'wishlistItem', entityIds: ['a', 'b'], household: 'h', action: 'batch' })).toEqual({
      entityType: 'wishlistItem',
      ids: ['a', 'b'],
      household: 'h',
    });
    expect(notificationTarget({ entityType: 'event', entityId: 'e', household: 'h', action: 'reminder' })).toEqual({
      entityType: 'event',
      ids: ['e'],
      household: 'h',
    });
  });
});

test('a warning about two-step sign-in opens without being about any record', () => {
  expect(notificationTarget({ entityType: 'twoStep', action: 'lost' })).toEqual({ entityType: 'twoStep', ids: [] });
});

describe('previousAmount', () => {
  test('an edit that changed the amount says what it was', () => {
    expect(previousAmount(log({ action: 'update', details: { before: { amount: 500 }, after: { amount: 400 } } }))).toBe(500);
  });
  test('otherwise nothing', () => {
    expect(previousAmount(log({ action: 'update', details: { before: { amount: 400 }, after: { amount: 400 } } }))).toBeNull();
    expect(previousAmount(log())).toBeNull();
  });
});
