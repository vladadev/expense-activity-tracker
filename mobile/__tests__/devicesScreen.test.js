import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';
import DevicesScreen from '../src/screens/DevicesScreen';
import { lastUsed } from '../src/utils/devices';
import client from '../src/api/client';
import { freshGet } from '../src/api/cachedGet';

let mockDark = false;
const mockToast = { info: jest.fn(), success: jest.fn(), error: jest.fn() };
const mockEndOthers = jest.fn();
const mockExchange = jest.fn(async () => {});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: (fn) => require('react').useEffect(fn, [fn]) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/api/client', () => ({ __esModule: true, default: { delete: jest.fn() } }));
jest.mock('../src/api/cachedGet', () => ({ freshGet: jest.fn() }));
jest.mock('../src/api/session', () => ({ exchange: (...a) => mockExchange(...a) }));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ endOtherDevices: mockEndOthers }) }));
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/components/Screen', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../src/components/ListSkeleton', () => ({ __esModule: true, default: () => null }));
jest.mock('../src/components/LoadFailed', () => ({ __esModule: true, default: () => { const { Text: T } = require('react-native'); return <T>FAILED</T>; } }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: mockDark, background: '#0E1512', surface: '#16201C', border: '#27332E', text: '#FFFFFF', textSecondary: '#94A79E', primary: '#3DBE9B', danger: '#F87171', success: '#34D399' } }),
}));
let mockLanguage = 'sr';
const mockT = (key, params) => {
  const { translations } = require('../src/i18n/translations');
  const { pluralForm } = require('../src/i18n/plural');
  const all = translations[mockLanguage];
  const form = params?.count != null ? pluralForm(params.count, mockLanguage) : 'other';
  let s = (form !== 'other' && all[`${key}_${form}`]) || all[key] || key;
  for (const [k, v] of Object.entries(params || {})) s = s.replace(`{${k}}`, v);
  return s;
};
jest.mock('../src/context/SettingsContext', () => ({ useSettings: () => ({ t: mockT, language: mockLanguage }) }));

const today = new Date();
today.setHours(0, 0, 0, 0);
const THIS = { id: 's1', device: 'Pixel 7', createdAt: '2020-01-03T10:00:00', lastUsedAt: today.toISOString(), current: true };
const A54 = { id: 's2', device: 'Galaxy A54', createdAt: '2020-01-01T10:00:00', lastUsedAt: today.toISOString(), current: false };
const OLD = { id: 's3', device: null, createdAt: '2020-01-01T10:00:00', lastUsedAt: '2020-01-12T10:00:00', current: false };

let tree;
const open = async (sessions) => {
  if (sessions instanceof Error) freshGet.mockRejectedValue(sessions);
  else freshGet.mockResolvedValue({ data: { sessions } });
  await act(async () => { tree = create(<DevicesScreen />); });
};
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
const button = (label) => tree.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const press = async (label) => { await act(async () => { await button(label).props.onPress(); }); };

beforeEach(() => {
  jest.clearAllMocks();
  mockLanguage = 'sr';
  client.delete.mockResolvedValue({ data: { ok: true } });
  mockEndOthers.mockResolvedValue();
});
afterEach(() => act(() => tree?.unmount()));

test.each([false, true])('says where the account is open, this phone apart; dark %s', async (dark) => {
  mockDark = dark;
  await open([THIS, A54, OLD]);
  const said = words();
  expect(said).toContain('Pixel 7\nPrijavljen od 3. januara 2020.\novaj');
  expect(said).toContain('Ostali · 2');
  expect(said).toContain('Galaxy A54\nKorišćen danas u 00:00');
  expect(said).toContain('Nepoznat uređaj\nKorišćen 12. januara 2020.');
  expect(button('Odjavi: Pixel 7')).toBeUndefined();
});

test('with no other device there is nothing to sign out', async () => {
  await open([THIS]);
  expect(words()).toContain('Nisi prijavljen ni na jednom drugom uređaju.');
  expect(words()).not.toContain('Ostali');
  expect(button('Odjavi sve ostale')).toBeUndefined();
});

test('a phone that has no session yet gets one before the list is read', async () => {
  await open([THIS]);
  expect(mockExchange.mock.invocationCallOrder[0]).toBeLessThan(freshGet.mock.invocationCallOrder[0]);
});

test('not being able to read is not "no devices"', async () => {
  await open(new Error('Network Error'));
  expect(words()).toBe('FAILED');
});

describe('signing out one', () => {
  const ask = async () => { await open([THIS, A54]); await press('Odjavi: Galaxy A54'); };

  test('asks first, and cancelling changes nothing', async () => {
    await ask();
    expect(words()).toContain('Odjaviti Galaxy A54?\nPoslednji put korišćen danas u 00:00.');
    expect(client.delete).not.toHaveBeenCalled();
  });

  test('then does it and reads the list again', async () => {
    await ask();
    freshGet.mockResolvedValue({ data: { sessions: [THIS] } });
    await press('Odjavi');
    expect(client.delete).toHaveBeenCalledWith('/auth/sessions/s2');
    expect(mockToast.success).toHaveBeenCalledWith('Uređaj je odjavljen.');
    expect(words()).not.toContain('Ostali');
  });

  test('one that has signed out meanwhile is signed out', async () => {
    await ask();
    client.delete.mockRejectedValue({ response: { status: 404, data: {} } });
    await press('Odjavi');
    expect(mockToast.success).toHaveBeenCalled();
  });

  test('without a connection it says so and nothing changes', async () => {
    await ask();
    client.delete.mockRejectedValue(new Error('Network Error'));
    await press('Odjavi');
    expect(words()).toContain('Nema veze');
    expect(mockToast.success).not.toHaveBeenCalled();
    expect(words()).toContain('Ostali · 1');
  });
});

test('signing out all the others', async () => {
  await open([THIS, A54, OLD]);
  await press('Odjavi sve ostale');
  expect(words()).toContain('Odjaviti 2 ostala uređaja?\nOvaj telefon ostaje prijavljen.');
  await press('Odjavi ostale');
  expect(mockEndOthers).toHaveBeenCalledTimes(1);
  expect(client.delete).not.toHaveBeenCalled();
  expect(mockToast.success).toHaveBeenCalledWith('Ostali uređaji su odjavljeni.');
});

test('when it was last used, in both languages', () => {
  const now = new Date('2026-01-14T19:00:00');
  const at = (when, language) => { mockLanguage = language; return lastUsed(when, mockT, language, now); };
  expect(at('2026-01-14T18:40:00', 'sr')).toBe('danas u 18:40');
  expect(at('2026-01-13T18:40:00', 'sr')).toBe('juče u 18:40');
  expect(at('2026-01-12T18:40:00', 'sr')).toBe('12. januara');
  expect(at('2026-01-12T18:40:00', 'en')).toBe('January 12');
});
