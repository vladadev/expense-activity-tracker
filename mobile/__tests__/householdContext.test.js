import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HouseholdProvider, useHouseholds } from '../src/context/HouseholdContext';
import { activeHouseholdKey, getActiveHouseholdId, setActiveHouseholdId } from '../src/api/activeHousehold';
import { cachedGet } from '../src/api/cachedGet';
import { dropMemory } from '../src/api/memoryCache';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));
let mockUser;
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

// A small server: who is in what, and what it was asked.
let server;
let sent;
const HOUSE = { a: 'Kuća', b: 'Tijanino', c: 'Vikendica' };
const forbidden = { status: 403, data: { code: 'NOT_A_MEMBER' } };

function answer({ method, url, household, body }) {
  if (server.offline) return null;
  if (household && !server.mine.includes(household)) return forbidden;
  if (method === 'get' && url === '/households') {
    return { status: 200, data: { households: server.mine.map((id) => ({ id, name: HOUSE[id], memberCount: 2 })), requests: server.requests } };
  }
  if (url === '/households/join') {
    if (body.code !== 'K7QX4MTR8N') return { status: 404, data: { code: 'WRONG_CODE' } };
    const request = { id: 'r1', status: 'waiting', createdAt: '2026-12-25T10:00:00Z' };
    server.requests = [request];
    return { status: 202, data: { request } };
  }
  if (method === 'delete' && url.startsWith('/households/requests/')) {
    server.requests = server.requests.filter((r) => !url.endsWith(r.id));
    return { status: 200, data: { ok: true } };
  }
  if (url === '/households/invite') {
    return method === 'delete' ? { status: 200, data: { ok: true } } : { status: 200, data: { inviteCode: 'K7QX4MTR8N', expiresAt: '2026-12-26T10:00:00Z' } };
  }
  if (url === '/households/leave') {
    server.mine = server.mine.filter((id) => id !== household);
    return { status: 200, data: { household: { id: server.mine[0], name: HOUSE[server.mine[0]] } } };
  }
  return { status: 200, data: { from: household } };
}

let h;
let tree;
function Probe() {
  h = useHouseholds();
  return null;
}
const settle = () => act(async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve(); });
const wait = async (ms) => { await act(async () => { jest.advanceTimersByTime(ms); }); await settle(); };
async function open(user = { id: 'tijana' }) {
  mockUser = user;
  await act(async () => { tree = create(<HouseholdProvider><Probe /></HouseholdProvider>); });
  await settle();
}
const run = async (fn) => {
  let out;
  await act(async () => { out = await fn().catch((err) => err); });
  await settle();
  return out;
};

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  await AsyncStorage.clear();
  dropMemory();
  setActiveHouseholdId(null);
  server = { mine: ['b', 'a'], requests: [], offline: false };
  sent = [];
  client.defaults.adapter = async (config) => {
    const request = { method: config.method, url: config.url, household: config.headers['X-Household-Id'], body: config.data ? JSON.parse(config.data) : null };
    sent.push(request);
    const res = answer(request);
    if (!res) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...res };
    if (res.status >= 400) throw Object.assign(new Error(`status ${res.status}`), { config, response });
    return response;
  };
});
afterEach(async () => {
  if (tree) act(() => tree.unmount());
  tree = null;
  await settle();
  jest.useRealTimers();
});

describe('somebody who was removed', () => {
  test('while the app is open: it moves to another household and says which one is gone', async () => {
    await open();
    await run(() => h.switchTo('a'));
    await run(() => cachedGet('/expenses'));
    server.mine = ['b'];
    dropMemory();
    await run(() => client.get('/expenses'));
    expect(h.activeId).toBe('b');
    expect(getActiveHouseholdId()).toBe('b');
    expect(h.lost).toEqual({ id: 'a', name: 'Kuća', to: { id: 'b', name: 'Tijanino' } });
    expect(h.households.map((x) => x.id)).toEqual(['b']);
    expect(await AsyncStorage.getItem(activeHouseholdKey('tijana'))).toBe('b');
    act(() => h.clearLost());
    expect(h.lost).toBeNull();
  });

  test('what the phone kept of that household is deleted, and nothing else', async () => {
    await open();
    await run(() => cachedGet('/income'));
    await run(() => h.switchTo('a'));
    await run(() => cachedGet('/expenses'));
    server.mine = ['b'];
    await run(() => client.get('/events'));
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.filter((k) => k.startsWith('cache_v1:a:'))).toEqual([]);
    expect(keys).toContain('cache_v1:b:/income');
  });

  test('while the app was closed: it says so when it opens', async () => {
    await open();
    await run(() => h.switchTo('a'));
    act(() => tree.unmount());
    setActiveHouseholdId(null);
    dropMemory();
    server.mine = ['b'];
    await open();
    expect(h.activeId).toBe('b');
    expect(h.lost).toMatchObject({ id: 'a', name: 'Kuća', to: { id: 'b' } });
  });

  test('many refusals at once are one message and one read of the list', async () => {
    await open();
    await run(() => h.switchTo('a'));
    server.mine = ['b'];
    sent = [];
    await run(() => Promise.all(['/expenses', '/income', '/events'].map((u) => client.get(u).catch(() => {}))));
    expect(sent.filter((r) => r.url === '/households')).toHaveLength(1);
    expect(h.lost.id).toBe('a');
  });

  test('until the list has come, nothing goes out without a household on it', async () => {
    await open();
    await run(() => h.switchTo('a'));
    server.mine = ['b'];
    sent = [];
    // The list itself cannot be read just then.
    const real = client.defaults.adapter;
    client.defaults.adapter = (config) => {
      if (config.url === '/households') return Promise.reject(Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' }));
      return real(config);
    };
    await run(() => client.get('/expenses'));
    expect(h.lost).toBeNull();
    expect(getActiveHouseholdId()).toBe('a');
    client.defaults.adapter = real;
    await run(() => client.get('/expenses'));
    expect(h.lost.id).toBe('a');
    expect(sent.filter((r) => r.url !== '/households').every((r) => r.household === 'a')).toBe(true);
  });
});

