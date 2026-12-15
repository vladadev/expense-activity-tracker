import {
  ACTIVITY_FILTERS,
  activityKind,
  filterActivity,
  countActivity,
  daySections,
  isOpenable,
  latestActivity,
  memberCard,
} from '../src/utils/activityFeed';

const log = (entityType, action = 'create', extra = {}) => ({
  _id: `${entityType}-${action}-${Math.random()}`,
  entityType,
  action,
  createdAt: '2026-12-15T10:00:00',
  ...extra,
});

describe('activityKind', () => {
  test('money, plans and lists by what the record is', () => {
    expect(activityKind(log('expense'))).toBe('money');
    expect(activityKind(log('income'))).toBe('money');
    expect(activityKind(log('savings'))).toBe('money');
    expect(activityKind(log('event'))).toBe('plan');
    expect(activityKind(log('wishlistItem'))).toBe('lists');
    expect(activityKind(log('wishlistCategory'))).toBe('lists');
  });

  test('signing in and out, and the phone registering for pushes, are the account', () => {
    expect(activityKind(log('auth', 'login'))).toBe('account');
    expect(activityKind(log('auth', 'update', { details: { change: 'password' } }))).toBe('account');
    expect(activityKind(log('pushToken', 'update'))).toBe('account');
  });

  test('a category goes where its scope belongs', () => {
    expect(activityKind(log('category', 'create', { details: { name: 'Gorivo', scope: 'expense' } }))).toBe('money');
    expect(activityKind(log('category', 'create', { details: { name: 'Sport', scope: 'event' } }))).toBe('plan');
    expect(activityKind(log('category', 'delete', { details: { name: 'Za stan', scope: 'wishlist' } }))).toBe('lists');
    expect(activityKind(log('category', 'create', { details: { name: 'Kuća', scope: 'todo' } }))).toBe('lists');
  });

  test('a renamed category carries no scope, so it is looked up by id', () => {
    const renamed = log('category', 'update', { entityId: 'c1', details: { before: 'Gorivo', after: 'Benzin' } });
    expect(activityKind(renamed, (id) => (id === 'c1' ? 'expense' : null))).toBe('money');
    expect(activityKind(renamed, () => null)).toBe('other');
    expect(activityKind(renamed)).toBe('other');
  });
});

describe('filterActivity and countActivity', () => {
  const logs = [
    log('expense'),
    log('auth', 'login'),
    log('event', 'update'),
    log('wishlistItem'),
    log('income'),
    log('pushToken'),
    log('category', 'update', { entityId: 'zz', details: { before: 'a', after: 'b' } }),
  ];

  test('"all" leaves out the account noise, and keeps what has no kind of its own', () => {
    expect(filterActivity(logs, 'all').map((l) => l.entityType)).toEqual(['expense', 'event', 'wishlistItem', 'income', 'category']);
  });

  test('each filter keeps its own kind, in the order given', () => {
    expect(filterActivity(logs, 'money').map((l) => l.entityType)).toEqual(['expense', 'income']);
    expect(filterActivity(logs, 'account').map((l) => l.entityType)).toEqual(['auth', 'pushToken']);
  });

  test('counts match what each filter would show', () => {
    expect(countActivity(logs)).toEqual({ all: 5, money: 2, plan: 1, lists: 1, account: 2 });
    for (const f of ACTIVITY_FILTERS) expect(filterActivity(logs, f)).toHaveLength(countActivity(logs)[f]);
  });

  test('nothing in, nothing out', () => {
    expect(filterActivity(undefined, 'all')).toEqual([]);
    expect(countActivity(null)).toEqual({ all: 0, money: 0, plan: 0, lists: 0, account: 0 });
  });
});

describe('daySections', () => {
  test('cuts newest-first entries into local days, newest day first', () => {
    const logs = [
      log('expense', 'create', { createdAt: '2026-12-15T21:00:00' }),
      log('expense', 'create', { createdAt: '2026-12-15T08:00:00' }),
      log('event', 'create', { createdAt: '2026-12-14T19:20:00' }),
      log('income', 'create', { createdAt: '2026-12-12T12:00:00' }),
    ];
    const sections = daySections(logs);
    expect(sections.map((s) => s.key)).toEqual(['2026-12-15', '2026-12-14', '2026-12-12']);
    expect(sections[0].data).toHaveLength(2);
    expect(sections[2].data[0].entityType).toBe('income');
  });
});

describe('isOpenable', () => {
  test('a record that still exists and has a screen of its own', () => {
    expect(isOpenable(log('expense', 'create', { entityId: 'e1' }))).toBe(true);
    expect(isOpenable(log('event', 'update', { entityId: 'e2' }))).toBe(true);
    expect(isOpenable(log('wishlistItem', 'create', { entityId: 'e3' }))).toBe(true);
  });

  test('deletions, the account and categories open nothing', () => {
    expect(isOpenable(log('expense', 'delete', { entityId: 'e1' }))).toBe(false);
    expect(isOpenable(log('auth', 'login', { entityId: 'u1' }))).toBe(false);
    expect(isOpenable(log('category', 'create', { entityId: 'c1' }))).toBe(false);
    expect(isOpenable(log('pushToken', 'create', { entityId: 'p1' }))).toBe(false);
  });

  test('needs an id to open', () => {
    expect(isOpenable({ entityType: 'expense', action: 'create' })).toBe(false);
  });
});

describe('latestActivity', () => {
  test('the newest entry that is not the account', () => {
    const logs = [log('auth', 'login'), log('pushToken'), log('expense', 'create', { userName: 'Tijana' }), log('event')];
    expect(latestActivity(logs).entityType).toBe('expense');
  });

  test('none when there is nothing but sign-ins', () => {
    expect(latestActivity([log('auth', 'login')])).toBeNull();
    expect(latestActivity(undefined)).toBeNull();
  });
});

describe('memberCard', () => {
  const household = {
    members: [
      { _id: 'u1', name: 'Vladimir', joinedAt: '2026-10-03T09:00:00.000Z' },
      { _id: 'u2', name: 'Tijana', joinedAt: '2026-10-04T18:00:00.000Z' },
    ],
  };

  test('the number is the order you joined in, and since when', () => {
    expect(memberCard(household, 'u2')).toEqual({ number: '0002', since: '2026-10-04T18:00:00.000Z' });
    expect(memberCard(household, 'u1').number).toBe('0001');
  });

  test('an id given as an object or number still matches', () => {
    expect(memberCard(household, { toString: () => 'u1' }).number).toBe('0001');
  });

  test('nothing to show until the household is known, or when you are not in it', () => {
    expect(memberCard(null, 'u1')).toBeNull();
    expect(memberCard(household, 'u9')).toBeNull();
  });
});
