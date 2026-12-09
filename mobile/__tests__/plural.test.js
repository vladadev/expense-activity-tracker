import { pluralForm } from '../src/i18n/plural';

describe('pluralForm', () => {
  it('follows Serbian: one, few, other', () => {
    expect([1, 21, 101].map((n) => pluralForm(n, 'sr'))).toEqual(['one', 'one', 'one']);
    expect([2, 3, 4, 22, 34].map((n) => pluralForm(n, 'sr'))).toEqual(['few', 'few', 'few', 'few', 'few']);
    expect([0, 5, 11, 12, 14, 20, 111].map((n) => pluralForm(n, 'sr'))).toEqual(
      ['other', 'other', 'other', 'other', 'other', 'other', 'other']
    );
  });

  it('follows English: one and other', () => {
    expect(pluralForm(1, 'en')).toBe('one');
    expect(pluralForm(2, 'en')).toBe('other');
    expect(pluralForm(21, 'en')).toBe('other');
  });
});
