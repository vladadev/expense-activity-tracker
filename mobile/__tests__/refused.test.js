import { cleanLink, MAX, refusedText, saveRefused, whyOf } from '../src/utils/refused';
import { MAX_WHOLE_DIGITS } from '../src/utils/amountInput';
import { translations } from '../src/i18n/translations';
import fs from 'fs';
import path from 'path';

// The server's own rules, run as they are: through jest's import they would be
// compiled for the phone, with helpers the server's folder does not have.
const server = (() => {
  const module = { exports: {} };
  const file = path.join(__dirname, '../../backend/src/utils/fields.js');
  new Function('module', fs.readFileSync(file, 'utf8'))(module);
  return module.exports;
})();

// What the server would not take, said in the language of the app, and what
// the app does so that it hardly ever comes to that.

const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);
const no = (data, status = 400) => ({ response: { status, data } });
const takes = (rule, value) => {
  try {
    server.read({ x: value }, { x: rule });
    return true;
  } catch {
    return false;
  }
};

describe('the limits of the fields', () => {
  it('are the ones the server has', () => {
    for (const [field, max] of Object.entries(MAX)) expect([field, max]).toEqual([field, server.MAX[field]]);
    const most = Number(`${'9'.repeat(MAX_WHOLE_DIGITS)}.99`);
    expect(takes(server.amount, most)).toBe(true);
    expect(takes(server.amount, most + 1)).toBe(false);
  });
});

describe('cleanLink', () => {
  it('leaves an address as it is, with or without the beginning', () => {
    for (const s of ['https://temu.com/a?b=c', 'www.gigatron.rs', 'temu.com', 'shop.rs:8080/x', '']) expect(cleanLink(` ${s} `)).toBe(s);
  });

  it('takes the address out of what a shop shares', () => {
    expect(cleanLink('Pogledaj ovo! https://share.temu.com/abc na sniženju')).toBe('https://share.temu.com/abc');
  });

  it('is null when there is no address in it', () => {
    for (const s of ['kod kuće', 'tel:123', 'file:///x', 'mailto:a@b.rs']) expect(cleanLink(s)).toBeNull();
  });

  it('never lets through what the server would refuse', () => {
    for (const s of ['https://x.rs', 'x.rs', 'a b', 'tel:1', 'intent://x', 'see http://x.rs/y z', 'http:/x', 'x:y', 'data:text/html,x', 'a.b:c']) {
      const link = cleanLink(s);
      if (link !== null) expect([s, takes(server.link, link)]).toEqual([s, true]);
      else expect([s, takes(server.link, s)]).toEqual([s, false]);
    }
  });
});

describe('a refusal', () => {
  it('is said by its reason', () => {
    expect(refusedText(no({ code: 'INVALID', why: 'long', max: 500, error: 'x' }), t)).toBe('invalid.long {"max":500}');
    expect(refusedText(no({ code: 'INVALID', why: 'category', error: 'x' }), t)).toMatch('invalid.category');
    expect(refusedText(no({ code: 'SLOW_DOWN', retryAfter: 61 }, 429), t)).toBe('tooMany {"count":2}');
  });

  it('is left to the screen when the reason is one this app does not know', () => {
    for (const err of [no({ code: 'INVALID', why: 'form' }), no({ error: 'English only' }), no(null, 500), {}, undefined]) {
      expect(refusedText(err, t)).toBeNull();
      expect(saveRefused(err, t)).toBe('toast.saveFailed');
    }
    expect(whyOf({ code: 'INVALID', why: 'toString' })).toBeNull();
  });

  it('of a list or a category can be about its name', () => {
    expect(saveRefused(no({ error: 'x' }, 409), t)).toBe('invalid.taken');
    expect(saveRefused(no({ code: 'INVALID', why: 'name' }), t)).toMatch('invalid.name');
  });

  it('has words in both languages for every reason', () => {
    for (const lang of ['sr', 'en']) {
      for (const why of ['amount', 'large', 'long', 'link', 'date', 'category', 'list', 'name']) {
        expect([lang, why, typeof translations[lang][`invalid.${why}`]]).toEqual([lang, why, 'string']);
      }
      expect(translations[lang]['invalid.long']).toMatch('{max}');
      expect(translations[lang].tooMany).toMatch('{count}');
    }
  });
});
