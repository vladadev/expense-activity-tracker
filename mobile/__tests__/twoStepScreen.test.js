import { act, create } from 'react-test-renderer';
import { Alert, Linking, Share, StyleSheet, Text, TextInput } from 'react-native';
import { Path } from 'react-native-svg';
import TwoStepScreen from '../src/screens/TwoStepScreen';
import client from '../src/api/client';
import { saveTextFile } from '../src/utils/saveTextFile';
import { qrPath } from '../src/utils/qr';

// Turning the second step on and off on the real screen; the server and the
// phone's own windows are made up.
let mockDark = false;
let mockLeaving = null;
const mockToast = { info: jest.fn(), success: jest.fn(), error: jest.fn() };
const navigation = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn() };
jest.mock('../src/utils/errorReporting', () => ({ reportError: jest.fn() }));
jest.mock('../src/utils/saveTextFile', () => ({ saveTextFile: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn) => require('react').useEffect(fn, [fn]),
  usePreventRemove: (held, ask) => { mockLeaving = held ? ask : null; },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'n', email: 'nada@primer.rs' } }) }));
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/components/Screen', () => ({
  __esModule: true,
  default: ({ title, children }) => { const { Text: T } = require('react-native'); return <><T>{title}</T>{children}</>; },
}));
jest.mock('../src/components/ListSkeleton', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/LoadFailed', () => ({ __esModule: true, default: () => { const { Text: T } = require('react-native'); return <T>FAILED</T>; } }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: mockDark, background: '#0E1512', surface: '#16201C', border: '#27332E', text: '#FFFFFF', textSecondary: '#94A79E', primary: '#3DBE9B', danger: '#F87171', success: '#34D399' } }),
}));
jest.mock('../src/context/SettingsContext', () => {
  const { translations } = require('../src/i18n/translations');
  const t = (key, params) => Object.entries(params || {}).reduce((r, [k, v]) => r.replace(`{${k}}`, v), translations.sr[key] || key);
  return { useSettings: () => ({ t, language: 'sr' }) };
});

const URL = '/auth/two-step';
const ok = (data) => ({ status: 200, data });
const no = (status, data = {}) => ({ status, data });
const OFF = ok({ offered: true, on: false });
const ON = (over) => ok({ offered: true, on: true, since: '2020-01-03T10:00:00', codesLeft: 9, offAt: null, ...over });
const SETUP = ok({ secret: 'JBSWY3DPEHPK3PXPKRSXG5BAMFRGGZDF', link: 'otpauth://totp/x' });
const CODES = ['K7QX4-MTR8N', 'B3FZW-9HCJ5', 'XN6PD-2VKAR', 'T8LGY-E4SQM', 'H5RCU-7WBZ3', 'QD9VK-F6NXT', 'M2JAE-P8YHG', 'ZS4TB-L3DRU', 'V6WQN-5KCFX', 'G9PHM-A7EJY'];
const LOCK = 'lock-closed-outline';
const CODE = 'keypad-outline';
const KEY = 'key-outline';

let answers;
let sent;
let tree;
const settle = () => act(async () => { for (let i = 0; i < 60; i += 1) await Promise.resolve(); });
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
const pressable = (label) =>
  tree.root.findAll((n) => typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || n.props.label === label || n.findAllByType(Text).some((x) => x.props.children === label))).at(-1);
