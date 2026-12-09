import { categoryColor, CATEGORY_PALETTE } from '../src/utils/categoryColor';
import { PALETTE as PERSON_PALETTE } from '../src/utils/personColor';

const CATEGORIES = [{ name: 'Gorivo' }, { name: 'Hobi' }, { name: 'Hrana i nabavka za kuću' }];

describe('categoryColor', () => {
  it('is the same for a category wherever it is asked', () => {
    expect(categoryColor('Hrana i nabavka za kuću', CATEGORIES)).toBe(CATEGORY_PALETTE[2]);
    expect(categoryColor('hrana i nabavka za kuću ', CATEGORIES)).toBe(CATEGORY_PALETTE[2]);
  });

  it('gives neighbouring categories different colours', () => {
    const colours = CATEGORIES.map((c) => categoryColor(c.name, CATEGORIES));
    expect(new Set(colours).size).toBe(colours.length);
  });

  it('never uses the colours of the first two people', () => {
    expect(CATEGORY_PALETTE).not.toContain(PERSON_PALETTE[0]);
    expect(CATEGORY_PALETTE).not.toContain(PERSON_PALETTE[1]);
  });

  it('falls back to a stable colour for an unknown category', () => {
    const a = categoryColor('Nepoznato', CATEGORIES);
    expect(CATEGORY_PALETTE).toContain(a);
    expect(categoryColor('Nepoznato', [])).toBe(a);
  });
});
