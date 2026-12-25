import { parseNumberToken, parseQuickAdd, reminderChoices } from '../src/utils/quickAdd';

// One typed line instead of a form: the name, and if it ends in a price, the
// price; a pasted link goes to the link. What is not a price stays in the name.

describe('parseNumberToken', () => {
  it('reads plain and grouped whole numbers', () => {
    expect(parseNumberToken('3200')).toBe(3200);
    expect(parseNumberToken('3.200')).toBe(3200);
  });

  it('takes the last of two separators as the decimal mark', () => {
    expect(parseNumberToken('1.569,50')).toBe(1569.5);
    expect(parseNumberToken('1,569.50')).toBe(1569.5);
  });

  it('reads one separator before one or two digits as decimals', () => {
    expect(parseNumberToken('1569,50')).toBe(1569.5);
    expect(parseNumberToken('3,2')).toBe(3.2);
  });

  it('is not a number when anything else is attached', () => {
    expect(parseNumberToken('1,5%')).toBeNull();
    expect(parseNumberToken('28cm')).toBeNull();
    expect(parseNumberToken('')).toBeNull();
  });
});

describe('parseQuickAdd', () => {
  it('takes the last number as the price and keeps the rest as the name', () => {
    expect(parseQuickAdd('Tiganj 28 cm 3200')).toEqual({ title: 'Tiganj 28 cm', price: 3200, currency: null, link: null });
  });

  it('reads a currency glued to the number or written after it', () => {
    expect(parseQuickAdd('Patike 15€')).toMatchObject({ title: 'Patike', price: 15, currency: 'EUR' });
    expect(parseQuickAdd('Kafa 450 din')).toMatchObject({ title: 'Kafa', price: 450, currency: 'RSD' });
    expect(parseQuickAdd('Kafa 450din')).toMatchObject({ title: 'Kafa', price: 450, currency: 'RSD' });
  });

  it('leaves in the name a number that cannot be a price', () => {
    for (const line of ['Šifra 12345678901234', 'Kod 1.569,501', 'Vijak 10000000000']) {
      expect(parseQuickAdd(line)).toMatchObject({ title: line, price: null });
    }
    expect(parseQuickAdd('Stan 9999999999')).toMatchObject({ title: 'Stan', price: 9999999999 });
  });

  // The rule is "the last number", so this one does misfire; the chip's ×
  // puts it back. Pinned so a change to the rule is a decision, not a slip.
  it('takes a trailing number even when it was part of the name', () => {
    expect(parseQuickAdd('Tiganj 28')).toMatchObject({ title: 'Tiganj', price: 28 });
  });

  it('never leaves the name empty', () => {
    expect(parseQuickAdd('3200')).toMatchObject({ title: '3200', price: null });
  });

  it('leaves a percentage in the name', () => {
    expect(parseQuickAdd('Mleko 1,5%')).toMatchObject({ title: 'Mleko 1,5%', price: null });
  });

  it('moves a pasted link out of the name', () => {
    expect(parseQuickAdd('Lampa https://ikea.rs/x 12490')).toEqual({
      title: 'Lampa',
      price: 12490,
      currency: null,
      link: 'https://ikea.rs/x',
    });
    expect(parseQuickAdd('Lampa www.ikea.rs/x')).toMatchObject({ title: 'Lampa', link: 'www.ikea.rs/x', price: null });
  });

  it('reads no price where prices are off', () => {
    expect(parseQuickAdd('Kupiti 2', { prices: false })).toMatchObject({ title: 'Kupiti 2', price: null });
  });

  it('collapses stray spaces', () => {
    expect(parseQuickAdd('  Set   noževa  ')).toMatchObject({ title: 'Set noževa', price: null });
  });
});

describe('reminderChoices', () => {
  it('offers tonight at 20:00 and tomorrow at 09:00 during the day', () => {
    const choices = reminderChoices(new Date(2026, 11, 11, 10, 0));
    expect(choices.map((c) => c.key)).toEqual(['tonight', 'tomorrowMorning']);
    expect(choices[0].at).toEqual(new Date(2026, 11, 11, 20, 0));
    expect(choices[1].at).toEqual(new Date(2026, 11, 12, 9, 0));
  });

  it('stops offering tonight at 19:30', () => {
    const choices = reminderChoices(new Date(2026, 11, 11, 19, 30));
    expect(choices.map((c) => c.key)).toEqual(['tomorrowMorning']);
  });

  it('rolls tomorrow over the end of the year', () => {
    const choices = reminderChoices(new Date(2026, 11, 31, 22, 0));
    expect(choices).toEqual([{ key: 'tomorrowMorning', at: new Date(2027, 0, 1, 9, 0) }]);
  });
});
