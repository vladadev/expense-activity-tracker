import { jarKeyOf, buildJars, jarHistory, lastAmount, quickAmounts } from '../src/utils/jars';

const V = { _id: 'u1', name: 'Vladimir' };
const T = { _id: 'u2', name: 'Tijana' };
const e = (id, type, owner, direction, amount, date, currency = 'RSD') => ({ _id: id, type, owner, direction, amount, date, currency });

const ENTRIES = [
  e('1', 'personal', V, 'deposit', 7000, '2026-09-29T10:00:00.000Z'),
  e('2', 'personal', T, 'deposit', 5000, '2026-09-29T09:00:00.000Z'),
  e('3', 'together', V, 'withdrawal', 20000, '2026-09-04T10:00:00.000Z'),
  e('4', 'personal', T, 'deposit', 5000, '2026-09-01T10:00:00.000Z'),
  e('5', 'personal', T, 'withdrawal', 6000, '2026-08-18T10:00:00.000Z'),
  e('6', 'together', T, 'deposit', 100000, '2026-08-01T10:00:00.000Z'),
  e('7', 'personal', V, 'deposit', 50, '2026-08-01T10:00:00.000Z', 'EUR'),
];

describe('jarKeyOf', () => {
  test('a personal entry belongs to its owner, a together entry to the shared jar', () => {
    expect(jarKeyOf(ENTRIES[0])).toBe('p:u1');
    expect(jarKeyOf(ENTRIES[2])).toBe('together');
    expect(jarKeyOf({ type: 'personal', owner: 'u9' })).toBe('p:u9');
  });
});

describe('buildJars', () => {
  const jars = buildJars(ENTRIES, [V, T], 'RSD', '2026-09-01', '2026-09-30');

  test('one jar per member, then the shared one, in that order', () => {
    expect(jars.map((j) => j.key)).toEqual(['p:u1', 'p:u2', 'together']);
    expect(jars.map((j) => j.name)).toEqual(['Vladimir', 'Tijana', null]);
  });

  test('balances count deposits up and withdrawals down, in the chosen currency only', () => {
    expect(jars.map((j) => j.amount)).toEqual([7000, 4000, 80000]);
  });

  test('the month change is only what moved inside the month', () => {
    expect(jars.map((j) => j.month)).toEqual([7000, 10000, -20000]);
  });

  test('share is each jar against the largest, for how full it is drawn', () => {
    expect(jars[2].share).toBe(1);
    expect(jars[1].share).toBeCloseTo(0.05);
    expect(buildJars([], [V], 'RSD', '2026-09-01', '2026-09-30')[0].share).toBe(0);
  });

  test('a person who has left keeps a jar while their entries do', () => {
    const gone = { _id: 'u3', name: 'Marko' };
    const keys = buildJars([...ENTRIES, e('8', 'personal', gone, 'deposit', 100, '2026-09-02T00:00:00Z')], [V, T], 'RSD', '2026-09-01', '2026-09-30').map((j) => j.key);
    expect(keys).toEqual(['p:u1', 'p:u2', 'p:u3', 'together']);
  });

  test('alone, the shared jar appears only once something is in it', () => {
    expect(buildJars([], [V], 'RSD', '2026-09-01', '2026-09-30').map((j) => j.key)).toEqual(['p:u1']);
    expect(buildJars([], [V, T], 'RSD', '2026-09-01', '2026-09-30').map((j) => j.key)).toEqual(['p:u1', 'p:u2', 'together']);
  });
});

describe('jarHistory', () => {
  test('the jar\'s entries, newest first, in every currency', () => {
    expect(jarHistory(ENTRIES, 'p:u2').map((x) => x._id)).toEqual(['2', '4', '5']);
    expect(jarHistory(ENTRIES, 'p:u1').map((x) => x._id)).toEqual(['1', '7']);
  });
});

describe('lastAmount', () => {
  test('the latest amount moved the same way in the same jar and currency', () => {
    expect(lastAmount(ENTRIES, 'p:u2', 'deposit', 'RSD')).toBe(5000);
    expect(lastAmount(ENTRIES, 'p:u2', 'withdrawal', 'RSD')).toBe(6000);
    expect(lastAmount(ENTRIES, 'p:u1', 'withdrawal', 'RSD')).toBeNull();
    expect(lastAmount(ENTRIES, 'p:u1', 'deposit', 'EUR')).toBe(50);
  });
});

describe('quickAmounts', () => {
  test('round sums that suit the currency, without repeating the last amount', () => {
    expect(quickAmounts('RSD', 5000)).toEqual([1000, 10000]);
    expect(quickAmounts('RSD', 1000)).toEqual([5000, 10000]);
    expect(quickAmounts('EUR', null)).toEqual([50, 100]);
  });
});