const press = async (label) => {
  await act(async () => { pressable(label).props.onPress(); });
  await settle();
};
const field = (icon) => tree.root.findAll((n) => n.props.icon === icon && typeof n.props.onChangeText === 'function')[0];
const type = async (icon, value) => {
  await act(async () => { field(icon).findByType(TextInput).props.onChangeText(value); });
  await settle();
};
const to = (url) => sent.filter((r) => r.url === url && r.method === 'post').map((r) => r.body);
const start = async (status) => {
  answers[URL] = status;
  await act(async () => { tree = create(<TwoStepScreen navigation={navigation} />); });
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockLeaving = null;
  sent = [];
  answers = {};
  client.defaults.adapter = async (config) => {
    sent.push({ method: config.method, url: config.url, body: config.data ? JSON.parse(config.data) : null });
    const answer = answers[config.url];
    if (!answer) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK' });
    const response = { headers: {}, config, ...answer };
    if (answer.status >= 400) throw Object.assign(new Error('refused'), { config, response });
    return response;
  };
  jest.spyOn(Linking, 'openURL').mockResolvedValue();
  jest.spyOn(Share, 'share').mockResolvedValue({});
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => act(() => tree?.unmount()));

const toConnect = async () => {
  await start(OFF);
  answers[`${URL}/start`] = SETUP;
  await type(LOCK, 'moja lozinka');
  await press('Nastavi');
};
const toCodes = async () => {
  await toConnect();
  answers[`${URL}/confirm`] = ok({ codes: CODES });
  await type(CODE, '482931');
};

describe('turning it on', () => {
  test.each([false, true])('says first what it is for; dark %s', async (dark) => {
    mockDark = dark;
    await start(OFF);
    expect(words()).toContain('Ako neko sazna tvoju lozinku, bez tvog telefona ipak ne može da uđe.');
    expect(words()).toContain('10 rezervnih kodova');
    mockDark = false;
  });

  test('without a password nothing is sent; a wrong one is said on it', async () => {
    await start(OFF);
    await press('Nastavi');
    expect(words()).toContain('Unesite trenutnu lozinku.');
    expect(to(`${URL}/start`)).toEqual([]);
    answers[`${URL}/start`] = no(401, { error: 'x' });
    await type(LOCK, 'pogresna');
    await press('Nastavi');
    expect(words()).toContain('Trenutna lozinka nije tačna.');
    answers[`${URL}/start`] = no(429, { code: 'SLOW_DOWN', retryAfter: 120 });
    await press('Nastavi');
    expect(words()).toContain('Previše pogrešnih pokušaja. Probaj ponovo za 2 min.');
  });

  test('opens the app for codes, and shows the key for one that does not open', async () => {
    await toConnect();
    expect(to(`${URL}/start`)).toEqual([{ password: 'moja lozinka' }]);
    expect(words()).toContain('Poveži aplikaciju');
    expect(words()).toContain('JBSW Y3DP EHPK 3PXP KRSX G5BA MFRG GZDF');
    await press('Otvori aplikaciju za kodove');
    expect(Linking.openURL).toHaveBeenCalledWith('otpauth://totp/x');
    expect(words()).not.toContain('nema aplikacije za kodove');
    await press('Pošalji ključ');
    expect(Share.share).toHaveBeenCalledWith({ message: 'JBSWY3DPEHPK3PXPKRSXG5BAMFRGGZDF' });
  });

  test('with no app for codes on the phone it says so and shows where to get one', async () => {
    await toConnect();
    Linking.openURL.mockRejectedValueOnce(new Error('No Activity found'));
    await press('Otvori aplikaciju za kodove');
    expect(words()).toContain('Na ovom telefonu nema aplikacije za kodove.');
    await press('Preuzmi Google Authenticator');
    expect(Linking.openURL).toHaveBeenLastCalledWith('https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2');
  });

  test.each([false, true])('a QR code is there for another phone, but only when asked for; dark %s', async (dark) => {
    mockDark = dark;
    const drawn = () => tree.root.findAll((n) => n.props.accessibilityLabel === 'QR kod');
    await toConnect();
    expect(words()).toContain('Kodovi su na drugom telefonu?');
    expect(drawn()).toEqual([]);
    await press('Prikaži QR kod');
    expect(drawn()[0].findAllByType(Path)[0].props.d).toBe(qrPath('otpauth://totp/x').path);
    // White under it in the night theme too, or a camera cannot read it.
    expect(StyleSheet.flatten(drawn()[0].props.style).backgroundColor).toBe('#FFFFFF');
    expect(words()).toContain('U aplikaciji za kodove na drugom telefonu izaberi skeniranje i uperi ga ovde.');
    expect(words()).toContain('JBSW Y3DP EHPK 3PXP KRSX G5BA MFRG GZDF');
    await press('Sakrij QR kod');
    expect(drawn()).toEqual([]);
    mockDark = false;
  });

  test('the first code turns it on, once, and the ten codes are there', async () => {
    await toConnect();
    answers[`${URL}/confirm`] = no(400, { code: 'BAD_CODE', error: 'x' });
    await type(CODE, '111111');
    expect(words()).toContain('Kod nije tačan. Sačekaj sledeći i probaj ponovo.');
    answers[`${URL}/confirm`] = ok({ codes: CODES });
    await type(CODE, '482 931');
    expect(to(`${URL}/confirm`)).toEqual([{ code: '111111' }, { code: '482931' }]);
    for (const code of CODES) expect(words()).toContain(code);
    expect(words()).not.toContain('JBSW');
  });

  test('turned on, but the answer was lost on the way: says so instead of asking for ever', async () => {
    await toConnect();
    answers[URL] = ON({ codesLeft: 10 });
    await type(CODE, '482931');
    expect(mockToast.info).toHaveBeenCalledWith(expect.stringContaining('Uključeno je, ali je veza prekinuta'));
    expect(words()).toContain('Napravi nove kodove');
  });

  test('with no connection at all it stays, and says so', async () => {
    await toConnect();
    delete answers[URL];
    await type(CODE, '482931');
    expect(words()).toContain('Nema veze sa serverom.');
    expect(field(CODE).props.value).toBe('482931');
  });
});

