import { formatNumber } from '../src/i18n/numberFormat';

describe('formatNumber', () => {
  it('groups thousands with a dot in Serbian', () => {
    expect(formatNumber(49720, 'sr')).toBe('49.720');
    expect(formatNumber(1234567, 'sr')).toBe('1.234.567');
  });

  it('groups thousands with a comma in English', () => {
    expect(formatNumber(49720, 'en')).toBe('49,720');
  });

  it('uses the language decimal mark', () => {
    expect(formatNumber(1200.5, 'sr', 2)).toBe('1.200,50');
    expect(formatNumber(1200.5, 'en', 2)).toBe('1,200.50');
  });

  it('leaves small numbers alone and rounds', () => {
    expect(formatNumber(0, 'sr')).toBe('0');
    expect(formatNumber(999, 'sr')).toBe('999');
    expect(formatNumber(1999.6, 'sr')).toBe('2.000');
  });

  it('keeps the sign, but not on a zero', () => {
    expect(formatNumber(-5200, 'sr')).toBe('-5.200');
    expect(formatNumber(-0.2, 'sr')).toBe('0');
  });

  it('falls back to Serbian for an unknown language', () => {
    expect(formatNumber(49720, 'de')).toBe('49.720');
  });
});
