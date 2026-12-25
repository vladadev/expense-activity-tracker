import { act, create } from 'react-test-renderer';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OfflineQueueProvider, useOfflineQueue, useOnQueueFlushed } from '../src/context/OfflineQueueContext';
import { setActiveHouseholdId } from '../src/api/activeHousehold';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));
let mockUser;
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

const DAY = 24 * 60 * 60 * 1000;
const ANA = { id: 'ana' };
const BOJAN = { id: 'bojan' };

// What the server says to each request, and everything that reached it.
let answer;
let sent;
const silence = () => null;
const ok = () => ({ status: 201, data: {} });

let queue;
const flushed = jest.fn();
function Probe() {
  queue = useOfflineQueue();
  useOnQueueFlushed(flushed);
  return null;
}

const settle = () => act(async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); });

// Opens the app as somebody; returns how to close it, as signing out does.
async function open(user) {
  mockUser = user;
  let tree;
  await act(async () => { tree = create(<OfflineQueueProvider><Probe /></OfflineQueueProvider>); });
  await settle();
  return async () => { act(() => tree.unmount()); await settle(); };
}

async function save(body, { method = 'post', url = '/expenses' } = {}) {
  let result;
  await act(async () => { result = await client.request({ method, url, data: body }).catch((err) => err); });
  await settle();
  return result;
}
const flush = async () => { await act(async () => { await queue.flush(); }); await settle(); };
const wait = async (ms) => { await act(async () => { jest.advanceTimersByTime(ms); }); await settle(); };
const onDisk = async () => JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()));

let close;
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  await AsyncStorage.clear();
  flushed.mockReset();
  answer = silence;
  sent = [];
  setActiveHouseholdId('home');
  client.defaults.adapter = async (config) => {
    const request = {
      method: config.method,
      url: config.url,
      body: config.data ? JSON.parse(config.data) : null,
      household: config.headers['X-Household-Id'],
      key: config.headers['Idempotency-Key'],
    };
    const res = answer(request);
    if (!res) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    sent.push(request);
    const response = { data: {}, headers: {}, config, ...res };
    if (res.status >= 400) throw Object.assign(new Error(`status ${res.status}`), { config, response });
    return response;
  };
});
afterEach(async () => {
  if (close) await close();
  close = null;
  jest.useRealTimers();
});

describe('where an entry goes', () => {
  test('to the household it was made in, also after switching to another', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    setActiveHouseholdId('other');
    answer = ok;
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].household).toBe('home');
    expect(queue.count).toBe(0);
  });

  test('never out under another account, and still there when its own comes back', async () => {
    const leave = await open(ANA);
    await save({ amount: 1 });
    await leave();
    answer = ok;
    const leaveAgain = await open(BOJAN);
    await flush();
    expect(queue.count).toBe(0);
    expect(sent).toHaveLength(0);
    await leaveAgain();
    close = await open(ANA);
    expect(sent.map((r) => r.body)).toEqual([{ amount: 1 }]);
  });

  test('a request that fails after its account signed out is not given to the next one', async () => {
    const leave = await open(ANA);
    let fail;
    const adapter = client.defaults.adapter;
    client.defaults.adapter = (config) => new Promise((_, reject) => {
      fail = () => reject(Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' }));
    });
    const request = client.post('/expenses', { amount: 1 }).catch((err) => err);
    await settle();
    await leave();
    client.defaults.adapter = adapter;
    close = await open(BOJAN);
    fail();
    const err = await request;
    await settle();
    expect(err.queued).toBeUndefined();
    expect(queue.count).toBe(0);
  });
});

