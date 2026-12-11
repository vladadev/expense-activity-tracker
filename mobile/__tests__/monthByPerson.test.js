import { monthByPerson } from '../src/utils/monthByPerson';

const vlada = { _id: 'v', name: 'Vladimir' };
const tijana = { _id: 't', name: 'Tijana' };
const people = [vlada, tijana];

const expenses = [
  { amount: 30000, currency: 'RSD', owner: { _id: 'v', name: 'Vladimir' }, type: 'together' },
  { amount: 22100, currency: 'RSD', owner: { _id: 'v', name: 'Vladimir' }, type: 'personal' },
  { amount: 42220, currency: 'RSD', owner: { _id: 't', name: 'Tijana' }, type: 'personal' },
  { amount: 50, currency: 'EUR', owner: { _id: 't', name: 'Tijana' }, type: 'personal' },
];
const income = [
  { amount: 80000, currency: 'RSD', owner: { _id: 'v', name: 'Vladimir' } },
  { amount: 63000, currency: 'RSD', owner: 't' },
];

describe('monthByPerson', () => {
  it('puts whoever is looking first, then the others in join order', () => {
    const rows = monthByPerson({ expenses, income, people, viewerId: 't', currency: 'RSD' });
    expect(rows.map((r) => [r.id, r.isViewer])).toEqual([
      ['t', true],
      ['v', false],
    ]);
  });

  it('counts what each person entered, personal and shared, in the shown currency only', () => {
    const [me, other] = monthByPerson({ expenses, income, people, viewerId: 'v', currency: 'RSD' });
    expect(me).toMatchObject({ name: 'Vladimir', spent: 52100, earned: 80000, left: 27900 });
    expect(other).toMatchObject({ name: 'Tijana', spent: 42220, earned: 63000, left: 20780 });
  });

  it('is empty for a household of one, so the card stays as it was', () => {
    expect(monthByPerson({ expenses, income, people: [vlada], viewerId: 'v', currency: 'RSD' })).toEqual([]);
  });

  it('shows a member with nothing entered as zero rather than leaving them out', () => {
    const rows = monthByPerson({ expenses: [], income: [], people, viewerId: 'v', currency: 'RSD' });
    expect(rows.map((r) => [r.name, r.spent, r.left])).toEqual([
      ['Vladimir', 0, 0],
      ['Tijana', 0, 0],
    ]);
  });
});
