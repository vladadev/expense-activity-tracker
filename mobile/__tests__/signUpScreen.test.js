import { act, create } from 'react-test-renderer';
import { BackHandler, Keyboard, Text, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LoginPondScreen from '../src/screens/LoginPondScreen';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { clearSession } from '../src/api/session';
import client from '../src/api/client';

// Signing up and a forgotten password on the real screen, with the real
// sign-in state behind it; only the server is made up.
jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn(), identifyUser: jest.fn(), clearUser: jest.fn() }));
jest.mock('expo-device', () => ({ deviceName: 'Galaxy A54', modelName: 'SM-A546B' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../src/components/EmptyState', () => ({ PondPad: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: false, background: '#F4F2EC', surface: '#FFFFFF', border: '#D9D5CA', text: '#14201C', textSecondary: '#5E6B66', primary: '#0E7C66', danger: '#B42318' } }),
}));
jest.mock('../src/context/SettingsContext', () => {
  const { translations } = require('../src/i18n/translations');
  const { pluralForm } = require('../src/i18n/plural');
  const t = (key, params) => {
    const form = params?.count != null ? pluralForm(params.count, 'sr') : 'other';
    const s = (form !== 'other' && translations.sr[`${key}_${form}`]) || translations.sr[key] || key;
    return Object.entries(params || {}).reduce((r, [k, v]) => r.replace(`{${k}}`, v), s);
  };
  return { useSettings: () => ({ t, language: 'sr' }) };
});

const NADA = { id: 'n', name: 'Nada', email: 'nada@primer.rs' };
const PASSWORD = 'tri reci i jos';
const ok = (data = { ok: true }) => ({ status: 200, data });
const no = (status, data = {}) => ({ status, data });
const BAD_CODE = no(400, { code: 'BAD_CODE', error: 'both languages' });
const LEAKED = (field = 'password') => no(400, { code: 'INVALID', field, why: 'leaked', error: 'x' });
const SIGNED_IN = ok({ token: 'T', refreshToken: 'R', user: NADA });

let auth;
let answers;
let sent;
let tree;
let goBack;
const Probe = () => {
  auth = useAuth();
  return auth.user ? null : <LoginPondScreen />;
};
const settle = () => act(async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); });
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
const pressable = (label) =>
  tree.root.findAll((n) => typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || n.props.label === label || n.findAllByType(Text).some((x) => x.props.children === label))).at(-1);
const press = async (label) => {
  await act(async () => { pressable(label).props.onPress(); });
  await settle();
};
// By the picture in front of it, which is all that tells two fields apart here.
const field = (icon) => tree.root.findAll((n) => n.props.icon === icon && typeof n.props.onChangeText === 'function')[0];
const type = async (icon, value) => {
  await act(async () => { field(icon).findByType(TextInput).props.onChangeText(value); });
  await settle();
};
const NAME = 'person-outline';
const EMAIL = 'mail-outline';
const LOCK = 'lock-closed-outline';
const CODE = 'keypad-outline';
const KEY = 'key-outline';
const to = (url) => sent.filter((r) => r.url === url).map((r) => r.body);
const later = (ms) => act(async () => { jest.advanceTimersByTime(ms); });

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  await clearSession();
  sent = [];
  answers = {};
  client.defaults.adapter = async (config) => {
    sent.push({ url: config.url, body: config.data ? JSON.parse(config.data) : null });
    const answer = answers[config.url];
    if (!answer) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...answer };
    if (answer.status >= 400) throw Object.assign(new Error('refused'), { config, response });
    return response;
  };
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, fn) => {
    goBack = fn;
    return { remove: () => {} };
  });
  await act(async () => { tree = create(<AuthProvider><Probe /></AuthProvider>); });
  await settle();
});
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});

