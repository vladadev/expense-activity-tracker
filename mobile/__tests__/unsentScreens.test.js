import { act, create } from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import UnsentStrip from '../src/components/unsent/UnsentStrip';
import UnsentScreen from '../src/screens/UnsentScreen';
import SignOutSheet from '../src/components/unsent/SignOutSheet';

// The strip, the page behind it and the two sheets, drawn for real over a
// made-up queue: what they say, and what each button does to an entry.
let mockQueue;
let mockDark = false;
let mockHouseholds;
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/OfflineQueueContext', () => ({ useOfflineQueue: () => mockQueue }));
jest.mock('../src/context/HouseholdContext', () => ({ useHouseholds: () => mockHouseholds }));
jest.mock('../src/components/Toast', () => ({ useToast: () => ({ info: jest.fn(), success: jest.fn(), error: jest.fn() }) }));
jest.mock('../src/components/Screen', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../src/components/EmptyState', () => ({ __esModule: true, default: ({ title }) => { const { Text: T } = require('react-native'); return <T>{title}</T>; } }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: mockDark, background: '#0E1512', surface: '#16201C', border: '#27332E', text: '#FFFFFF', textSecondary: '#94A79E', primary: '#3DBE9B', danger: '#F87171', success: '#34D399' } }),
}));
jest.mock('../src/context/SettingsContext', () => {
  const { translations } = require('../src/i18n/translations');
  const { pluralForm } = require('../src/i18n/plural');
  const t = (key, params) => {
    const form = params?.count != null ? pluralForm(params.count, 'sr') : 'other';
    let s = (form !== 'other' && translations.sr[`${key}_${form}`]) || translations.sr[key] || key;
    for (const [k, v] of Object.entries(params || {})) s = s.replace(`{${k}}`, v);
    return s;
  };
  return { useSettings: () => ({ t, language: 'sr', hideAmounts: false, formatAmount: (v, c) => `${v} ${c}` }) };
});

const e = (id, state, more = {}) => ({
  id, state, method: 'post', url: '/expenses', household: 'h1', queuedAt: Date.now(), key: 'k',
  data: JSON.stringify({ amount: 100, currency: 'RSD', category: `Kat ${id}` }), ...more,
});
function queueOf(entries) {
  const by = (s) => entries.filter((x) => x.state === s);
  mockQueue = {
    pending: by('waiting'), count: by('waiting').length, refused: by('refused'), unconfirmed: by('unconfirmed'),
    flush: jest.fn(async () => ({ left: 0, reached: true })),
    retry: jest.fn(), confirm: jest.fn(), discard: jest.fn(), discardAll: jest.fn(),
  };
}
const navigation = { navigate: jest.fn(), goBack: jest.fn() };
let tree;
const show = async (el) => { await act(async () => { tree = create(el); }); };
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
const button = (label) => tree.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const press = async (label) => { await act(async () => { await button(label).props.onPress(); }); };

beforeEach(() => {
  mockHouseholds = { households: [{ id: 'h1', name: 'Kuća', memberCount: 2 }, { id: 'h2', name: 'Test', memberCount: 1 }], activeId: 'h2' };
  navigation.navigate.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
});

test('the strip is not there when nothing waits, and opens the page when something does', async () => {
  queueOf([]);
  await show(<UnsentStrip onOpen={navigation.navigate} />);
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
  queueOf([e(1, 'waiting'), e(2, 'waiting'), e(3, 'waiting')]);
  await show(<UnsentStrip onOpen={navigation.navigate} />);
  expect(words()).toContain('3 unosa čekaju vezu');
  tree.root.findAll((n) => n.props.accessibilityRole === 'button' && n.props.onPress)[0].props.onPress();
  expect(navigation.navigate).toHaveBeenCalled();
});

