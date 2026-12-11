import {
  childrenOf,
  subtreeIds,
  findCategory,
  sortOpen,
  sumOf,
  listSummary,
  homeGroups,
  sectionsOf,
  boughtOf,
  soonTasks,
  resolveTarget,
  targetLabel,
  targetOf,
  pickTarget,
  isPendingId,
} from '../src/utils/listModel';
import { listColor, listGlyph } from '../src/utils/listLook';
import { CATEGORY_PALETTE } from '../src/utils/categoryColor';

// The redesigned Lists tab reads everything it shows from these: a list's
// summary on the home, its sections when opened, what is coming up on To-Do.

const stan = { _id: 'stan', name: 'Za stan', parent: null, order: 0 };
const kuhinja = { _id: 'kuh', name: 'Kuhinja', parent: 'stan', order: 0 };
const kupatilo = { _id: 'kup', name: 'Kupatilo', parent: 'stan', order: 1 };
const namirnice = { _id: 'nam', name: 'Namirnice', parent: null, order: 1 };
const prazna = { _id: 'empty', name: 'Prazna', parent: null, order: 2 };
const gotovo = { _id: 'done', name: 'Gotovo', parent: null, order: 3 };
const wishlist = [stan, kuhinja, kupatilo, namirnice, prazna, gotovo];

const item = (id, category, extra = {}) => ({
  _id: id,
  category,
  title: id,
  price: null,
  currency: null,
  purchased: false,
  purchasedAt: null,
  order: 0,
  ...extra,
});

const lampa = item('Lampa', 'stan', { price: 12490, currency: 'RSD' });
const tiganj = item('Tiganj', 'kuh', { price: 3200, currency: 'RSD', order: 1 });
const nozevi = item('Set noževa', 'kuh', { price: 7990, currency: 'RSD', order: 0 });
const posude = item('Posude', 'kuh', { order: 2 });
const peskir = item('Peškir', 'kup', { price: 20, currency: 'EUR' });
const drzac = item('Držač', 'kup', { price: 2890, currency: 'RSD', purchased: true, purchasedAt: '2026-12-10T10:00:00Z' });
const sapun = item('Sapun', 'kup', { purchased: true, purchasedAt: '2026-12-11T08:00:00Z' });
const mleko = item('Mleko', 'nam');
const hleb = item('Hleb', 'done', { purchased: true, purchasedAt: '2026-12-09T08:00:00Z' });
const items = [lampa, tiganj, nozevi, posude, peskir, drzac, sapun, mleko, hleb];

describe('the tree', () => {
  it('lists a list’s sections in their order', () => {
    expect(childrenOf(wishlist, 'stan').map((c) => c._id)).toEqual(['kuh', 'kup']);
  });

  it('gathers a list and its sections', () => {
    expect(subtreeIds(wishlist, 'stan').sort()).toEqual(['kuh', 'kup', 'stan']);
  });
});

describe('findCategory', () => {
  const putovanje = { _id: 'put', name: 'Putovanje', parent: null, order: 4 };

  it('finds by id', () => {
    expect(findCategory([...wishlist, putovanje], { id: 'put', name: 'Putovanje', parent: null })).toBe(putovanje);
  });

  // A list made offline is "temp-cat-1" until the server names it.
  it('finds a list made offline after its id has changed', () => {
    expect(findCategory([...wishlist, putovanje], { id: 'temp-cat-1', name: 'Putovanje', parent: null })).toBe(putovanje);
  });

  it('does not guess for a real id that is gone', () => {
    expect(findCategory(wishlist, { id: 'gone', name: 'Za stan', parent: null })).toBeNull();
  });
});

describe('sortOpen', () => {
  it('sorts by price, dearest first and unpriced last', () => {
    expect(sortOpen([tiganj, posude, nozevi], 'price').map((i) => i._id)).toEqual(['Set noževa', 'Tiganj', 'Posude']);
  });

  it('keeps the manual order otherwise', () => {
    expect(sortOpen([tiganj, posude, nozevi], 'manual').map((i) => i._id)).toEqual(['Set noževa', 'Tiganj', 'Posude']);
    expect(sortOpen([posude, tiganj], 'manual').map((i) => i._id)).toEqual(['Tiganj', 'Posude']);
  });
});