describe('signing up', () => {
  const START = '/auth/register/start';
  const FINISH = '/auth/register/finish';
  const form = { name: 'Nada', email: NADA.email, password: PASSWORD, format: 2, rules: 2, lang: 'sr' };
  const fill = async (password = PASSWORD) => {
    await press('Napravi nalog');
    await type(NAME, 'Nada');
    await type(EMAIL, ' nada@primer.rs ');
    await type(LOCK, password);
  };
  const toCode = async () => {
    answers[START] = ok();
    await fill();
    await press('Nastavi');
  };

  test('first asks for a code, with nobody signed in yet', async () => {
    await toCode();
    expect(to(START)).toEqual([form]);
    expect(words()).toContain('Potvrdi mejl');
    expect(words()).toContain('nada@primer.rs');
    expect(words()).toContain('Ako za ovaj mejl već postoji nalog, umesto koda ti stiže poruka o tome.');
    expect(auth.user).toBeNull();
  });

  test('the sixth digit sends by itself, once', async () => {
    await toCode();
    answers[FINISH] = SIGNED_IN;
    await type(CODE, '48293');
    expect(to(FINISH)).toEqual([]);
    await type(CODE, '482931');
    expect(to(FINISH)).toEqual([{ ...form, code: '482931', device: 'Galaxy A54' }]);
    expect(auth.user.id).toBe('n');
  });

  test('a code pasted with spaces around it is whole', async () => {
    await toCode();
    expect(field(CODE).findByType(TextInput).props.maxLength).toBeUndefined();
    answers[FINISH] = SIGNED_IN;
    await type(CODE, ' 482 931 ');
    expect(to(FINISH)[0].code).toBe('482931');
  });

  test('a wrong one stays there to be put right, and says so', async () => {
    await toCode();
    answers[FINISH] = BAD_CODE;
    await type(CODE, '111111');
    expect(words()).toContain('Kod nije tačan ili je istekao. Proveri ga ili zatraži novi.');
    expect(field(CODE).props.value).toBe('111111');
    await type(CODE, '1111119');
    expect(to(FINISH)).toHaveLength(1);
    await type(CODE, '11111');
    expect(words()).not.toContain('Kod nije tačan');
    await type(CODE, '111112');
    expect(to(FINISH)).toHaveLength(2);
  });

  test('a new code can be asked for after a minute, and not before', async () => {
    await toCode();
    expect(words()).toContain('Nov kod za 1:00');
    expect(pressable('Pošalji novi kod')).toBeUndefined();
    await later(18000);
    expect(words()).toContain('Nov kod za 0:42');
    await later(42000);
    await type(CODE, '12');
    await press('Pošalji novi kod');
    expect(to(START)).toEqual([form, form]);
    expect(field(CODE).props.value).toBe('');
    expect(words()).toContain('Nov kod za 1:00');
  });

  test('back to the form keeps what was typed, and the minute goes on for the same address only', async () => {
    await toCode();
    await later(20000);
    await press('Drugi mejl');
    expect([NAME, EMAIL, LOCK].map((i) => field(i).props.value)).toEqual(['Nada', ' nada@primer.rs ', PASSWORD]);
    await press('Nastavi');
    expect(words()).toContain('Nov kod za 0:40');
    // The phone's own back button is a step too, not the way out of it all.
    await act(async () => { goBack(); });
    await type(EMAIL, 'druga@primer.rs');
    await press('Nastavi');
    expect(words()).toContain('Nov kod za 1:00');
    expect(words()).toContain('druga@primer.rs');
  });

  test('a short password is not sent, and the line under it counts', async () => {
    await fill('');
    expect(words()).toContain('Najmanje 12 znakova. Mogu i tri-četiri reči sa razmakom.');
    await type(LOCK, '12345678');
    expect(words()).toContain('Još 4 znaka');
    await press('Nastavi');
    expect(words()).toContain('Lozinka mora imati bar 12 znakova.');
    expect(sent).toEqual([]);
    await type(LOCK, '12345678901');
    expect(words()).toContain('Još 1 znak');
    await type(LOCK, '123456789012');
    expect(words()).toContain('Dovoljno je dugačka');
  });

  test('a leaked one is said on the password, which stays typed', async () => {
    answers[START] = LEAKED();
    await fill();
    await press('Nastavi');
    expect(words()).toContain('Ova lozinka je na spisku procurelih sa drugih sajtova. Izaberi drugu.');
    expect(field(LOCK).props.value).toBe(PASSWORD);
    expect(words()).not.toContain('Potvrdi mejl');
  });

  test('refused only at the end, it goes back to the password', async () => {
    await toCode();
    answers[FINISH] = LEAKED();
    await type(CODE, '482931');
    expect(words()).toContain('Ova lozinka je na spisku');
    expect(field(LOCK).props.value).toBe(PASSWORD);
  });

  test.each([
    ['no connection', undefined, 'Mejl nije poslat. Proveri vezu i pokušaj ponovo.'],
    ['mail not set up', no(503, { error: 'x' }), 'Slanje mejla još nije podešeno na serveru.'],
    ['too many', no(429, { code: 'SLOW_DOWN', retryAfter: 600 }), 'Previše pokušaja. Probaj ponovo za 10 min.'],
  ])('%s is said on the form', async (_, answer, text) => {
    answers[START] = answer;
    await fill();
    await press('Nastavi');
    expect(words()).toContain(text);
    expect(words()).not.toContain('Potvrdi mejl');
  });

  test('without a connection at the end the code stays, and the button sends it again', async () => {
    await toCode();
    await type(CODE, '482931');
    expect(words()).toContain('Nalog nije napravljen.');
    answers[FINISH] = SIGNED_IN;
    await press('Napravi nalog');
    expect(auth.user.id).toBe('n');
  });

  test('a partner’s code is asked with once the account is there', async () => {
    answers[START] = ok();
    await fill();
    await press('Imam kod od partnera');
    await type('ticket-outline', 'k7qx4-mtr8n');
    await press('Nastavi');
    expect(to('/households/join')).toEqual([]);
    answers[FINISH] = SIGNED_IN;
    answers['/households/join'] = { status: 202, data: { request: { status: 'waiting' } } };
    await type(CODE, '482931');
    expect(to('/households/join')).toEqual([{ code: 'K7QX4MTR8N', format: 2 }]);
  });
});

