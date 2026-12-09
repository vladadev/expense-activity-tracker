import client from '../src/api/client';
import { loadHistory, peekHistory } from '../src/api/history';
import { dropMemory } from '../src/api/memoryCache';

jest.mock('../src/api/client', () => ({
  __esModule: true,
  default: { get: jest.fn() },
  shouldDropCache: () => false,
}));

// Money and Analysis only share what they have read if they ask for it in
// exactly the same words: the cache is keyed by URL and parameters, and two
// slightly different requests for the expense history are two copies that
// never meet. Every screen asks through history.js for that reason.

beforeEach(() => {
  dropMemory();
  client.get.mockReset();
});

describe('the money history', () => {
  it('reads the expense history to the end of this year', async () => {
    client.get.mockResolvedValueOnce({ data: { expenses: [] } });
    await loadHistory('expenses');
    const [url, config] = client.get.mock.calls[0];
    expect(url).toBe('/expenses');
    expect(config.params).toEqual({ from: '2000-01-01', to: `${new Date().getFullYear()}-12-31` });
  });

  it('lets the next screen see a list the last one read, without a request', async () => {
    client.get.mockResolvedValueOnce({ data: { entries: [{ _id: 'a' }] } });
    expect(peekHistory('income')).toBeNull();
    await loadHistory('income');
    expect(peekHistory('income')).toEqual([{ _id: 'a' }]);

    const again = await loadHistory('income');
    expect(again.list).toEqual([{ _id: 'a' }]);
    expect(client.get).toHaveBeenCalledTimes(1);
  });

  it('shares the plain income list Home reads', async () => {
    client.get.mockResolvedValueOnce({ data: { entries: [] } });
    await loadHistory('income');
    expect(client.get.mock.calls[0][0]).toBe('/income');
    expect(client.get.mock.calls[0][1].params).toBeUndefined();
  });

  it('answers an unexpected shape with an empty list, not a crash', async () => {
    client.get.mockResolvedValueOnce({ data: {} });
    expect((await loadHistory('savings')).list).toEqual([]);
  });
});
