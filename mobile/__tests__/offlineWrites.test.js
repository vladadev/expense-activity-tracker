import client from '../src/api/client';
import { setOfflineQueue } from '../src/api/offlineHooks';
import { mayWait } from '../src/api/queueRules';

jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));

// Every request in this file meets a phone with no signal.
const offered = [];
beforeAll(() => {
  client.defaults.adapter = async (config) => {
    throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
  };
  setOfflineQueue({
    owner: 'ana',
    take: (config) => {
      offered.push(config.url);
      return true;
    },
  });
});
beforeEach(() => { offered.length = 0; });

const attempt = (method, url, body) => client.request({ method, url, data: body }).catch((err) => err);

test.each([
  ['post', '/expenses'],
  ['put', '/expenses/65a'],
  ['post', '/income'],
  ['delete', '/savings/65a'],
  ['put', '/events/reorder'],
  ['post', '/categories'],
  ['put', '/wishlist/items/65a'],
])('a record waits for a connection: %s %s', async (method, url) => {
  const err = await attempt(method, url, { amount: 1 });
  expect(offered).toEqual([url]);
  expect(err.queued).toBe(true);
});

// These change an account or a household. Done later, unseen, they surprise;
// and the body of the first ones is a password.
test.each([
  ['post', '/auth/change-password'],
  ['post', '/auth/login'],
  ['post', '/auth/register'],
  ['post', '/auth/reset-password'],
  ['post', '/auth/logout'],
  ['post', '/households'],
  ['post', '/households/join'],
  ['post', '/households/leave'],
  ['post', '/households/invite'],
  ['delete', '/households/invite'],
  ['post', '/push-token'],
  ['post', '/notifications/seen'],
])('an account change fails at once instead: %s %s', async (method, url) => {
  const err = await attempt(method, url, { newPassword: 'x' });
  expect(offered).toEqual([]);
  expect(err.queued).toBeUndefined();
});

test('only the known addresses count, not ones that start alike', () => {
  expect(mayWait({ method: 'post', url: '/expensesx' })).toBe(false);
  expect(mayWait({ method: 'get', url: '/expenses' })).toBe(false);
  expect(mayWait({ url: '/expenses' })).toBe(false);
  expect(mayWait({ method: 'post' })).toBe(false);
});
