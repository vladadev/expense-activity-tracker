import { emptyHistory, recordSeen, suggest, restoreTarget, restoreOnSubmit } from '../src/utils/listHistory';

// What a list has had before, so "Mle" can offer "Mleveno meso" in one tap.
// Built from every item the phone sees in the list, not only the ones it
// added, so both phones end up offering much the same.

const now = new Date('2026-12-11T10:00:00Z');
const later = new Date('2026-12-12T10:00:00Z');
const item = (id, title, extra = {}) => ({ _id: id, title, purchased: false, notes: '', link: '', price: null, currency: null, ...extra });

describe('recordSeen', () => {
  it('counts a new item once, and not again when seen again', () => {
    const jaja = item('1', 'Jaja');
    const once = recordSeen(emptyHistory(), [jaja], now);
    const twice = recordSeen(once, [jaja], later);
    expect(twice.entries.jaja.count).toBe(1);
  });

  it('counts an item that was bought and is back on the list', () => {
    let h = recordSeen(emptyHistory(), [item('1', 'Jaja')], now);
    h = recordSeen(h, [item('1', 'Jaja', { purchased: true })], now);
    h = recordSeen(h, [item('1', 'Jaja')], later);
    expect(h.entries.jaja.count).toBe(2);
  });

  it('counts a new item of the same name, whatever its case or accents', () => {
    let h = recordSeen(emptyHistory(), [item('1', 'Mlečni kakao')], now);
    h = recordSeen(h, [item('2', 'mlecni KAKAO')], later);
    expect(h.entries['mlecni kakao'].count).toBe(2);
  });

  it('keeps the latest note', () => {
    let h = recordSeen(emptyHistory(), [item('1', 'Jaja', { notes: '10 kom' })], now);
    h = recordSeen(h, [item('1', 'Jaja', { notes: '20 kom' })], later);
    expect(h.entries.jaja.notes).toBe('20 kom');
  });

  it('returns the same history when nothing changed', () => {
    const jaja = item('1', 'Jaja');
    const once = recordSeen(emptyHistory(), [jaja], now);
    expect(recordSeen(once, [jaja], later)).toBe(once);
  });

  it('never remembers more than 600 items, dropping the oldest', () => {
    const many = Array.from({ length: 700 }, (_, i) => item(`id-${i}`, `Stvar ${i}`));
    const h = recordSeen(emptyHistory(), many, now);
    expect(Object.keys(h.seen)).toHaveLength(600);
    expect(h.seen['id-699']).toBe(false);
    expect(h.seen['id-0']).toBeUndefined();
  });
});

describe('suggest', () => {
  const entry = (title, count, lastAt = '2026-12-01T00:00:00Z') => ({ title, count, notes: '', link: '', price: null, currency: null, lastAt });
  const history = {
    entries: {
      'mleveno meso': entry('Mleveno meso', 6),
      'mlevena kafa': entry('Mlevena kafa', 4),
      'mlecni kakao': entry('Mlečni kakao', 1),
      mleko: entry('Mleko', 9),
      'kafa za kucu': entry('Kafa za kuću', 2),
    },
    seen: {},
  };
  const open = [item('m', 'Mleko')];

  it('offers what this list has had, most often first', () => {
    expect(suggest(history, 'mle', open).map((s) => s.title)).toEqual(['Mleveno meso', 'Mlevena kafa', 'Mlečni kakao']);
  });

  it('carries the count', () => {
    expect(suggest(history, 'mle', open)[0].count).toBe(6);
  });

  it('does not offer what is already on the list, however it is typed', () => {
    expect(suggest(history, 'mleko', open)).toEqual([]);
  });

  it('matches the start of any word', () => {
    expect(suggest(history, 'kuc', open).map((s) => s.title)).toEqual(['Kafa za kuću']);
  });

  it('waits for two letters', () => {
    expect(suggest(history, 'm', [])).toEqual([]);
  });

  it('stops at the limit', () => {
    expect(suggest(history, 'mle', [], 2)).toHaveLength(2);
  });
});

describe('restoreTarget', () => {
  it('finds the bought item to bring back instead of a copy', () => {
    const bought = item('j', 'Jaja', { purchased: true, notes: '10 kom' });
    expect(restoreTarget({ title: 'jaja' }, [item('m', 'Mleko'), bought])).toBe(bought);
  });

  it('is nothing when the list never had it', () => {
    expect(restoreTarget({ title: 'Jaja' }, [item('m', 'Mleko')])).toBeNull();
  });
});

// Typing the name and pressing Enter is the fast path the bar is built for, so
// it must do what tapping the suggestion does: "jaja" brings the bought "Jaja"
// back rather than leaving it in Kupljeno beside a second one.
describe('restoreOnSubmit', () => {
  const bought = item('j', 'Jaja', { purchased: true, notes: '10 kom' });
  const listItems = [item('m', 'Mleko'), bought];

  it('brings back the bought item when only its name was typed', () => {
    expect(restoreOnSubmit({ title: 'jaja', price: null, link: '' }, null, listItems)).toBe(bought);
  });

  it('adds a new one when a price, a link or a reminder came with it', () => {
    expect(restoreOnSubmit({ title: 'jaja', price: 250, link: '' }, null, listItems)).toBeNull();
    expect(restoreOnSubmit({ title: 'jaja', price: null, link: 'https://x.rs' }, null, listItems)).toBeNull();
    expect(restoreOnSubmit({ title: 'jaja', price: null, link: '' }, new Date(), listItems)).toBeNull();
  });

  it('is nothing when the list never had it', () => {
    expect(restoreOnSubmit({ title: 'Hleb', price: null, link: '' }, null, listItems)).toBeNull();
  });
});