describe('the ten codes', () => {
  test('done only once they are said to be safe', async () => {
    await toCodes();
    expect(pressable('Gotovo').props.disabled).toBe(true);
    await press('Imam ih na sigurnom mestu');
    answers[URL] = ON({ codesLeft: 10 });
    await press('Gotovo');
    expect(words()).toContain('Rezervni kodovi · 10 od 10');
    expect(words()).not.toContain(CODES[0]);
  });

  test('leaving without them is asked about first', async () => {
    await toCodes();
    await act(async () => { mockLeaving({ data: { action: 'BACK' } }); });
    expect(Alert.alert).toHaveBeenCalledWith('Izaći bez kodova?', expect.any(String), expect.any(Array));
    expect(navigation.dispatch).not.toHaveBeenCalled();
    Alert.alert.mock.calls[0][2].find((b) => b.text === 'Izađi').onPress();
    expect(navigation.dispatch).toHaveBeenCalledWith('BACK');
    await press('Imam ih na sigurnom mestu');
    expect(mockLeaving).toBeNull();
  });

  test('sent to oneself, with everything the file has', async () => {
    await toCodes();
    await press('Pošalji sebi');
    const [{ message }] = Share.share.mock.calls[0];
    for (const code of CODES) expect(message).toContain(code);
    expect(message).toContain('Nalog: nada@primer.rs');
  });

  test('saved under the name offered, or their own', async () => {
    await toCodes();
    await press('Sačuvaj fajl');
    expect(field('document-text-outline').props.value).toBe('pond-keep-rezervni-kodovi');
    saveTextFile.mockResolvedValueOnce(false);
    await press('Izaberi folder');
    expect(mockToast.success).not.toHaveBeenCalled();
    await type('document-text-outline', 'moji: kodovi');
    saveTextFile.mockRejectedValueOnce(new Error('x'));
    await press('Izaberi folder');
    expect(words()).toContain('Fajl nije sačuvan. Izaberi drugi folder, ili pošalji kodove sebi.');
    saveTextFile.mockResolvedValueOnce('moji kodovi (1).txt');
    await press('Izaberi folder');
    expect(saveTextFile).toHaveBeenLastCalledWith('moji kodovi.txt', expect.stringContaining(CODES[9]));
    expect(mockToast.success).toHaveBeenCalledWith('Fajl je sačuvan: moji kodovi (1).txt');
    // On this phone alone it is not safe yet, so nothing is ticked for them.
    expect(pressable('Gotovo').props.disabled).toBe(true);
  });
});

