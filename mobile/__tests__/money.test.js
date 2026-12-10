import {
  localDateString,
  monthRange,
  yearRange,
  dayOf,
  inRange,
  signedAmount,
  totalsByCurrency,
  summarizeExpenses,
  buildBuckets,
  savingsBalances,
  leadingCurrency,
} from '../src/utils/money';

// Money, Analysis and Savings now work their figures out on the phone from
// three lists, instead of asking the server for each period. These are the
// server's own rules, written once; if they drift from it, every figure in
// the money half of the app is wrong at once.

const V = { _id: 'v', name: 'Vladimir' };
const T = { _id: 't', name: 'Tijana' };

function expense(date, amount, extra = {}) {
  return { date: `${date}T00:00:00.000Z`, amount, currency: 'RSD', type: 'personal', category: 'Hrana', owner: V, ...extra };
}

describe('periods', () => {
  const now = new Date(2026, 11, 9); // 9 December 2026, local

  it('runs a month from its first day to its last', () => {
    expect(monthRange(0, now)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange(-10, now)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('crosses into the year before', () => {
    expect(monthRange(-12, now)).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('runs a year from 1 January to 31 December', () => {
    expect(yearRange(0, now)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(yearRange(-1, now)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('writes a local date without going through UTC', () => {
    expect(localDateString(new Date(2026, 6, 31, 0, 30))).toBe('2026-07-31');
  });
});

describe('which day a record belongs to', () => {
  // The server stores the day at midnight UTC, so the first ten characters
  // are the day it was entered for, whatever the phone's timezone.
  it('reads the day straight off the stored date', () => {
    expect(dayOf({ date: '2026-07-31T00:00:00.000Z' })).toBe('2026-07-31');
  });

  it('keeps both ends of a period', () => {
    const list = [expense('2026-11-30', 1), expense('2026-12-01', 2), expense('2026-12-31', 3), expense('2027-01-01', 4)];
    expect(inRange(list, '2026-12-01', '2026-12-31').map((e) => e.amount)).toEqual([2, 3]);
  });

  it('treats a list that has not been read as empty', () => {
    expect(inRange(null, '2026-12-01', '2026-12-31')).toEqual([]);
  });
});

describe('totals', () => {
  it('counts a savings withdrawal against the total', () => {
    expect(signedAmount('savings', { amount: 100, direction: 'withdrawal' })).toBe(-100);
    expect(signedAmount('savings', { amount: 100, direction: 'deposit' })).toBe(100);
    expect(signedAmount('income', { amount: 100, direction: 'withdrawal' })).toBe(100);
  });

  it('never adds two currencies together', () => {
    const list = [expense('2026-12-01', 1000), expense('2026-12-02', 50, { currency: 'USD' }), expense('2026-12-03', 500)];
    expect(totalsByCurrency('expenses', list)).toEqual({ RSD: 1500, USD: 50 });
  });
});

describe('summarizeExpenses', () => {
  const list = [
    expense('2026-12-01', 1000, { type: 'personal', category: 'Hrana', owner: V }),
    expense('2026-12-02', 600, { type: 'together', category: 'Hrana', owner: T }),
    expense('2026-12-03', 400, { type: 'together', category: 'Gorivo', owner: V }),
  ];
  const s = summarizeExpenses(list);

  it('totals the period and splits it personal against together', () => {
    expect(s.total).toBe(2000);
    expect(s.personalTotal).toBe(1000);
    expect(s.togetherTotal).toBe(1000);
  });

  it('ranks by category, overall and within each half', () => {
    expect(s.byCategory).toEqual({ Hrana: 1600, Gorivo: 400 });
    expect(s.byCategoryPersonal).toEqual({ Hrana: 1000 });
    expect(s.byCategoryTogether).toEqual({ Hrana: 600, Gorivo: 400 });
  });

  it('breaks it down by person', () => {
    expect(s.byOwner.Vladimir).toEqual({ total: 1400, personal: 1000, together: 400 });
    expect(s.byOwner.Tijana).toEqual({ total: 600, personal: 0, together: 600 });
  });
});

describe('buildBuckets', () => {
  const income = [{ date: '2026-12-01T00:00:00.000Z', amount: 100000, currency: 'RSD', owner: V }];
  const savings = [
    { date: '2026-12-02T00:00:00.000Z', amount: 20000, currency: 'RSD', direction: 'deposit', owner: T },
    { date: '2026-12-03T00:00:00.000Z', amount: 5000, currency: 'RSD', direction: 'withdrawal', owner: T },
  ];
  const expenses = [expense('2026-12-04', 30000), expense('2026-12-05', 40, { currency: 'EUR', owner: T })];
  const b = buildBuckets(income, savings, expenses);

  it('puts income, spending and net savings side by side per currency', () => {
    expect(b.byCurrency.RSD).toEqual({ income: 100000, expenses: 30000, netSavings: 15000 });
    expect(b.byCurrency.EUR).toEqual({ income: 0, expenses: 40, netSavings: 0 });
  });

  it('and per person within each currency', () => {
    expect(b.byOwner.RSD.Vladimir).toEqual({ income: 100000, expenses: 30000, netSavings: 0 });
    expect(b.byOwner.RSD.Tijana).toEqual({ income: 0, expenses: 0, netSavings: 15000 });
  });

  // A record just saved names its owner by id until it is read back. It must
  // still count in the household's figure.
  it('counts a record with no owner name in the household, not in a person', () => {
    const fresh = buildBuckets([], [], [expense('2026-12-06', 700, { owner: 'v' })]);
    expect(fresh.byCurrency.RSD.expenses).toBe(700);
    expect(fresh.byOwner.RSD).toBeUndefined();
  });
});

describe('savingsBalances', () => {
  it('matches the server summary: personal per person, together per currency', () => {
    const entries = [
      { amount: 1000, currency: 'RSD', type: 'personal', direction: 'deposit', owner: V },
      { amount: 300, currency: 'RSD', type: 'personal', direction: 'withdrawal', owner: V },
      { amount: 50, currency: 'EUR', type: 'together', direction: 'deposit', owner: T },
    ];
    expect(savingsBalances(entries)).toEqual({ personal: { Vladimir: { RSD: 700 } }, together: { EUR: 50 } });
  });
});

describe('leadingCurrency', () => {
  it('keeps the preferred currency when the period has any of it', () => {
    expect(leadingCurrency([[{ currency: 'USD' }, { currency: 'USD' }, { currency: 'RSD' }]], 'RSD')).toBe('RSD');
  });

  it('otherwise takes the one used most', () => {
    expect(leadingCurrency([[{ currency: 'EUR' }], [{ currency: 'EUR' }, { currency: 'USD' }]], 'RSD')).toBe('EUR');
  });

  it('falls back to the preferred one for an empty period', () => {
    expect(leadingCurrency([[], null], 'RSD')).toBe('RSD');
  });
});

describe('comparableRange', () => {
  const { comparableRange } = require('../src/utils/money');
  const on = (y, m, d) => new Date(y, m - 1, d, 12);

  it('sets a running month against the same days of the one before', () => {
    expect(comparableRange('month', 0, on(2026, 12, 10))).toEqual({ from: '2026-11-01', to: '2026-11-10', partial: true });
  });

  it('stops at the end of a shorter month', () => {
    expect(comparableRange('month', 0, on(2026, 3, 31))).toEqual({ from: '2026-02-01', to: '2026-02-28', partial: false });
  });

  it('sets a January against December of the year before', () => {
    expect(comparableRange('month', 0, on(2027, 1, 5)).to).toBe('2026-12-05');
  });

  it('compares a finished month with the whole one before', () => {
    expect(comparableRange('month', -1, on(2026, 12, 10))).toEqual({ from: '2026-10-01', to: '2026-10-31', partial: false });
  });

  it('sets a running year against last year up to the same date', () => {
    expect(comparableRange('year', 0, on(2026, 12, 10))).toEqual({ from: '2025-01-01', to: '2025-12-10', partial: true });
    expect(comparableRange('year', 0, on(2028, 2, 29)).to).toBe('2027-02-28');
  });

  it('compares a finished year with the whole one before', () => {
    expect(comparableRange('year', -1, on(2026, 12, 10))).toEqual({ from: '2024-01-01', to: '2024-12-31', partial: false });
  });
});