describe.each([false, true])('the page, dark %s', (dark) => {
  beforeEach(() => { mockDark = dark; });

  test('says what was not saved and why, and what waits and for which household', async () => {
    queueOf([
      e(1, 'refused', { status: null, reason: 'expired' }),
      e(2, 'refused', { status: 404, method: 'put', url: '/events/1', data: '{"title":"Zubar"}' }),
      e(3, 'waiting', { household: 'h2' }),
      e(4, 'waiting', { household: 'gone' }),
    ]);
    await show(<UnsentScreen navigation={navigation} />);
    const all = words();
    for (const s of ['Nije sačuvano · 2', 'Kat 1', 'Izmena plana „Zubar”', 'Čeka vezu · 2', 'Test · danas']) expect(all).toContain(s);
    expect(all).toContain('duže od 7 dana');
    expect(all).toContain('u međuvremenu obrisan');
    // Sending again makes sense for the first one only.
    expect(tree.root.findAll((n) => n.props.accessibilityLabel === 'Pošalji ipak: Kat 1' && n.props.onPress).length).toBeGreaterThan(0);
    expect(tree.root.findAll((n) => n.props.accessibilityLabel === 'Pošalji ipak: Izmena plana „Zubar”').length).toBe(0);
  });

  test('empty, it says that everything is sent', async () => {
    queueOf([]);
    await show(<UnsentScreen navigation={navigation} />);
    expect(words()).toContain('Sve je poslato');
  });
});

test('discarding asks first, and touches that entry only', async () => {
  queueOf([e(1, 'refused', { status: 400 }), e(2, 'waiting')]);
  await show(<UnsentScreen navigation={navigation} />);
  await press('Odbaci: Kat 1');
  expect(mockQueue.discard).not.toHaveBeenCalled();
  const buttons = Alert.alert.mock.calls[0][2];
  buttons.find((b) => b.style === 'destructive').onPress();
  expect(mockQueue.discard).toHaveBeenCalledWith(1);
  await press('Pošalji ipak: Kat 1');
  expect(mockQueue.retry).toHaveBeenCalledWith(1);
});

test('an entry of the old version goes where the person says, the open household being offered', async () => {
  queueOf([e(1, 'unconfirmed', { household: null })]);
  await show(<UnsentScreen navigation={navigation} />);
  expect(words()).toContain('Kuda idu? · 1');
  await press('Izaberi domaćinstvo: Kat 1');
  expect(words()).toContain('Kom domaćinstvu pripada?');
  await press('Kuća');
  await press('Pošalji ovde');
  expect(mockQueue.confirm).toHaveBeenCalledWith(1, 'h1');
});

describe('signing out with something unsent', () => {
  const logout = jest.fn();
  const onClose = jest.fn();
  const sheet = () => show(<SignOutSheet visible onClose={onClose} onSignOut={logout} onReview={navigation.navigate} />);
  beforeEach(() => { logout.mockReset(); onClose.mockReset(); });

  test('sends first and signs out only when all of it arrived', async () => {
    queueOf([e(1, 'waiting'), e(2, 'waiting'), e(3, 'waiting')]);
    await sheet();
    expect(words()).toContain('3 unosa još nisu poslata');
    await press('Pošalji, pa me odjavi');
    expect(mockQueue.flush).toHaveBeenCalled();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test('without a connection nobody is signed out, and staying becomes the first choice', async () => {
    queueOf([e(1, 'waiting')]);
    mockQueue.flush = jest.fn(async () => ({ left: 1, reached: false }));
    await sheet();
    await press('Pošalji, pa me odjavi');
    expect(logout).not.toHaveBeenCalled();
    expect(words()).toContain('I dalje nema veze');
    await press('Ostani prijavljen');
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(onClose).toHaveBeenCalled();
    expect(mockQueue.discardAll).not.toHaveBeenCalled();
  });

  test('deleting says how many, and they are gone before the server hears of the sign-out', async () => {
    queueOf([e(1, 'waiting'), e(2, 'refused', { status: 400 })]);
    await sheet();
    const order = [];
    mockQueue.discardAll = jest.fn(() => order.push('discard'));
    logout.mockImplementation(() => order.push('logout'));
    await show(<SignOutSheet visible onClose={onClose} onSignOut={logout} onReview={navigation.navigate} />);
    await press('Odjavi se i obriši 2 unosa');
    expect(order).toEqual(['discard', 'logout']);
  });

  test('with only refused ones there is nothing to send; it offers to look at them', async () => {
    queueOf([e(1, 'refused', { status: 400 })]);
    await sheet();
    expect(words()).toContain('1 unos nije sačuvan');
    expect(button('Pošalji, pa me odjavi')).toBeUndefined();
    await press('Pogledaj ih');
    expect(navigation.navigate).toHaveBeenCalled();
  });
});
