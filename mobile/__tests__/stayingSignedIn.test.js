import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { queueKey } from '../src/api/queueRules';
import { REFRESH_KEY, TOKEN_KEY, clearSession } from '../src/api/session';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn(), identifyUser: jest.fn(), clearUser: jest.fn() }));
jest.mock('expo-device', () => ({ deviceName: 'Galaxy A54', modelName: 'SM-A546B' }));

const ANA = { id: 'ana', name: 'Ana', email: 'ana@primer.rs' };
const ok = (data) => ({ status: 200, data });
const no = (status, code) => ({ status, data: code ? { code } : {} });

let auth;
const seen = [];
function Probe() {
  auth = useAuth();
  seen.push(auth.user?.id || null);
  return null;
}
let answers;
let sent;
let tree;
const settle = () => act(async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve(); });
async function start() {
  await act(async () => { tree = create(<AuthProvider><Probe /></AuthProvider>); });
  await settle();
}
const kept = async () => [await AsyncStorage.getItem(TOKEN_KEY), await AsyncStorage.getItem(REFRESH_KEY)];
const urls = () => sent.map((r) => r.url);

beforeEach(async () => {
  await AsyncStorage.clear();
  await clearSession();
  await AsyncStorage.clear();
  sent = [];
  seen.length = 0;
  answers = { '/auth/me': ok({ user: ANA }) };
  client.defaults.adapter = async (config) => {
    sent.push({ url: config.url, body: config.data ? JSON.parse(config.data) : null, token: config.headers.Authorization });
    const answer = answers[config.url];
    if (!answer) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...answer };
    if (answer.status >= 400) throw Object.assign(new Error('refused'), { config, response });
    return response;
  };
});
afterEach(() => act(() => tree.unmount()));

const pair = { token: 'T2', refreshToken: 'R2' };
const before = () => AsyncStorage.multiSet([[TOKEN_KEY, 'old'], ['auth_user', JSON.stringify(ANA)]]);
const since = () => AsyncStorage.multiSet([[TOKEN_KEY, 'T1'], [REFRESH_KEY, 'R1'], ['auth_user', JSON.stringify(ANA)]]);

describe('a phone signed in with the old app', () => {
  test('stays signed in and has its own session before anything else is sent', async () => {
    await before();
    answers['/auth/session'] = { status: 201, data: pair };
    await start();
    expect(auth.user.id).toBe('ana');
    expect(urls()).toEqual(['/auth/me', '/auth/session']);
    expect(sent[1].body).toEqual({ device: 'Galaxy A54' });
    expect(await kept()).toEqual(['T2', 'R2']);
  });

  test('opens as before when the server cannot do it yet', async () => {
    await before();
    answers['/auth/session'] = no(404);
    await start();
    expect(auth.user.id).toBe('ana');
    expect(await kept()).toEqual(['old', null]);
  });
});

test('signing in asks for a session of this phone’s own', async () => {
  await start();
  answers['/auth/login'] = ok({ ...pair, user: ANA });
  await act(async () => { await auth.login('ana@primer.rs', 'password'); });
  expect(sent.at(-1).body).toEqual({ email: 'ana@primer.rs', password: 'password', format: 2, device: 'Galaxy A54' });
  expect(await kept()).toEqual(['T2', 'R2']);
});

test('so do a new account and a new password by code', async () => {
  await start();
  answers['/auth/register/finish'] = ok({ ...pair, user: ANA });
  answers['/auth/reset-password'] = ok({ ...pair, user: ANA });
  await act(async () => { await auth.finishSignUp({ name: 'Ana', email: 'ana@primer.rs', password: 'password', code: '123456' }); });
  expect(sent.at(-1).body).toMatchObject({ format: 2, device: 'Galaxy A54' });
  await act(async () => { await auth.resetPassword('ana@primer.rs', '123456', 'password'); });
  expect(sent.at(-1).body).toMatchObject({ format: 2, device: 'Galaxy A54' });
});

describe('opening the app', () => {
  test('without a connection it opens as the last account, tokens untouched', async () => {
    await since();
    answers = {};
    await start();
    expect(auth.user.id).toBe('ana');
    expect(await kept()).toEqual(['T1', 'R1']);
  });

  test('a refusal that is not about the sign-in does not end it', async () => {
    await since();
    answers['/auth/me'] = no(403);
    await start();
    expect(auth.user.id).toBe('ana');
  });

  test('signed out from another phone: says so, knows the address, keeps what was not sent', async () => {
    await since();
    await AsyncStorage.setItem(queueKey('ana'), '[{"id":"q1"}]');
    answers['/auth/me'] = no(401, 'token-expired');
    answers['/auth/refresh'] = no(401, 'session-ended');
    await start();
    expect(auth.user).toBeNull();
    expect(auth.loading).toBe(false);
    expect(auth.ended).toEqual({ reason: 'session-ended', email: 'ana@primer.rs' });
    expect(await kept()).toEqual([null, null]);
    expect(await AsyncStorage.getItem(queueKey('ana'))).not.toBeNull();
  });
});

test('ended while the app is open, and forgotten once signed in again', async () => {
  await since();
  await start();
  answers['/auth/refresh'] = no(401, 'password-changed');
  answers['/a'] = no(401, 'password-changed');
  await act(async () => { await client.get('/a').catch(() => {}); });
  await settle();
  expect(auth.user).toBeNull();
  expect(auth.ended).toEqual({ reason: 'password-changed', email: 'ana@primer.rs' });
  answers['/auth/login'] = ok({ ...pair, user: ANA });
  await act(async () => { await auth.login('ana@primer.rs', 'password'); });
  expect(auth.ended).toBeNull();
});

test('a changed password says which rules this app knows', async () => {
  await since();
  await start();
  answers['/auth/change-password'] = ok({ ok: true, token: 'T9' });
  await act(async () => { await auth.changePassword('old one', 'a new password'); });
  expect(sent.at(-1).body).toEqual({ currentPassword: 'old one', newPassword: 'a new password', rules: 2 });
  expect(await kept()).toEqual(['T9', 'R1']);
});

test('signing out the others keeps this one, with its new token', async () => {
  await since();
  await start();
  answers['/auth/sessions/end-others'] = ok({ ok: true, token: 'T9' });
  await act(async () => { await auth.endOtherDevices(); });
  expect(auth.user.id).toBe('ana');
  expect(await kept()).toEqual(['T9', 'R1']);
});

test('signing out leaves no token behind and gives no reason', async () => {
  await since();
  await start();
  await act(async () => { await auth.logout(); });
  expect(await kept()).toEqual([null, null]);
  expect(auth.ended).toBeNull();
});
