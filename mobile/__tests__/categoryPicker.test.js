import { categoryIcon, monogram, plainText } from '../src/utils/categoryIcon';
import { rankCategories, visibleCategories, categoryMonth } from '../src/utils/categoryUsage';
import { formatReceiptStamp } from '../src/i18n/dateFormat';

describe('categoryIcon', () => {
  it.each([
    ['Gorivo', 'fuel'],
    ['Hrana i nabavka za kuću', 'basket'],
    ['Odeća, obuća, Temu, za kuću', 'shirt'],
    ['Stvari za kuću', 'home'],
    ['Trošak aplikacije', 'phone'],
    ['Računi', 'receipt'],
    ['Auto servis', 'wrench'],
    ['Registracija auta', 'car'],
    ['Kućni ljubimci', 'paw'],
    ['Rođendani', 'gift'],
    ['Internet i telefon', 'wifi'],
    ['Vrtić', 'baby'],
    ['Restorani i dostava', 'fork'],
    ['Fuel', 'fuel'],
    ['Edukacija', 'cap'],
    ['Zabava i izlasci', 'cup'],
  ])('%s wears %s', (name, icon) => {
    expect(categoryIcon(name)).toBe(icon);
  });

  it('knows nothing of a name it has no word for', () => {
    expect(categoryIcon('Trafika')).toBeNull();
  });

  it('reads a name without its diacritics', () => {
    expect(plainText('Kućni ljubimci, Đak')).toBe('kucni ljubimci, djak');
  });
});

describe('monogram', () => {
  it('takes the first letters of the words that matter', () => {
    expect(monogram('Trafika')).toBe('T');
    expect(monogram('Kućni ljubimci')).toBe('KL');
    expect(monogram('Kafa i izlasci')).toBe('KI');
    expect(monogram('Đak')).toBe('Đ');
  });
});

const now = new Date('2026-12-10T12:00:00Z');
const e = (category, date, amount = 100, currency = 'RSD', _id) => ({ category, date, amount, currency, _id });

describe('rankCategories', () => {
  const cats = [{ name: 'Gorivo' }, { name: 'Hobi' }, { name: 'Hrana' }, { name: 'Računi' }];

  it('puts the most used first and keeps the household order for the rest', () => {
    const history = [e('Hrana', '2026-12-01'), e('Hrana', '2026-11-20'), e('Računi', '2026-12-02')];
    expect(rankCategories(cats, history, now)).toEqual(['Hrana', 'Računi', 'Gorivo', 'Hobi']);
  });

  it('forgets what is older than the window', () => {
    const history = [e('Hobi', '2025-01-01'), e('Hobi', '2025-01-02')];
    expect(rankCategories(cats, history, now)).toEqual(['Gorivo', 'Hobi', 'Hrana', 'Računi']);
  });
});

describe('visibleCategories', () => {
  const ranked = Array.from({ length: 12 }, (_, i) => `C${i}`);

  it('shows all of them when they fit in eight cells', () => {
    expect(visibleCategories(ranked.slice(0, 8), 'C0')).toEqual({ shown: ranked.slice(0, 8), more: 0 });
  });

  it('shows seven and counts the rest', () => {
    expect(visibleCategories(ranked, 'C1')).toEqual({ shown: ranked.slice(0, 7), more: 5 });
  });

  it('keeps the chosen one in sight', () => {
    const { shown } = visibleCategories(ranked, 'C10');
    expect(shown).toHaveLength(7);
    expect(shown[6]).toBe('C10');
  });
});

describe('categoryMonth', () => {
  const history = [
    e('Gorivo', '2026-12-03T00:00:00.000Z', 5000),
    e('Gorivo', '2026-12-08T00:00:00.000Z', 3200, 'RSD', 'x1'),
    e('Gorivo', '2026-11-15T00:00:00.000Z', 12050),
    e('Gorivo', '2026-12-04T00:00:00.000Z', 40, 'EUR'),
    e('Hobi', '2026-12-04T00:00:00.000Z', 999),
  ];

  it('adds up this month and last, in one currency', () => {
    expect(categoryMonth(history, { category: 'Gorivo', currency: 'RSD', date: '2026-12-10' })).toEqual({ current: 8200, last: 12050 });
  });

  it('leaves out the expense being edited', () => {
    expect(categoryMonth(history, { category: 'Gorivo', currency: 'RSD', date: '2026-12-10', excludeId: 'x1' }).current).toBe(5000);
  });

  it('measures a January expense against December', () => {
    expect(categoryMonth([e('A', '2025-12-31T00:00:00.000Z', 7)], { category: 'A', currency: 'RSD', date: '2026-01-05' })).toEqual({ current: 0, last: 7 });
  });
});

describe('formatReceiptStamp', () => {
  const at = new Date(2026, 11, 9, 5, 42);
  it('prints the day, and the time only for today', () => {
    expect(formatReceiptStamp('2026-12-09', 'sr', at)).toBe('sre 09.12.2026. · 05:42');
    expect(formatReceiptStamp('2026-12-08', 'sr', at)).toBe('uto 08.12.2026.');
    expect(formatReceiptStamp('2026-12-09', 'en')).toBe('Wed Dec 9, 2026');
  });
});
