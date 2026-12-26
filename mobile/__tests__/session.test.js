import AsyncStorage from '@react-native-async-storage/async-storage';
import client from '../src/api/client';
import { REFRESH_KEY, TOKEN_KEY, clearSession, exchange, loadSession, replaceToken, saveSession } from '../src/api/session';
import { onSessionRevoked, pauseRevocation } from '../src/api/sessionRevoked';
import { readMemory, writeMemory } from '../src/api/memoryCache';
import { setOfflineQueue } from '../src/api/offlineHooks';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));

// A server with one device signed in: which tokens it takes, and what reached
// it. `renewal` can stand in for its answer to being asked for the next pair.
let good;
let sent;
let renewal;
const refusal = (status, code) => ({ status, data: { error: 'no', ...(code ? { code } : {}) } });
const nextPair = () => {
  good = `T${Number(good.slice(1)) + 1}`;
  return { status: 200, data: { token: good, refreshToken: good.replace('T', 'R') } };
};
const count = (url) => sent.filter((r) => r.url === url).length;
const ended = jest.fn();
let release;

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearSession();
  good = 'T1';
  sent = [];
  renewal = nextPair;
  ended.mockReset();
  release = onSessionRevoked(ended);
  client.defaults.adapter = async (config) => {
    const request = { url: config.url, token: config.headers.Authorization?.replace('Bearer ', ''), headers: { ...config.headers }, data: config.data };
    sent.push(request);
    await new Promise((r) => setTimeout(r, 1));
    let answer;
    if (config.url === '/auth/refresh') answer = await renewal(JSON.parse(config.data));
    else if (config.url === '/auth/session') answer = renewal === nextPair ? nextPair() : await renewal();
    else answer = request.token === good ? { status: 200, data: { by: request.token } } : refusal(401, 'token-expired');
    if (!answer) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...answer };
    if (answer.status >= 400) throw Object.assign(new Error('refused'), { config, response });
    return response;
  };
});
afterEach(() => release());

// Signed in, and the short token has run out since.
async function expired() {
  await saveSession({ token: 'T1', refreshToken: 'R1' });
  good = 'T2';
  renewal = ({ refreshToken }) => (refreshToken === 'R1' ? { status: 200, data: { token: 'T2', refreshToken: 'R2' } } : refusal(401, 'session-ended'));
}
const kept = async () => [await AsyncStorage.getItem(TOKEN_KEY), await AsyncStorage.getItem(REFRESH_KEY)];