describe('a forgotten password', () => {
  const RESET = '/auth/reset-password';
  const toCode = async () => {
    answers['/auth/forgot-password'] = ok();
    await press('Već imam nalog');
    await press('Zaboravljena lozinka?');
    await type(EMAIL, NADA.email);
    await press('Pošalji kod');
  };

  test('the code waits for the new password, and both go together', async () => {
    await toCode();
    await type(CODE, '482931');
    expect(to(RESET)).toEqual([]);
    expect(words()).toContain('Najmanje 12 znakova.');
    await type(LOCK, PASSWORD);
    answers[RESET] = SIGNED_IN;
    await press('Sačuvaj i uđi');
    expect(to(RESET)).toEqual([{ email: NADA.email, code: '482931', password: PASSWORD, format: 2, rules: 2, steps: 2, device: 'Galaxy A54' }]);
    expect(auth.user.id).toBe('n');
  });

  test.each([
    ['now', BAD_CODE],
    ['the server of before, wrong', no(400, { code: 'wrong', triesLeft: 3, error: 'x' })],
    ['the server of before, expired', no(400, { code: 'expired', error: 'x' })],
  ])('a code that cannot be used has one answer: %s', async (_, answer) => {
    await toCode();
    await type(CODE, '482931');
    await type(LOCK, PASSWORD);
    answers[RESET] = answer;
    await press('Sačuvaj i uđi');
    expect(words()).toContain('Kod nije tačan ili je istekao. Proveri ga ili zatraži novi.');
  });

  test('a leaked password is said on it, and the code is still good', async () => {
    await toCode();
    await type(CODE, '482931');
    await type(LOCK, PASSWORD);
    answers[RESET] = LEAKED();
    await press('Sačuvaj i uđi');
    expect(words()).toContain('Ova lozinka je na spisku');
    expect(field(CODE).props.value).toBe('482931');
  });

  test('a new code after a minute here as well', async () => {
    await toCode();
    expect(words()).toContain('Nov kod za 1:00');
    await later(60000);
    await press('Pošalji novi kod');
    expect(to('/auth/forgot-password')).toHaveLength(2);
  });
});

// It would otherwise stay up over the app that opens.
test.each([
  ['a code', '/auth/register/finish', async () => {
    answers['/auth/register/start'] = ok();
    await press('Napravi nalog');
    await type(NAME, 'Nada');
    await type(EMAIL, NADA.email);
    await type(LOCK, PASSWORD);
    await press('Nastavi');
    return () => type(CODE, '482931');
  }],
  ['signing in', '/auth/login', async () => {
    await press('Već imam nalog');
    await type(EMAIL, NADA.email);
    await type(LOCK, PASSWORD);
    return () => press('Prijavi se');
  }],
  ['a new password', '/auth/reset-password', async () => {
    answers['/auth/forgot-password'] = ok();
    await press('Već imam nalog');
    await press('Zaboravljena lozinka?');
    await type(EMAIL, NADA.email);
    await press('Pošalji kod');
    await type(CODE, '482931');
    await type(LOCK, PASSWORD);
    return () => press('Sačuvaj i uđi');
  }],
])('the keyboard is put away before the app opens: %s', async (_, url, prepare) => {
  const send = await prepare();
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  let awayBefore = null;
  Object.defineProperty(answers, url, { get: () => { awayBefore = dismiss.mock.calls.length > 0; return SIGNED_IN; } });
  await send();
  expect(auth.user.id).toBe('n');
  expect(awayBefore).toBe(true);
  dismiss.mockRestore();
});

