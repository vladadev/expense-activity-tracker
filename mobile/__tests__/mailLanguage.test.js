import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SettingsProvider, useSettings } from '../src/context/SettingsContext';
import client from '../src/api/client';

// The mails about an account are in the language chosen here, so the server
// has to know it.
let mockUser;
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('../src/api/client', () => ({ __esModule: true, default: { put: jest.fn() } }));

let settings;
let tree;
const Probe = () => {
  settings = useSettings();
  return null;
};
const open = async (user, stored) => {
  mockUser = user;
  if (stored) await AsyncStorage.setItem(`app_language_${user.id}`, stored);
  await act(async () => { tree = create(<SettingsProvider><Probe /></SettingsProvider>); });
};
const told = () => client.put.mock.calls.map(([url, body]) => [url, body.lang]);

beforeEach(async () => {
  await AsyncStorage.clear();
  client.put.mockReset().mockResolvedValue({ data: { ok: true } });
});
afterEach(() => act(() => tree.unmount()));

test('one the server does not know yet is said when the app opens', async () => {
  await open({ id: 'a', lang: null }, 'en');
  expect(told()).toEqual([['/auth/lang', 'en']]);
});

test('one it knows is not said again', async () => {
  await open({ id: 'a', lang: 'en' }, 'en');
  expect(told()).toEqual([]);
});

test('a new choice is said at once, and works without a connection too', async () => {
  client.put.mockRejectedValue(new Error('Network Error'));
  await open({ id: 'a', lang: 'sr' });
  await act(async () => { await settings.setLanguage('en'); });
  expect(told()).toEqual([['/auth/lang', 'en']]);
  expect(settings.language).toBe('en');
});

test('with nobody signed in there is nobody to say it for', async () => {
  await open(null);
  expect(told()).toEqual([]);
});
