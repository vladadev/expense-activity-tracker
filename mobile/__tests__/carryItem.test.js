import { dropTarget, carryOutcome, shiftInSection, lineAt } from '../src/utils/carryItem';

// Root (no heading) holds r1; then Kuhinja (k1 k2 k3), Kupatilo (p1), Dnevna (folded).
const heads = [
  { sectionId: 'kuh', top: 100, height: 48 },
  { sectionId: 'kup', top: 330, height: 48 },
  { sectionId: 'dne', top: 450, height: 48, folded: true },
];
const rows = [
  { id: 'r1', sectionId: 'root', top: 40, height: 54 },
  { id: 'k1', sectionId: 'kuh', top: 148, height: 54 },
  { id: 'k2', sectionId: 'kuh', top: 202, height: 70 },
  { id: 'k3', sectionId: 'kuh', top: 272, height: 54 },
  { id: 'p1', sectionId: 'kup', top: 378, height: 54 },
];
const at = (carriedId, centerY) => dropTarget({ rows, heads, rootId: 'root', carriedId, centerY });

describe('dropTarget', () => {
  it('inside its own section, counts the rows above the centre', () => {
    expect(at('k3', 160)).toEqual({ sectionId: 'kuh', index: 0, onHeader: false });
    expect(at('k3', 230)).toEqual({ sectionId: 'kuh', index: 1, onHeader: false });
    expect(at('k3', 240)).toEqual({ sectionId: 'kuh', index: 2, onHeader: false });
    expect(at('k1', 300)).toEqual({ sectionId: 'kuh', index: 2, onHeader: false });
  });

  it('a centre over another heading lands at that section’s end', () => {
    expect(at('k2', 350)).toEqual({ sectionId: 'kup', index: 1, onHeader: true });
  });

  it('inside another section, a place among its rows', () => {
    expect(at('k2', 390)).toEqual({ sectionId: 'kup', index: 0, onHeader: false });
    expect(at('k2', 420)).toEqual({ sectionId: 'kup', index: 1, onHeader: false });
  });

  it('a folded section only takes it at the end, as on its heading', () => {
    expect(at('k2', 520)).toEqual({ sectionId: 'dne', index: 0, onHeader: true });
  });

  it('above the first heading is the list itself, with no section', () => {
    expect(at('k2', 20)).toEqual({ sectionId: 'root', index: 0, onHeader: false });
    expect(at('k2', 80)).toEqual({ sectionId: 'root', index: 1, onHeader: false });
  });
});

const sections = [
  { id: 'root', open: [{ _id: 'r1' }] },
  { id: 'kuh', open: [{ _id: 'k1' }, { _id: 'k2' }, { _id: 'k3' }] },
  { id: 'kup', open: [{ _id: 'p1' }] },
];

describe('carryOutcome', () => {
  it('a new place in the same section is a reorder of that section', () => {
    expect(carryOutcome(sections, 'k3', { sectionId: 'kuh', index: 0 })).toEqual({
      kind: 'reorder',
      fromSectionId: 'kuh',
      toSectionId: 'kuh',
      ids: ['k3', 'k1', 'k2'],
    });
  });

  it('the same place is nothing', () => {
    expect(carryOutcome(sections, 'k2', { sectionId: 'kuh', index: 1 })).toEqual({ kind: 'none' });
  });

  it('another section is a move, with both orders', () => {
    expect(carryOutcome(sections, 'k2', { sectionId: 'kup', index: 0 })).toEqual({
      kind: 'move',
      fromSectionId: 'kuh',
      toSectionId: 'kup',
      ids: ['k2', 'p1'],
      fromIds: ['k1', 'k3'],
      fromIndex: 1,
    });
  });

  it('when the list is sorted by price, a reorder is refused and a move keeps no order', () => {
    expect(carryOutcome(sections, 'k3', { sectionId: 'kuh', index: 0 }, 'price')).toEqual({ kind: 'byPrice' });
    expect(carryOutcome(sections, 'k2', { sectionId: 'kup', index: 0 }, 'price')).toEqual({
      kind: 'move',
      fromSectionId: 'kuh',
      toSectionId: 'kup',
      ids: null,
      fromIds: null,
      fromIndex: 1,
    });
  });

  it('a section that is not on the list gives nothing', () => {
    expect(carryOutcome(sections, 'k2', { sectionId: 'gone', index: 0 })).toEqual({ kind: 'none' });
  });
});

describe('shiftInSection', () => {
  // Rows step aside by the carried row's height to open the gap.
  it('rows between the start and the target move by one row', () => {
    // carried at 3, target 1: rows 1 and 2 move down
    expect([0, 1, 2].map((p) => shiftInSection(p, 3, 1))).toEqual([0, 1, 1]);
    // carried at 0, target 2: rows 1 and 2 move up
    expect([1, 2, 3].map((p) => shiftInSection(p, 0, 2))).toEqual([-1, -1, 0]);
  });
});

describe('lineAt', () => {
  const layout = { rows, heads };
  it('marks the top of the row it would land before, in another section', () => {
    expect(lineAt(layout, { sectionId: 'root', index: 0, onHeader: false }, 'k2')).toBe(39);
  });
  it('after the last row, marks its bottom', () => {
    expect(lineAt(layout, { sectionId: 'kup', index: 1, onHeader: false }, 'k2')).toBe(431);
  });
  it('over a heading there is no line: the heading lights up instead', () => {
    expect(lineAt(layout, { sectionId: 'kup', index: 1, onHeader: true }, 'k2')).toBeNull();
  });
  it('an empty section gets the line under its heading', () => {
    const bare = { rows: rows.filter((r) => r.sectionId !== 'kup'), heads };
    expect(lineAt(bare, { sectionId: 'kup', index: 0, onHeader: false }, 'k2')).toBe(384);
  });
  it('the carried row itself is not counted', () => {
    expect(lineAt(layout, { sectionId: 'kuh', index: 1, onHeader: false }, 'k1')).toBe(271);
  });
});