describe('when it is on', () => {
  test('since when, and how many codes are left', async () => {
    await start(ON());
    expect(words()).toContain('Od 3. januara 2020.');
    expect(words()).toContain('Rezervni kodovi · 9 od 10');
    expect(words()).not.toContain('Isključuje se');
    expect(words()).not.toContain('Nemaš više nijedan');
  });

  test('new codes take the password and a code of either kind', async () => {
    await start(ON({ codesLeft: 0 }));
    expect(words()).toContain('Nemaš više nijedan');
    await press('Napravi nove kodove');
    await press('Napravi');
    expect(words()).toContain('Unesite trenutnu lozinku.');
    expect(words()).toContain('Upiši 6 cifara iz aplikacije, ili rezervni kod od 10 znakova.');
    expect(to(`${URL}/codes`)).toEqual([]);
    await type(LOCK, 'moja lozinka');
    await type(KEY, 'k7qx4-mtr8n');
    answers[`${URL}/codes`] = no(400, { code: 'BAD_CODE', error: 'x' });
    await press('Napravi');
    expect(words()).toContain('Kod nije tačan, ili je već iskorišćen.');
    answers[`${URL}/codes`] = ok({ codes: CODES });
    await press('Napravi');
    expect(to(`${URL}/codes`).at(-1)).toEqual({ password: 'moja lozinka', code: 'K7QX4MTR8N' });
    expect(words()).toContain('Stari kodovi više ne važe.');
    expect(words()).toContain(CODES[0]);
  });

  test('turning it off asks the same, and the screen is then as before', async () => {
    await start(ON());
    await press('Isključi');
    expect(words()).toContain('Isključiti dva koraka?');
    await type(LOCK, 'moja lozinka');
    await type(KEY, '482931');
    answers[`${URL}/off`] = no(401, { error: 'x' });
    await press('Isključi');
    expect(words()).toContain('Trenutna lozinka nije tačna.');
    answers[`${URL}/off`] = ok({ ok: true });
    answers[URL] = OFF;
    await press('Isključi');
    expect(to(`${URL}/off`).at(-1)).toEqual({ password: 'moja lozinka', code: '482931' });
    expect(mockToast.success).toHaveBeenCalledWith('Prijava u dva koraka je isključena.');
    expect(words()).toContain('Treba ti besplatna aplikacija za kodove');
  });

  test('somebody asked for it to be turned off: one tap keeps it on', async () => {
    const offAt = new Date(Date.now() + 3 * 86400000 - 60000).toISOString();
    await start(ON({ offAt }));
    expect(words()).toMatch(/Isključuje se u \S+/);
    expect(words()).toMatch(/Neko je to zatražio (danas|juče) u \d\d:\d\d, sa ekrana za prijavu\./);
    await press('Promeni lozinku');
    expect(navigation.navigate).toHaveBeenCalledWith('ChangePassword');
    answers[`${URL}/keep`] = ok({ ok: true });
    answers[URL] = ON();
    await press('Zadrži uključeno');
    expect(to(`${URL}/keep`)).toHaveLength(1);
    expect(mockToast.success).toHaveBeenCalledWith('Prijava u dva koraka ostaje uključena.');
    expect(words()).not.toContain('Neko je to zatražio');
  });
});

test('what could not be read is not shown as turned off', async () => {
  await start(no(500));
  expect(words()).toContain('FAILED');
  expect(words()).not.toContain('Nastavi');
});

test('a server that cannot offer it says so', async () => {
  await start(ok({ offered: false, on: false }));
  expect(words()).toContain('Prijava u dva koraka trenutno nije dostupna.');
  expect(field(LOCK)).toBeUndefined();
});