describe('sumOf', () => {
  it('adds the most common currency only, and leaves a euro item out', () => {
    expect(sumOf([lampa, tiganj, peskir, posude])).toEqual({ amount: 15690, currency: 'RSD' });
  });

  it('is nothing when nothing has a price', () => {
    expect(sumOf([posude, mleko])).toBeNull();
  });

  it('skips bought items', () => {
    expect(sumOf([drzac])).toBeNull();
  });

  it('sums the app’s own currency when it ties with another', () => {
    const sofa = { _id: 's', title: 'Sofa', price: 30000, currency: 'RSD' };
    const stolica = { _id: 'c', title: 'Stolica', price: 25, currency: 'USD' };
    expect(sumOf([stolica, sofa], 'RSD')).toEqual({ amount: 30000, currency: 'RSD' });
  });

  it('passes the app’s currency down to sections and list summaries', () => {
    const list = { _id: 'L', name: 'Setnja' };
    const both = [
      { _id: 'c', title: 'Stolica', price: 25, currency: 'USD', category: 'L' },
      { _id: 's', title: 'Sofa', price: 30000, currency: 'RSD', category: 'L' },
    ];
    expect(listSummary(list, [list], both, { preferred: 'RSD' }).sum).toEqual({ amount: 30000, currency: 'RSD' });
    expect(sectionsOf(list, [list], both, 'manual', 'RSD')[0].sum).toEqual({ amount: 30000, currency: 'RSD' });
  });
});

describe('listSummary', () => {
  const summary = listSummary(stan, wishlist, items);

  it('counts the items in its sections too', () => {
    expect(summary).toMatchObject({ open: 5, done: 2, total: 7 });
    expect(summary.progress).toBeCloseTo(2 / 7);
  });

  it('previews the first open items, the list’s own first', () => {
    expect(summary.preview).toEqual(['Lampa', 'Set noževa', 'Tiganj']);
    expect(summary.more).toBe(2);
  });

  it('sums what is still to buy', () => {
    expect(summary.sum).toEqual({ amount: 23680, currency: 'RSD' });
  });

  it('is empty for an empty list', () => {
    expect(listSummary(prazna, wishlist, items)).toMatchObject({ open: 0, done: 0, total: 0, sum: null, preview: [], more: 0, progress: 0 });
  });
});

describe('homeGroups', () => {
  it('puts a list with everything bought among the finished, and keeps an empty one', () => {
    const groups = homeGroups([stan, namirnice, prazna, gotovo], wishlist, items);
    expect(groups.active.map((c) => c._id)).toEqual(['stan', 'nam', 'empty']);
    expect(groups.finished.map((c) => c._id)).toEqual(['done']);
  });
});

describe('sectionsOf', () => {
  const sections = sectionsOf(stan, wishlist, items, 'manual');

  it('starts with the list’s own items, without a name', () => {
    expect(sections[0]).toMatchObject({ id: 'stan', name: null, count: 1 });
    expect(sections[0].open.map((i) => i._id)).toEqual(['Lampa']);
  });

  it('follows with each section, its open items, count and sum', () => {
    expect(sections.map((s) => s.name)).toEqual([null, 'Kuhinja', 'Kupatilo']);
    expect(sections[1].open.map((i) => i._id)).toEqual(['Set noževa', 'Tiganj', 'Posude']);
    expect(sections[1]).toMatchObject({ count: 3, sum: { amount: 11190, currency: 'RSD' } });
    expect(sections[2].sum).toEqual({ amount: 20, currency: 'EUR' });
  });

  it('sorts inside each section by price when asked', () => {
    expect(sectionsOf(stan, wishlist, items, 'price')[1].open.map((i) => i._id)).toEqual(['Set noževa', 'Tiganj', 'Posude']);
  });
});

describe('boughtOf', () => {
  it('lists what was bought anywhere in the list, newest first', () => {
    expect(boughtOf(stan, wishlist, items).map((i) => i._id)).toEqual(['Sapun', 'Držač']);
  });
});

describe('soonTasks', () => {
  const papiri = { _id: 'pap', name: 'Papiri', parent: null, order: 0 };
  const todo = [papiri];
  const now = new Date(2026, 11, 11, 10, 0);
  const at = (d, h) => new Date(2026, 11, d, h, 0).toISOString();
  const struja = item('Platiti struju', 'pap', { reminderEnabled: true, reminderAt: at(11, 18) });
  const registracija = item('Registracija', 'pap', { reminderEnabled: true, reminderAt: at(14, 13) });
  const kasni = item('Kasni', 'pap', { reminderEnabled: true, reminderAt: at(10, 9) });
  const uradjeno = item('Urađeno', 'pap', { reminderEnabled: true, reminderAt: at(11, 12), purchased: true });
  const bezPodsetnika = item('Bez podsetnika', 'pap');
  const izListeZelja = item('Poklon', 'nam', { reminderEnabled: true, reminderAt: at(11, 12) });

  const soon = soonTasks(todo, [registracija, struja, kasni, uradjeno, bezPodsetnika, izListeZelja], now);

  it('gathers open To-Do tasks with a reminder, soonest first', () => {
    expect(soon.map((s) => s.item._id)).toEqual(['Kasni', 'Platiti struju', 'Registracija']);
    expect(soon[1].listName).toBe('Papiri');
  });

  it('marks today and overdue as urgent', () => {
    expect(soon.map((s) => s.urgent)).toEqual([true, true, false]);
  });
});

