import { translations } from '../src/i18n/translations';
import { pluralForm } from '../src/i18n/plural';
import { canRetry, describeEntry, pendingRecords, withPending, stripState, whenLabel, whyKey } from '../src/utils/queuedEntry';

const t = (key, params) => {
  const form = params?.count != null ? pluralForm(params.count, 'sr') : 'other';
  let s = (form !== 'other' && translations.sr[`${key}_${form}`]) || translations.sr[key] || key;
  for (const [k, v] of Object.entries(params || {})) s = s.replace(`{${k}}`, v);
  return s;
};
const entry = (method, url, data) => ({ id: 'q1', method, url, data: JSON.stringify(data ?? null), household: 'h1', state: 'waiting' });
const said = (...args) => describeEntry(entry(...args), t);

describe('an entry in plain words', () => {
  test('money that was entered shows as it does on Money', () => {
    expect(said('post', '/expenses', { amount: 3480, currency: 'RSD', category: 'Gorivo' }))
      .toEqual({ icon: 'fuel', title: 'Gorivo', amount: 3480, currency: 'RSD', sign: '−' });
    expect(said('post', '/expenses', { amount: 5, currency: 'EUR', category: 'Trafika' }).icon).toBe('receipt');
    expect(said('post', '/income', { amount: 90, currency: 'RSD', description: 'Plata' })).toMatchObject({ title: 'Plata', sign: '+', amount: 90 });
    expect(said('post', '/income', { amount: 90, currency: 'RSD', description: '' }).title).toBe('Prihod');
    expect(said('post', '/savings', { amount: 5000, currency: 'RSD', direction: 'deposit' })).toMatchObject({ icon: 'jar', title: 'Uplata u kasicu', sign: '+' });
    expect(said('post', '/savings', { amount: 10, currency: 'RSD', direction: 'withdrawal' })).toMatchObject({ title: 'Podizanje iz kasice', sign: '−' });
  });

  test('a change says it is a change, and of what', () => {
    expect(said('put', '/events/9', { title: 'Zubar' })).toMatchObject({ icon: 'calendar', title: 'Izmena plana „Zubar”', amount: null });
    expect(said('put', '/expenses/9', { amount: 7, currency: 'RSD', category: 'Gorivo' })).toMatchObject({ title: 'Izmena troška „Gorivo”', amount: 7 });
    expect(said('put', '/wishlist/items/9', { purchased: true }).title).toBe('Izmena stavke na listi');
    expect(said('put', '/categories/9', { name: 'Vrt' }).title).toBe('Izmena kategorije ili liste „Vrt”');
  });

  test('a deletion only knows what kind of thing it deletes', () => {
    expect(said('delete', '/expenses/9')).toEqual({ icon: 'trash', title: 'Brisanje troška', amount: null, currency: undefined, sign: '' });
    expect(said('delete', '/wishlist/items/9').title).toBe('Brisanje stavke sa liste');
  });

  test('a new order, and a new list or category', () => {
    expect(said('put', '/wishlist/items/reorder', { ids: ['1'] })).toMatchObject({ icon: 'sort', title: 'Redosled na listi' });
    expect(said('put', '/categories/reorder', { ids: ['1'] }).title).toBe('Redosled kategorija ili lista');
    expect(said('put', '/events/reorder', { ids: ['1'] }).title).toBe('Redosled planova');
    expect(said('post', '/wishlist/items', { title: 'Metla' }).title).toBe('Metla');
    expect(said('post', '/categories', { name: 'Vrt', scope: 'expense' }).title).toBe('Nova kategorija „Vrt”');
    expect(said('post', '/categories', { name: 'Za stan', scope: 'todo' }).title).toBe('Nova lista „Za stan”');
  });

  test('something unreadable still has a name', () => {
    expect(describeEntry({ method: 'post', url: '/expenses', data: '{oops' }, t).title).toBe('Trošak');
    expect(describeEntry({ method: 'put', url: '/events/1', data: null }, t).title).toBe('Izmena plana');
  });
});

describe('why it was not saved', () => {
  test.each([
    [{ reason: 'expired', status: null }, 'unsent.why.expired', true],
    [{ status: 403 }, 'unsent.why.forbidden', true],
    [{ status: 404, method: 'put' }, 'unsent.why.gone', false],
    [{ status: 404, method: 'post' }, 'unsent.why.refused', true],
    [{ status: 409 }, 'unsent.why.refused', true],
    [{ status: 422 }, 'unsent.why.refused', false],
    [{ status: 400 }, 'unsent.why.refused', true],
    [{ status: 400, why: 'long', max: 500 }, 'invalid.long', true],
  ])('%o', (e, key, again) => {
    expect(whyKey(e)).toBe(key);
    expect(canRetry(e)).toBe(again);
    expect(translations.sr[key]).toBeTruthy();
    expect(translations.en[key]).toBeTruthy();
  });
});

