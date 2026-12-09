import { cleanAmount, amountDisplay, MAX_WHOLE_DIGITS } from '../src/utils/amountInput';

// What a form holds is what parseFloat can read; what it shows is money.

describe('cleanAmount', () => {
  // The bug this exists for: parseFloat("1569,50") is 1569.
  it('takes a comma as the decimal point', () => {
    expect(cleanAmount('1569,50')).toBe('1569.50');
    expect(parseFloat(cleanAmount('1569,50'))).toBe(1569.5);
  });

  it('keeps one separator and two decimals', () => {
    expect(cleanAmount('12.3.4')).toBe('12.34');
    expect(cleanAmount('12.345')).toBe('12.34');
  });

  it('drops what the decimal pad offers but an amount cannot have', () => {
    expect(cleanAmount('-1 5')).toBe('15');
  });

  it('reads a leading separator as nought point', () => {
    expect(cleanAmount(',5')).toBe('0.5');
  });

  it('drops leading zeros but keeps the one before a point', () => {
    expect(cleanAmount('007')).toBe('7');
    expect(cleanAmount('0')).toBe('0');
    expect(cleanAmount('0.50')).toBe('0.50');
  });

  it('stops at a length no household amount reaches', () => {
    expect(cleanAmount('1'.repeat(14))).toHaveLength(MAX_WHOLE_DIGITS);
  });

  it('leaves an amount opened for editing as it was', () => {
    expect(cleanAmount(String(1569.5))).toBe('1569.5');
    expect(cleanAmount('')).toBe('');
  });
});

describe('amountDisplay', () => {
  it('shows an empty field as faded nought', () => {
    expect(amountDisplay('', 'sr')).toEqual({ typed: '', ghost: '0,00' });
    expect(amountDisplay('', 'en')).toEqual({ typed: '', ghost: '0.00' });
  });

  it('groups thousands and fades the decimals still to come', () => {
    expect(amountDisplay('1569', 'sr')).toEqual({ typed: '1.569', ghost: ',00' });
    expect(amountDisplay('1569', 'en')).toEqual({ typed: '1,569', ghost: '.00' });
  });

  it('fills the decimals in as they are typed', () => {
    expect(amountDisplay('1569.', 'sr')).toEqual({ typed: '1.569,', ghost: '00' });
    expect(amountDisplay('1569.5', 'sr')).toEqual({ typed: '1.569,5', ghost: '0' });
    expect(amountDisplay('1569.55', 'en')).toEqual({ typed: '1,569.55', ghost: '' });
  });

  it('groups a large amount all the way', () => {
    expect(amountDisplay('1234567', 'sr').typed).toBe('1.234.567');
  });
});