describe('targets', () => {
  const toKitchen = { listId: 'stan', sectionId: 'kuh', listName: 'Za stan', sectionName: 'Kuhinja' };
  const toGarage = { listId: 'stan', sectionId: 'gone', listName: 'Za stan', sectionName: 'Garaža' };
  const toGroceries = { listId: 'nam', sectionId: null, listName: 'Namirnice', sectionName: null };

  it('resolves a list and a section', () => {
    expect(resolveTarget(wishlist, toKitchen)).toEqual({ list: stan, section: kuhinja });
  });

  it('falls back to the list when its section is gone', () => {
    expect(resolveTarget(wishlist, toGarage)).toEqual({ list: stan, section: null });
    expect(targetLabel(wishlist, toGarage)).toBe('Za stan');
  });

  it('is nothing when the list itself is gone', () => {
    expect(resolveTarget(wishlist, { ...toGroceries, listId: 'gone' })).toBeNull();
  });

  it('names where things go', () => {
    expect(targetLabel(wishlist, toKitchen)).toBe('Za stan · Kuhinja');
    expect(targetLabel(wishlist, toGroceries)).toBe('Namirnice');
  });
});

describe('listLook', () => {
  it('uses a list’s own colour when it has one', () => {
    expect(listColor({ ...namirnice, color: '#8B5CF6' }, [stan, namirnice])).toBe('#8B5CF6');
  });

  it('otherwise colours by the order the lists were made in', () => {
    // 'nam' sorts before 'stan', as an older ObjectId sorts before a newer one.
    expect(listColor(namirnice, [stan, namirnice])).toBe(CATEGORY_PALETTE[0]);
    expect(listColor(stan, [stan, namirnice])).toBe(CATEGORY_PALETTE[1]);
  });

  it('keeps a list’s colour when the lists are carried into a new order', () => {
    expect(listColor(stan, [namirnice, stan])).toBe(listColor(stan, [stan, namirnice]));
    expect(listColor(namirnice, [namirnice, stan])).toBe(listColor(namirnice, [stan, namirnice]));
  });

  it('draws a picked icon, a guessed one, or the initials', () => {
    expect(listGlyph({ name: 'Bilo šta', icon: 'gift' }).icon).toBe('gift');
    expect(listGlyph(namirnice).icon).toBe('basket');
    expect(listGlyph({ name: 'Trafika' })).toEqual({ icon: null, letters: 'T' });
  });
});

describe('targetOf', () => {
  it('describes a list on its own', () => {
    expect(targetOf(stan)).toEqual({ listId: 'stan', sectionId: null, listName: 'Za stan', sectionName: null });
  });

  it('describes a section of a list', () => {
    expect(targetOf(stan, kuhinja)).toEqual({ listId: 'stan', sectionId: 'kuh', listName: 'Za stan', sectionName: 'Kuhinja' });
  });
});

describe('pickTarget', () => {
  const categories = [stan, kuhinja, kupatilo, namirnice, prazna];
  const lists = [stan, namirnice, prazna];

  it('keeps the saved target while it still exists', () => {
    const saved = targetOf(stan, kupatilo);
    expect(pickTarget(categories, lists, saved)).toEqual(saved);
  });

  it('falls back to the first list when the saved one is gone', () => {
    const saved = { listId: 'gone', sectionId: null, listName: 'Stara', sectionName: null };
    expect(pickTarget(categories, lists, saved)).toEqual(targetOf(stan));
  });

  it('falls back to the first list when nothing was saved', () => {
    expect(pickTarget(categories, lists, null)).toEqual(targetOf(stan));
  });

  it('keeps the list when only its section is gone', () => {
    const saved = { listId: 'stan', sectionId: 'gone', listName: 'Za stan', sectionName: 'Terasa' };
    expect(pickTarget(categories, lists, saved)).toEqual(targetOf(stan));
  });

  it('has no target when there are no lists', () => {
    expect(pickTarget([], [], null)).toBeNull();
  });
});

// A list or section made offline has a stand-in id until the server answers.
// An item sent with that id is refused on replay and dropped by the queue, so
// the bar does not add to it until it has a real one.
describe('isPendingId', () => {
  it('knows a stand-in id from a real one', () => {
    expect(isPendingId('temp-cat-3')).toBe(true);
    expect(isPendingId('6759a1c2e4b0a1b2c3d4e5f6')).toBe(false);
    expect(isPendingId(null)).toBe(false);
  });
});
