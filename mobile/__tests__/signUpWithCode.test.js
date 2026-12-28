import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { signInFailure, signUpNotice } from '../src/utils/authForm';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn(), identifyUser: jest.fn(), clearUser: jest.fn() }));

let auth;
function Probe() {
  auth = useAuth();
  return null;
}
let sent;
let join;
beforeEach(async () => {
  await AsyncStorage.clear();
  sent = [];
  client.defaults.adapter = async (config) => {
    sent.push({ url: config.url, body: config.data ? JSON.parse(config.data) : null });
    const res = config.url === '/households/join' ? join : { status: 201, data: { token: 't', user: { id: 'ana', name: 'Ana' } } };
    if (!res) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...res };
    if (res.status >= 400) throw Object.assign(new Error('refused'), { config, response });
    return response;
  };
});

async function signUp() {
  let tree;
  let result;
  await act(async () => { tree = create(<AuthProvider><Probe /></AuthProvider>); });
  await act(async () => { result = await auth.finishSignUp({ name: 'Ana', email: 'ana@primer.rs', password: 'a new password', code: '482931', inviteCode: 'K7QX4MTR8N' }); });
  act(() => tree.unmount());
  return result;
}

test('a code at sign-up sends a request; the app opens in the person’s own household', async () => {
  join = { status: 202, data: { request: { id: 'r1', status: 'waiting' } } };
  expect(await signUp()).toMatchObject({ asked: true, joinError: null });
  expect(sent.find((r) => r.url === '/households/join').body).toEqual({ code: 'K7QX4MTR8N', format: 2 });
  expect((await AsyncStorage.getAllKeys()).filter((k) => /household/i.test(k))).toEqual([]);
});

test('a code that fails does not undo the account', async () => {
  join = { status: 404, data: { code: 'WRONG_CODE' } };
  expect(await signUp()).toMatchObject({ asked: false, joinError: { key: 'household.no.WRONG_CODE' } });
  join = null;
  expect(await signUp()).toMatchObject({ asked: false, joinError: { key: 'toast.needsConnection' } });
});

describe('in words', () => {
  const t = (key, p) => (p ? `${key}:${p.count}` : key);

  test('what the app opens with', () => {
    expect(signUpNotice({ asked: true, joinError: null }, t)).toEqual(['success', 'auth.asked']);
    expect(signUpNotice({ asked: false, joinError: { key: 'household.no.WRONG_CODE' } }, t)).toEqual(['error', 'auth.joinFailed']);
    // The code may be fine; only the reason is known.
    expect(signUpNotice({ asked: false, joinError: { key: 'household.no.FULL' } }, t)).toEqual(['error', 'auth.accountReady household.no.FULL']);
    expect(signUpNotice({ asked: false, joinError: null }, t)).toBeNull();
  });

  test('why signing in failed', () => {
    const e = (status, data = {}) => ({ response: { status, data } });
    expect(signInFailure(e(401), t)).toBe('auth.wrongCredentials');
    expect(signInFailure(e(429, { code: 'SLOW_DOWN', retryAfter: 100, error: 'x' }), t)).toBe('slowDown:2');
    expect(signInFailure(e(400, { error: 'said by the server' }), t)).toBe('said by the server');
    expect(signInFailure({ code: 'ERR_NETWORK' }, t)).toBe('login.failedMessage');
  });
});
