import { blend } from '../src/components/money/parts';

describe('blend', () => {
  test('is opaque and part way from the base to the colour', () => {
    expect(blend('#FF0000', '#000000', 0.5)).toBe('rgb(128, 0, 0)');
    expect(blend('#3B82F6', '#16201C', 0)).toBe('rgb(22, 32, 28)');
    expect(blend('#3B82F6', '#16201C', 1)).toBe('rgb(59, 130, 246)');
  });
  test('falls back to a see-through tint when the base is not a hex colour', () => {
    expect(blend('#FF0000', 'rgba(0,0,0,0.5)', 0.2)).toBe('rgba(255, 0, 0, 0.2)');
  });
});