describe('the strip', () => {
  const words = (q) => {
    const s = stripState({ count: 0, refused: [], unconfirmed: [], ...q });
    return s && [s.tone, t(s.title, { count: s.count }), t(s.sub, { count: s.subCount })];
  };
  test('nothing to say, no strip', () => expect(words({})).toBeNull());
  test('waiting', () => {
    expect(words({ count: 3 })).toEqual(['wait', '3 unosa čekaju vezu', 'Poslaće se sami.']);
    expect(words({ count: 1 })).toEqual(['wait', '1 unos čeka vezu', 'Poslaće se sam.']);
    expect(words({ count: 5 })[1]).toBe('5 unosa čeka vezu');
  });
  test('what needs the person comes first', () => {
    expect(words({ count: 2, refused: [1], unconfirmed: [1] })).toEqual(['refused', '1 unos nije sačuvan', 'Još 2 čekaju vezu.']);
    expect(words({ refused: [1, 2] })).toEqual(['refused', '2 unosa nisu sačuvana', 'Pogledaj zašto.']);
    expect(words({ count: 4, unconfirmed: [1, 2] })).toEqual(['ask', 'Za 2 unosa ne znamo kuda idu', 'Izaberi domaćinstvo.']);
  });
});

test('when it was entered', () => {
  const now = new Date(2026, 11, 24, 12, 0);
  const at = (...d) => whenLabel(new Date(...d).getTime(), t, 'sr', now);
  expect(at(2026, 11, 24, 9, 15)).toBe('danas 09:15');
  expect(at(2026, 11, 23, 18, 20)).toBe('juče 18:20');
  expect(at(2026, 11, 16, 18, 20)).toBe('16. decembar, 18:20');
});

test('what waits is shown on Money, only for the household on screen', () => {
  const user = { id: 'u1', name: 'Ana' };
  const members = [{ _id: 'u1', name: 'Ana' }, { _id: 'u2', name: 'Bojan' }];
  const pending = [
    { ...entry('post', '/expenses', { amount: 1, currency: 'RSD', category: 'Gorivo', date: '2026-12-24' }), id: 'a' },
    { ...entry('post', '/expenses', { amount: 2, currency: 'RSD', category: 'Gorivo', date: '2026-12-24' }), id: 'b', household: 'h2' },
    { ...entry('put', '/expenses/9', { amount: 3 }), id: 'c' },
    { ...entry('post', '/savings', { amount: 4, currency: 'RSD', type: 'personal', owner: 'u2', direction: 'deposit', date: '2026-12-24' }), id: 'd' },
    { id: 'e', method: 'post', url: '/income', data: '{oops', household: 'h1' },
  ];
  const got = pendingRecords(pending, { household: 'h1', user, members });
  expect(got.expenses).toEqual([expect.objectContaining({ _id: 'a', amount: 1, pending: true, owner: { _id: 'u1', name: 'Ana' } })]);
  expect(got.savings).toEqual([expect.objectContaining({ _id: 'd', pending: true, owner: { _id: 'u2', name: 'Bojan' } })]);
  expect(got.income).toEqual([]);
});

describe('a record already on the server, with a change to it still waiting', () => {
  const ctx = { household: 'h1', user: { id: 'u1', name: 'Ana' }, members: [] };
  const lists = { expenses: [{ _id: 'e1', amount: 5 }, { _id: 'e2', amount: 6 }, { _id: 'e3', amount: 7 }], income: null, savings: [] };
  const wait = (method, url, household = 'h1') => ({ id: `q-${method}-${url}`, method, url, data: '{"amount":9}', household });

  test('says so, and keeps the figures the server has', () => {
    const got = withPending(lists, [wait('put', '/expenses/e1'), wait('delete', '/expenses/e2')], ctx);
    expect(got.expenses).toEqual([{ _id: 'e1', amount: 5, waits: 'change' }, { _id: 'e2', amount: 6, waits: 'delete' }, { _id: 'e3', amount: 7 }]);
  });

  test('a deletion after a change is a deletion', () => {
    const got = withPending(lists, [wait('delete', '/expenses/e1'), wait('put', '/expenses/e1')], ctx);
    expect(got.expenses[0].waits).toBe('delete');
  });

  test('another household, and a new order, mark nothing', () => {
    expect(withPending(lists, [wait('delete', '/expenses/e1', 'h2'), wait('put', '/categories/reorder')], ctx).expenses).toEqual(lists.expenses);
  });

  test('new entries are added, and a list not read yet stays unread', () => {
    const got = withPending(lists, [{ id: 'n', method: 'post', url: '/expenses', data: '{"amount":1}', household: 'h1' }, wait('delete', '/income/i1')], ctx);
    expect(got.expenses).toHaveLength(4);
    expect(got.expenses[3]).toMatchObject({ _id: 'n', pending: true });
    expect(got.income).toBeNull();
  });
});