describe('sending twice', () => {
  test('the second attempt carries the same key as the first', async () => {
    const keys = [];
    answer = (r) => { keys.push(r.key); return null; };
    close = await open(ANA);
    await save({ amount: 1 });
    await flush();
    answer = (r) => { keys.push(r.key); return ok(); };
    await flush();
    expect(keys.length).toBeGreaterThanOrEqual(3);
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('two saves are two keys, and reading carries none', async () => {
    answer = ok;
    close = await open(ANA);
    await save({ amount: 1 });
    await save({ amount: 1 });
    await act(async () => { await client.get('/expenses'); });
    expect(sent[0].key).not.toBe(sent[1].key);
    expect(sent[2].key).toBeUndefined();
  });
});

describe('what happens to an entry', () => {
  test.each([408, 425, 429, 500, 502, 503])('it is kept when the server answers %i', async (status) => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = () => ({ status });
    await flush();
    expect(queue.count).toBe(1);
    expect(queue.refused).toHaveLength(0);
    answer = ok;
    await flush();
    expect(queue.count).toBe(0);
  });

  test('it is kept when the session has ended', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = () => ({ status: 401 });
    await flush();
    expect(queue.count).toBe(1);
    expect(await onDisk()).toContain('amount');
  });

  test('a refusal keeps its reason, so that it can be said in either language', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = () => ({ status: 400, data: { error: 'x', code: 'INVALID', field: 'description', why: 'long', max: 500 } });
    await flush();
    expect(queue.refused).toMatchObject([{ status: 400, why: 'long', max: 500 }]);
  });

  test.each([400, 403, 404, 409, 422])('refused with %i, it is shown rather than dropped, and not sent again', async (status) => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = () => ({ status, data: { error: 'Unknown category: X' } });
    await flush();
    expect(queue.count).toBe(0);
    expect(queue.refused).toMatchObject([{ status, reason: 'Unknown category: X' }]);
    const before = sent.length;
    await flush();
    await wait(60 * 60 * 1000);
    expect(sent).toHaveLength(before);
    expect(flushed).toHaveBeenCalled();
  });

  test('a refused one can be sent again or thrown away, one by one', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    await save({ amount: 2 });
    answer = () => ({ status: 400 });
    await flush();
    const [first, second] = queue.refused;
    act(() => queue.discard(second.id));
    expect(queue.refused).toHaveLength(1);
    answer = ok;
    await act(async () => { await queue.retry(first.id); });
    await settle();
    expect(queue.refused).toHaveLength(0);
    expect(sent.at(-1).body).toEqual({ amount: 1 });
    expect(await onDisk()).not.toContain('amount');
  });

  test('a long time without a connection does not lose it, until a week is over', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    for (let i = 0; i < 40; i += 1) await flush();
    expect(queue.count).toBe(1);
    await wait(7 * DAY + 1000);
    await flush();
    expect(queue.count).toBe(0);
    expect(queue.refused).toMatchObject([{ reason: 'expired' }]);
  });

  test('one the server keeps failing on does not hold up the others, except those about the same record', async () => {
    close = await open(ANA);
    await save({ a: 1 }, { method: 'put', url: '/expenses/1' });
    await save({ b: 1 }, { method: 'put', url: '/expenses/2' });
    await save(undefined, { method: 'delete', url: '/expenses/1' });
    answer = (r) => (r.url === '/expenses/1' ? { status: 500 } : ok());
    await flush();
    expect(sent.map((r) => `${r.method} ${r.url}`)).toEqual(['put /expenses/1', 'put /expenses/2']);
    expect(queue.count).toBe(2);
  });
});

describe('what a try says when it is over, for whoever is waiting on it', () => {
  test('what is left, and whether the server was reached', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    let said;
    await act(async () => { said = await queue.flush(); });
    expect(said).toEqual({ left: 1, reached: false });
    answer = () => ({ status: 500 });
    await act(async () => { said = await queue.flush(); });
    expect(said).toEqual({ left: 1, reached: true });
    answer = () => ({ status: 400 });
    await act(async () => { said = await queue.flush(); });
    expect(said).toEqual({ left: 1, reached: true });
    act(() => queue.discardAll());
    await act(async () => { said = await queue.flush(); });
    expect(said).toEqual({ left: 0, reached: true });
  });

  test('ended by the server in the middle: not "nothing left", or signing out would delete what was kept', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    let refuse;
    client.defaults.adapter = (config) => new Promise((_, no) => {
      refuse = () => no(Object.assign(new Error('401'), { config, response: { status: 401, data: {}, headers: {}, config } }));
    });
    let trying;
    await act(async () => { trying = queue.flush(); });
    await close();
    close = async () => {};
    refuse();
    const said = await trying;
    expect(said.left).not.toBe(0);
    expect(await onDisk()).toContain('amount');
  });

  test('a second one joins the one under way instead of answering at once', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = ok;
    let both;
    await act(async () => { both = await Promise.all([queue.flush(), queue.flush()]); });
    expect(both).toEqual([{ left: 0, reached: true }, { left: 0, reached: true }]);
    expect(sent).toHaveLength(1);
  });
});

