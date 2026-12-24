import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OfflineQueueProvider, useOfflineQueue } from '../src/context/OfflineQueueContext';
import client from '../src/api/client';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));

let queue;
function Probe() {
  queue = useOfflineQueue();
  return null;
}

const settle = () => act(async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); });

async function open() {
  let tree;
  await act(async () => { tree = create(<OfflineQueueProvider><Probe /></OfflineQueueProvider>); });
  await settle();
  return () => act(() => tree.unmount());
}

beforeEach(async () => {
  await AsyncStorage.clear();
  client.defaults.adapter = async (config) => {
    throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
  };
});

test('a password an older version left on the phone is wiped when the app opens', async () => {
  await AsyncStorage.setItem('offline_queue_v1', JSON.stringify([
    { id: 'a', method: 'post', url: '/auth/change-password', data: '{"newPassword":"hunter22"}', attempts: 0, queuedAt: Date.now() },
    { id: 'b', method: 'post', url: '/expenses', data: '{"amount":5}', attempts: 0, queuedAt: Date.now() },
  ]));
  const close = await open();
  const keys = await AsyncStorage.getAllKeys();
  const stored = JSON.stringify(await AsyncStorage.multiGet(keys));
  expect(stored).not.toContain('hunter22');
  expect(stored).toContain('/expenses');
  expect(queue.pending.map((e) => e.url)).toEqual(['/expenses']);
  close();
});
