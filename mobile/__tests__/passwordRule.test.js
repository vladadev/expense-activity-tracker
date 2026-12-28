import fs from 'fs';
import path from 'path';
import { translations } from '../src/i18n/translations';
import { MIN_PASSWORD, passwordProblem, passwordProgress, passwordRefused } from '../src/utils/passwordRule';
import { CODE_GAP_MS, clock } from '../src/components/ResendLink';

const server = (file) => fs.readFileSync(path.join(__dirname, '../../backend/src/utils', file), 'utf8');

// The server's own check, run as it is, with no leaked passwords in it.
const checkNewPassword = (() => {
  class Invalid extends Error {
    constructor(field, why) {
      super(why);
      this.why = why;
    }
  }
  const module = { exports: {} };
  new Function('module', 'require', server('credentials.js'))(module, () => ({ Invalid, isLeaked: async () => false }));
  return module.exports.checkNewPassword;
})();

test('what the app lets through and stops is what the server does', async () => {
  for (const length of [0, 1, MIN_PASSWORD - 1, MIN_PASSWORD, 128, 129]) {
    const password = 'a'.repeat(length);
    const refused = await checkNewPassword(password, { rules: 2 }).then(() => null, (err) => err.why);
    expect([length, passwordProblem(password)?.key ?? null]).toEqual([length, refused && `invalid.${refused}`]);
  }
});

test('a new code is offered when the server would send one', () => {
  const [, seconds] = server('mailedCodes.js').match(/RESEND_GAP_MS = (\d+) \* 1000/);
  expect(CODE_GAP_MS).toBe(Number(seconds) * 1000);
  expect([clock(60), clock(42), clock(5)]).toEqual(['1:00', '0:42', '0:05']);
});

test('the line under the field: the rule, then what is missing, then a tick', () => {
  expect(passwordProgress('')).toEqual({ key: 'password.rule', params: { min: 12 }, enough: false });
  expect(passwordProgress('12345678')).toEqual({ key: 'password.more', params: { count: 4 }, enough: false });
  expect(passwordProgress('123456789012')).toMatchObject({ key: 'password.enough', enough: true });
  expect(passwordProgress('a'.repeat(129))).toMatchObject({ key: 'invalid.long', enough: false });
});

test('what the server says about a password goes on the password', () => {
  const t = (key, params) => Object.entries(params || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations.sr[key]);
  const no = (data) => ({ response: { status: 400, data } });
  const invalid = (why, more) => passwordRefused(no({ code: 'INVALID', field: 'newPassword', why, ...more }), t);
  expect(invalid('leaked')).toBe('Ova lozinka je na spisku procurelih sa drugih sajtova. Izaberi drugu.');
  expect(invalid('short', { min: 15 })).toBe('Lozinka mora imati bar 15 znakova.');
  expect(invalid('long', { max: 128 })).toBe('Tekst je predugačak: najviše 128 znakova.');
  for (const err of [no({ code: 'INVALID', field: 'title', why: 'long' }), no({ code: 'BAD_CODE' }), {}, undefined, no({ code: 'INVALID', field: 'password', why: 'new one' })]) {
    expect(passwordRefused(err, t)).toBeNull();
  }
});