describe('when it is tried', () => {
  test('less and less often while there is no connection', async () => {
    let tries = 0;
    answer = () => { tries += 1; return null; };
    close = await open(ANA);
    await save({ amount: 1 });
    tries = 0;
    for (let i = 0; i < 240; i += 1) await wait(15 * 1000);
    // An hour. Every 15 seconds would be 240.
    expect(tries).toBeGreaterThan(5);
    expect(tries).toBeLessThan(15);
  });

  test('at once when anything else gets an answer again', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    for (let i = 0; i < 6; i += 1) await flush();
    answer = ok;
    await act(async () => { await client.get('/notifications/unread-count'); });
    await settle();
    expect(queue.count).toBe(0);
  });

  test('at once when the app is opened again', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    answer = ok;
    const handler = AppState.addEventListener.mock.calls.filter(([name]) => name === 'change').at(-1)[1];
    await act(async () => { handler('active'); });
    await settle();
    expect(queue.count).toBe(0);
  });
});

describe('what stays on the phone', () => {
  test('an entry survives the app being closed', async () => {
    const leave = await open(ANA);
    await save({ amount: 1 });
    await leave();
    close = await open(ANA);
    expect(queue.count).toBe(1);
  });

  test('one saved before the stored ones were read does not replace them', async () => {
    const leave = await open(ANA);
    await save({ amount: 1 });
    await leave();
    let read;
    const getItem = AsyncStorage.getItem.getMockImplementation();
    AsyncStorage.getItem.mockImplementation((...args) =>
      new Promise((resolve) => { read = [...(read || []), () => resolve(getItem(...args))]; }));
    close = await open(ANA);
    await save({ amount: 2 });
    expect(queue.pending).toHaveLength(1);
    expect(await onDisk()).toContain('amount\\\\\\":1');
    AsyncStorage.getItem.mockImplementation(getItem);
    read.forEach((go) => go());
    await settle();
    expect(queue.pending.map((e) => JSON.parse(e.data))).toEqual([{ amount: 1 }, { amount: 2 }]);
  });

  test('discarding everything leaves nothing', async () => {
    close = await open(ANA);
    await save({ amount: 1 });
    await act(async () => { queue.discardAll(); });
    await settle();
    expect(await onDisk()).not.toContain('amount');
  });

  test('another account keeps its entries for a week, then they are gone', async () => {
    const leave = await open(ANA);
    await save({ amount: 1 });
    await leave();
    const leaveBojan = await open(BOJAN);
    await leaveBojan();
    expect(await onDisk()).toContain('amount');
    jest.setSystemTime(Date.now() + 7 * DAY + 1000);
    close = await open(BOJAN);
    expect(await onDisk()).not.toContain('amount');
  });
});

describe('entries left by an older version', () => {
  const old = (url, data) => ({ id: url, method: 'post', url, data, params: null, attempts: 0, queuedAt: Date.now() });

  test('a password is wiped when the app opens', async () => {
    await AsyncStorage.setItem('offline_queue_v1', JSON.stringify([
      old('/auth/change-password', '{"newPassword":"hunter22"}'),
      old('/expenses', '{"amount":5}'),
    ]));
    close = await open(ANA);
    const disk = await onDisk();
    expect(disk).not.toContain('hunter22');
    expect(disk).toContain('/expenses');
  });

  test('a record without a household waits to be asked about, and is not sent blindly', async () => {
    await AsyncStorage.setItem('offline_queue_v1', JSON.stringify([old('/expenses', '{"amount":5}')]));
    answer = ok;
    close = await open(ANA);
    await flush();
    expect(sent).toHaveLength(0);
    expect(queue.count).toBe(0);
    expect(queue.unconfirmed).toHaveLength(1);

    await act(async () => { await queue.confirm(queue.unconfirmed[0].id, 'other'); });
    await settle();
    expect(sent).toMatchObject([{ household: 'other', body: { amount: 5 } }]);
    expect(sent[0].key).toMatch(/^[0-9a-f-]{36}$/);
    expect(queue.unconfirmed).toHaveLength(0);
  });
});