describe('a token that has run out', () => {
  test('is renewed and the request repeated, without a word to anybody', async () => {
    await expired();
    const res = await client.post('/expenses', { amount: 5 }, { headers: { 'X-Household-Id': 'h1' } });
    expect(res.data.by).toBe('T2');
    expect(await kept()).toEqual(['T2', 'R2']);
    expect(ended).not.toHaveBeenCalled();
    // The same entry, for the same household, under the same number.
    const [first, second] = sent.filter((r) => r.url === '/expenses');
    expect(second.data).toBe(first.data);
    expect(second.headers['X-Household-Id']).toBe('h1');
    expect(second.headers['Idempotency-Key']).toBe(first.headers['Idempotency-Key']);
    expect(first.headers['Idempotency-Key']).toBeTruthy();
  });

  test('is renewed once for everything that was waiting on it', async () => {
    await expired();
    const all = await Promise.all(['/a', '/b', '/c', '/d'].map((url) => client.get(url)));
    expect(all.map((r) => r.data.by)).toEqual(['T2', 'T2', 'T2', 'T2']);
    expect(count('/auth/refresh')).toBe(1);
  });

  test('a request made during the renewal waits for it', async () => {
    await expired();
    const first = client.get('/a');
    while (!count('/auth/refresh')) await new Promise((r) => setTimeout(r, 0));
    await client.get('/late');
    await first;
    expect(sent.filter((r) => r.url === '/late').map((r) => r.token)).toEqual(['T2']);
  });

  test('is asked for once per request: a fresh one refused as well is the end', async () => {
    await expired();
    good = 'nothing';
    await expect(client.get('/a')).rejects.toMatchObject({ response: { status: 401 } });
    expect(count('/auth/refresh')).toBe(1);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  test('renewing does not empty what the screens have read', async () => {
    writeMemory('k', { a: 1 });
    await expired();
    await client.get('/a');
    expect(readMemory('k')?.data).toEqual({ a: 1 });
  });

  test('signing out renews first, so that the server can end the session', async () => {
    await expired();
    await client.post('/auth/logout');
    expect(sent.at(-1)).toMatchObject({ url: '/auth/logout', token: 'T2' });
  });
});

describe('never a false sign-out', () => {
  test.each([
    ['no answer', () => null],
    ['too many requests', () => refusal(429)],
    ['the server is unwell', () => refusal(503)],
    ['a refusal that is not the server’s own', () => refusal(401)],
    ['an answer without tokens', () => ({ status: 200, data: '<html>' })],
  ])('%s when renewing', async (_, answer) => {
    await expired();
    renewal = answer;
    const err = await client.get('/a').catch((e) => e);
    // Like having no connection: screens show the last copy, entries wait.
    expect(err.response).toBeUndefined();
    expect(ended).not.toHaveBeenCalled();
    expect(await kept()).toEqual(['T1', 'R1']);
    await expired();
    expect((await client.get('/a')).data.by).toBe('T2');
  });

  test('an entry that could not go out for it is kept for later', async () => {
    await expired();
    renewal = () => null;
    const take = jest.fn(() => true);
    const off = setOfflineQueue({ owner: 'ana', take, answered: () => {} });
    const err = await client.post('/expenses', { amount: 5 }).catch((e) => e);
    off();
    expect(err.queued).toBe(true);
    expect(JSON.parse(take.mock.calls[0][0].data)).toEqual({ amount: 5 });
  });

  test('a wrong password typed into a form is not the session', async () => {
    await saveSession({ token: 'T1', refreshToken: 'R1' });
    const real = client.defaults.adapter;
    client.defaults.adapter = async (config) => (config.url === '/auth/change-password'
      ? Promise.reject(Object.assign(new Error('refused'), { config, response: refusal(401) }))
      : real(config));
    await expect(client.post('/auth/change-password', {})).rejects.toMatchObject({ response: { status: 401 } });
    expect(count('/auth/refresh')).toBe(0);
    expect(ended).not.toHaveBeenCalled();
  });

  test('nothing is decided while this phone changes its own password', async () => {
    await expired();
    renewal = () => refusal(401, 'password-changed');
    const resume = pauseRevocation();
    const err = await client.get('/a').catch((e) => e);
    resume();
    expect(err.response).toBeUndefined();
    expect(ended).not.toHaveBeenCalled();
  });
});

describe('a session that is over', () => {
  test.each(['session-ended', 'password-changed'])('%s is said once, with the reason', async (code) => {
    ended.mockImplementation(() => { clearSession(); });
    await expired();
    renewal = () => refusal(401, code);
    await Promise.allSettled(['/a', '/b', '/c'].map((url) => client.get(url)));
    expect(ended.mock.calls).toEqual([[code]]);
  });

  test('a token from before sessions ends as it always did', async () => {
    await saveSession({ token: 'old' });
    await expect(client.get('/a')).rejects.toMatchObject({ response: { status: 401 } });
    expect(count('/auth/refresh')).toBe(0);
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe('what is on the phone', () => {
  test('a renewal that comes back after signing out leaves nothing behind', async () => {
    await expired();
    const waiting = client.get('/a').catch((e) => e);
    while (!count('/auth/refresh')) await new Promise((r) => setTimeout(r, 0));
    await clearSession();
    await waiting;
    await new Promise((r) => setTimeout(r, 5));
    expect(await kept()).toEqual([null, null]);
    expect(count('/a')).toBe(1);
  });

  test('nor does it touch, or act as, whoever signed in meanwhile', async () => {
    await expired();
    const waiting = client.post('/expenses', { amount: 5 }).catch((e) => e);
    while (!count('/auth/refresh')) await new Promise((r) => setTimeout(r, 0));
    await clearSession();
    await saveSession({ token: 'B1', refreshToken: 'BR1' });
    await waiting;
    expect(await kept()).toEqual(['B1', 'BR1']);
    expect(sent.filter((r) => r.token === 'B1')).toEqual([]);
  });

  test('a new short token replaces only the short one', async () => {
    await saveSession({ token: 'T1', refreshToken: 'R1' });
    await replaceToken('T5');
    expect(await kept()).toEqual(['T5', 'R1']);
  });

  test('is read again when the app starts', async () => {
    await AsyncStorage.multiSet([[TOKEN_KEY, 'T1'], [REFRESH_KEY, 'R1']]);
    expect(await loadSession()).toBe('T1');
    expect((await client.get('/a')).data.by).toBe('T1');
  });
});

describe('a phone signed in before sessions', () => {
  beforeEach(async () => { await saveSession({ token: 'T1' }); });

  test('hands in its token for the new pair, and says which phone it is', async () => {
    await Promise.all([exchange('Galaxy A54'), exchange('Galaxy A54')]);
    expect(count('/auth/session')).toBe(1);
    expect(sent[0]).toMatchObject({ token: 'T1' });
    expect(JSON.parse(sent[0].data)).toEqual({ device: 'Galaxy A54' });
    expect(await kept()).toEqual(['T2', 'R2']);
    await exchange('Galaxy A54');
    expect(count('/auth/session')).toBe(1);
  });

  test.each([['a server that does not know how', () => refusal(404)], ['no connection', () => null]])('%s leaves it signed in as it was', async (_, answer) => {
    renewal = answer;
    await exchange('Galaxy A54');
    expect(await kept()).toEqual(['T1', null]);
    expect((await client.get('/a')).data.by).toBe('T1');
    expect(ended).not.toHaveBeenCalled();
  });
});