test('signing in asks nothing of the password it is given', async () => {
  answers['/auth/login'] = SIGNED_IN;
  await press('Već imam nalog');
  await type(EMAIL, NADA.email);
  await type(LOCK, 'kratka');
  expect(words()).not.toContain('Još');
  await press('Prijavi se');
  expect(to('/auth/login')).toEqual([{ email: NADA.email, password: 'kratka', format: 2, steps: 2, device: 'Galaxy A54' }]);
});

describe('the second step', () => {
  const SECOND = '/auth/second-step';
  const ASKED = ok({ next: 'code', ticket: 'half-way' });
  const START_AGAIN = no(400, { code: 'START_AGAIN', error: 'x' });
  const toSecond = async () => {
    answers['/auth/login'] = ASKED;
    await press('Već imam nalog');
    await type(EMAIL, NADA.email);
    await type(LOCK, PASSWORD);
    await press('Prijavi se');
  };
  const toBackup = async () => {
    await toSecond();
    await press('Nemam telefon sa kodovima');
  };
  const toLost = async () => {
    answers[`${SECOND}/lost`] = ok();
    await toBackup();
    await press('Nemam ni rezervne kodove');
  };

  test('a right password is not enough, and nobody is signed in yet', async () => {
    await toSecond();
    expect(words()).toContain('Drugi korak');
    expect(words()).toContain('Pond Keep');
    expect(auth.user).toBeNull();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  test('the sixth digit sends by itself, once, and signs in', async () => {
    await toSecond();
    answers[SECOND] = SIGNED_IN;
    await type(CODE, '48293');
    expect(to(SECOND)).toEqual([]);
    await type(CODE, ' 482 931');
    expect(to(SECOND)).toEqual([{ ticket: 'half-way', code: '482931', format: 2, device: 'Galaxy A54' }]);
    expect(auth.user.id).toBe('n');
  });

  test('a wrong code says to wait for the next one, and too many to wait longer', async () => {
    await toSecond();
    answers[SECOND] = BAD_CODE;
    await type(CODE, '111111');
    expect(words()).toContain('Kod nije tačan. Sačekaj sledeći i probaj ponovo.');
    answers[SECOND] = no(429, { code: 'SLOW_DOWN', retryAfter: 60 });
    await type(CODE, '222222');
    expect(words()).toContain('Previše pogrešnih pokušaja. Probaj ponovo za 1 min.');
    expect(auth.user).toBeNull();
  });

  test('without a connection the code stays, and the button sends it again', async () => {
    await toSecond();
    await type(CODE, '482931');
    expect(words()).toContain('Nema veze sa serverom.');
    expect(field(CODE).props.value).toBe('482931');
    answers[SECOND] = SIGNED_IN;
    await press('Uđi');
    expect(auth.user.id).toBe('n');
  });

  test('a backup code goes in any way it is typed', async () => {
    await toBackup();
    expect(words()).toContain('pond-keep-rezervni-kodovi.txt');
    await type(KEY, 'k7qx4');
    await press('Uđi');
    expect(words()).toContain('Rezervni kod ima 10 znakova.');
    expect(to(SECOND)).toEqual([]);
    await type(KEY, 'k7qx4 mtr8n');
    expect(field(KEY).props.value).toBe('K7QX4-MTR8N');
    answers[SECOND] = BAD_CODE;
    await press('Uđi');
    expect(words()).toContain('Kod nije tačan, ili je već iskorišćen.');
    answers[SECOND] = SIGNED_IN;
    await press('Uđi');
    expect(to(SECOND).at(-1)).toMatchObject({ ticket: 'half-way', code: 'K7QX4MTR8N' });
    expect(auth.user.id).toBe('n');
  });

  test('back goes one step at a time, and at the first one gives up on signing in', async () => {
    await toLost();
    await act(async () => { goBack(); });
    expect(words()).toContain('Upiši jedan od 10 kodova koje čuvaš.');
    await press('Nazad');
    expect(words()).toContain('Drugi korak');
    await act(async () => { goBack(); });
    expect(words()).not.toContain('Drugi korak');
    expect(field(EMAIL).props.value).toBe(NADA.email);
  });

  test('too long over it starts from the beginning, with the reason', async () => {
    await toSecond();
    answers[SECOND] = START_AGAIN;
    await type(CODE, '482931');
    expect(words()).toContain('Prošlo je više od 15 minuta. Prijavi se ponovo.');
    expect(field(LOCK)).toBeDefined();
    expect(field(CODE)).toBeUndefined();
  });

  describe('neither the phone nor the codes', () => {
    const CONFIRM = `${SECOND}/lost/confirm`;

    test('mails a code, and says before it is typed what it will do', async () => {
      await toLost();
      expect(to(`${SECOND}/lost`)).toEqual([{ ticket: 'half-way' }]);
      expect(words()).toContain('Poslali smo kod na nada@primer.rs.');
      expect(words()).toContain('Posle toga se prijavljuješ samo lozinkom.');
      expect(words()).toContain('Nov kod za 1:00');
    });

    test('the code does not send by itself: this one has consequences', async () => {
      await toLost();
      await type(CODE, '482931');
      expect(to(CONFIRM)).toEqual([]);
      answers[CONFIRM] = ok({ offAt: new Date(Date.now() + 3 * 86400000).toISOString() });
      await press('Isključi za 3 dana');
      expect(to(CONFIRM)).toEqual([{ ticket: 'half-way', code: '482931' }]);
      expect(words()).toMatch(/Isključuje se u \S+ u \d\d:\d\d/);
      expect(words()).toContain('Tada se prijavi samo lozinkom.');
      expect(auth.user).toBeNull();
      await press('Nazad na prijavu');
      expect(field(EMAIL).props.value).toBe(NADA.email);
    });

    test('a wrong one, and one that finds it off already', async () => {
      await toLost();
      await type(CODE, '111111');
      answers[CONFIRM] = BAD_CODE;
      await press('Isključi za 3 dana');
      expect(words()).toContain('Kod nije tačan ili je istekao.');
      answers[CONFIRM] = no(409, { code: 'NOT_ON', error: 'x' });
      await press('Isključi za 3 dana');
      expect(words()).toContain('Dva koraka su već isključena. Prijavi se ponovo.');
      expect(field(LOCK)).toBeDefined();
    });

    test('when no mail can be sent it stays with the backup code', async () => {
      await toBackup();
      answers[`${SECOND}/lost`] = no(503, { error: 'x' });
      await press('Nemam ni rezervne kodove');
      expect(words()).toContain('Slanje mejla još nije podešeno na serveru.');
      expect(field(KEY)).toBeDefined();
    });
  });

  describe('after a forgotten password', () => {
    const toSecondReset = async () => {
      answers['/auth/forgot-password'] = ok();
      answers['/auth/reset-password'] = ASKED;
      await press('Već imam nalog');
      await press('Zaboravljena lozinka?');
      await type(EMAIL, NADA.email);
      await press('Pošalji kod');
      await type(CODE, '555555');
      await type(LOCK, PASSWORD);
      await press('Sačuvaj i uđi');
    };

    test('the new password goes with the code, which starts empty', async () => {
      await toSecondReset();
      expect(words()).toContain('Drugi korak');
      expect(field(CODE).props.value).toBe('');
      answers[SECOND] = SIGNED_IN;
      await type(CODE, '482931');
      expect(to(SECOND)).toEqual([{ ticket: 'half-way', code: '482931', password: PASSWORD, format: 2, device: 'Galaxy A54' }]);
      expect(auth.user.id).toBe('n');
    });

    test('starting again asks for a new mailed code, since that one is spent', async () => {
      await toSecondReset();
      answers[SECOND] = START_AGAIN;
      await type(CODE, '482931');
      expect(words()).toContain('Prošlo je više od 15 minuta. Zatraži nov kod.');
      expect(pressable('Pošalji kod')).toBeDefined();
    });

    test('what comes after the three days is said for this way in', async () => {
      await toSecondReset();
      answers[`${SECOND}/lost`] = ok();
      await press('Nemam telefon sa kodovima');
      await press('Nemam ni rezervne kodove');
      expect(words()).toContain('Posle toga novu lozinku postavljaš samo kodom iz mejla.');
    });
  });
});