test('an old list, read without a connection, never says that somebody was removed', async () => {
  await open();
  await run(() => h.switchTo('a'));
  // The copy kept on the phone is from before they joined this one.
  await AsyncStorage.setItem('cache_v1:none:/households', JSON.stringify({ at: 1, data: { households: [{ id: 'b', name: 'Tijanino' }] } }));
  act(() => tree.unmount());
  setActiveHouseholdId(null);
  dropMemory();
  server.offline = true;
  await open();
  expect(h.lost).toBeNull();
  expect(await run(() => h.refresh())).toBeNull();
});

test('leaving is not being removed', async () => {
  await open();
  await run(() => h.switchTo('a'));
  const next = await run(() => h.leave('Kuća'));
  expect(next.id).toBe('b');
  expect(h.activeId).toBe('b');
  expect(h.households.map((x) => x.id)).toEqual(['b']);
  expect(h.lost).toBeNull();
});

describe('asking to be let in', () => {
  test('sends a request, says it knows the new way, and stays where it is', async () => {
    await open();
    await run(() => h.join('K7QX4MTR8N'));
    expect(sent.find((r) => r.url === '/households/join').body).toEqual({ code: 'K7QX4MTR8N', format: 2 });
    expect(h.requests).toEqual([expect.objectContaining({ id: 'r1', status: 'waiting' })]);
    expect(h.activeId).toBe('b');
    await run(() => h.withdraw('r1'));
    expect(h.requests).toEqual([]);
  });

  test('looks while it waits, and names the household once it is approved', async () => {
    await open();
    await run(() => h.join('K7QX4MTR8N'));
    server.requests = [];
    server.mine = ['b', 'a', 'c'];
    await wait(30000);
    expect(h.requests).toEqual([]);
    expect(h.approved).toEqual({ id: 'c', name: 'Vikendica' });
    expect(h.activeId).toBe('b');
    act(() => h.clearApproved());
    // Nothing to wait for: no more asking.
    sent = [];
    await wait(120000);
    expect(sent).toEqual([]);
  });

  test('approved while the app was closed: it says so when it opens', async () => {
    await open();
    await run(() => h.join('K7QX4MTR8N'));
    act(() => tree.unmount());
    setActiveHouseholdId(null);
    dropMemory();
    server.requests = [];
    server.mine = ['b', 'a', 'c'];
    await open();
    expect(h.approved).toEqual({ id: 'c', name: 'Vikendica' });
    expect(h.activeId).toBe('b');
  });

  test('a request that was declined is news of that, not of a new household', async () => {
    await open();
    await run(() => h.join('K7QX4MTR8N'));
    server.requests = [{ ...server.requests[0], status: 'declined' }];
    await wait(30000);
    expect(h.requests[0].status).toBe('declined');
    expect(h.approved).toBeNull();
  });
});

test('the code is known only to the phone that made it, for that household, until sign-out', async () => {
  await open();
  await run(() => h.makeInvite());
  expect(sent.at(-1)).toMatchObject({ method: 'post', url: '/households/invite', body: { format: 2 }, household: 'b' });
  expect(h.minted).toEqual({ code: 'K7QX4MTR8N', expiresAt: '2026-12-26T10:00:00Z' });
  expect(JSON.stringify(await AsyncStorage.multiGet(await AsyncStorage.getAllKeys()))).not.toContain('K7QX4MTR8N');
  await run(() => h.switchTo('a'));
  expect(h.minted).toBeNull();
  await run(() => h.switchTo('b'));
  expect(h.minted.code).toBe('K7QX4MTR8N');
  await run(() => h.cancelInvite());
  expect(h.minted).toBeNull();

  await run(() => h.makeInvite());
  mockUser = null;
  await act(async () => { tree.update(<HouseholdProvider><Probe /></HouseholdProvider>); });
  mockUser = { id: 'tijana' };
  await act(async () => { tree.update(<HouseholdProvider><Probe /></HouseholdProvider>); });
  await settle();
  expect(h.minted).toBeNull();
});
