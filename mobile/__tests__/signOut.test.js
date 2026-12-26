import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { queueKey } from '../src/api/queueRules';
import { TOKEN_KEY } from '../src/api/session';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn(), identifyUser: jest.fn(), clearUser: jest.fn() }));

let auth;
function Probe() {
  auth = useAuth();
  return null;
}
const settle = () => act(async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve(); });

test('signing out leaves none of the account\'s unsent entries on the phone', async () => {
  const user = { id: 'ana', name: 'Ana', email: 'a@example.com' };
  client.defaults.adapter = async (config) => {
    const data = config.url === '/auth/me' ? { user } : {};
    return { status: 200, data, headers: {}, config };
  };
  await AsyncStorage.multiSet([
    [TOKEN_KEY, 'x'],
    [queueKey('ana'), '[{"id":"q1","data":"private"}]'],
    [queueKey('bojan'), '[{"id":"q2"}]'],
  ]);
  let tree;
  await act(async () => { tree = create(<AuthProvider><Probe /></AuthProvider>); });
  await settle();
  expect(auth.user.id).toBe('ana');
  await act(async () => { await auth.logout(); });
  expect(auth.user).toBeNull();
  expect(await AsyncStorage.getItem(queueKey('ana'))).toBeNull();
  // Somebody else's, kept for them after a password change, is not ours to delete.
  expect(await AsyncStorage.getItem(queueKey('bojan'))).not.toBeNull();
  act(() => tree.unmount());
});
