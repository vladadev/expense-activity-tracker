import { act, create } from 'react-test-renderer';
import { Share, Text, TextInput } from 'react-native';
import HouseholdPondScreen from '../src/screens/HouseholdPondScreen';
import HouseholdNews from '../src/components/household/HouseholdNews';
import AskedCard from '../src/components/household/AskedCard';
import FirstStepsCard from '../src/components/home/FirstStepsCard';

// The household screen drawn for real over a made-up server: what each person
// sees, and what each button sends.
let mockHouseholds;
let mockQueue;
let mockDark = false;
let mockServer;
const mockToast = { info: jest.fn(), success: jest.fn(), error: jest.fn(), added: jest.fn() };
const mockRefreshUser = jest.fn(async () => {});
const mockPost = jest.fn();
const mockReset = jest.fn();
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (fn) => React.useEffect(fn, [fn]), createNavigationContainerRef: () => ({ isReady: () => true, resetRoot: (...a) => mockReset(...a), navigate: jest.fn() }) };
});
jest.mock('../src/api/client', () => ({ __esModule: true, default: { post: (...a) => mockPost(...a), delete: jest.fn(async () => ({ data: {} })) } }));
jest.mock('../src/api/cachedGet', () => ({ freshGet: jest.fn(async () => ({ data: { household: mockServer } })), cachedGet: jest.fn(async () => ({ data: { household: mockServer } })) }));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: mockServer.viewer, name: 'Ja' }, refreshUser: mockRefreshUser }) }));
jest.mock('../src/context/HouseholdContext', () => ({ useHouseholds: () => mockHouseholds }));
jest.mock('../src/context/NotificationsContext', () => ({ useNotifications: () => ({ unreadCount: 0 }) }));
jest.mock('../src/context/OfflineQueueContext', () => ({ useOfflineQueue: () => mockQueue }));
jest.mock('../src/context/PersonColorsContext', () => ({ usePersonColor: () => () => '#2563EB' }));
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/components/EmptyState', () => ({ PondPad: () => null }));
jest.mock('../src/components/Screen', () => ({ __esModule: true, default: ({ children }) => children }));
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
  return { useSettings: () => ({ t, language: 'sr' }) };
});

const inHours = (h) => new Date(Date.now() + h * 3600000 - 1000).toISOString();
const refused = (status, data) => Promise.reject({ response: { status, data } });
const V = { _id: 'v', name: 'Vladimir', email: 'v@primer.rs', joinedAt: '2026-06-01T10:00:00Z' };
const T = { _id: 't', name: 'Tijana', email: 't@primer.rs', joinedAt: '2026-07-03T10:00:00Z' };
const ANA = { id: 'r1', name: 'Ana', email: 'ana@primer.rs', createdAt: new Date().toISOString() };

let tree;
const show = async (el) => { await act(async () => { tree = create(el); }); await act(async () => {}); };
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
const button = (label) => tree.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const press = async (label) => { await act(async () => { await button(label).props.onPress(); }); await act(async () => {}); };
const type = async (value) => { const inputs = tree.root.findAllByType(TextInput); await act(async () => { inputs[inputs.length - 1].props.onChangeText(value); }); };
const screen = (params) => show(<HouseholdPondScreen route={{ params }} navigation={{ navigate: jest.fn() }} />);

beforeEach(() => {
  mockDark = false;
  mockServer = { viewer: 'v', id: 'a', name: 'Kuća', members: [V, T], owner: 'v', requests: [], canInvite: true, invite: null };
  mockHouseholds = {
    households: [{ id: 'a', name: 'Kuća', memberCount: 2 }], activeId: 'a', requests: [], minted: null, lost: null, approved: null,
    switchTo: jest.fn(async () => {}), create: jest.fn(), leave: jest.fn(async () => ({ id: 'b', name: 'B' })), refresh: jest.fn(async () => {}),
    join: jest.fn(async () => ({ id: 'r9', status: 'waiting' })), withdraw: jest.fn(async () => {}),
    makeInvite: jest.fn(async () => ({ code: 'K7QX4MTR8N', expiresAt: inHours(24) })), cancelInvite: jest.fn(async () => {}),
    clearLost: jest.fn(), clearApproved: jest.fn(),
  };
  mockQueue = { pending: [], refused: [], unconfirmed: [] };
  mockPost.mockReset().mockResolvedValue({ data: {} });
  Object.values(mockToast).forEach((f) => f.mockReset());
  mockRefreshUser.mockClear();
  mockReset.mockReset();
  jest.spyOn(Share, 'share').mockResolvedValue({});
});
afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
});

describe('the invitation', () => {
  test('there is none: it can be made', async () => {
    await screen();
    expect(words()).toContain('Važi 24 sata');
    await press('Napravi kod');
    expect(mockHouseholds.makeInvite).toHaveBeenCalled();
  });

  test('made here: the code in two halves, with a word that it will not be shown again', async () => {
    const at = inHours(24);
    mockHouseholds.minted = { code: 'K7QX4MTR8N', expiresAt: at };
    mockServer.invite = { expiresAt: at };
    await screen();
    expect(words()).toContain('K7QX4 MTR8N');
    expect(words()).toContain('važi još 24 h');
    expect(words()).toContain('ne može da se prikaže');
    await press('Pošalji');
    expect(Share.share.mock.calls[0][0].message).toContain('K7QX4 MTR8N');
    await press('Poništi');
    expect(mockHouseholds.cancelInvite).toHaveBeenCalled();
  });

  test('made elsewhere: only that there is one, and a way to a new one', async () => {
    mockServer.invite = { expiresAt: inHours(21) };
    await screen();
    expect(words()).toContain('Kod je već napravljen');
    expect(words()).toContain('važi još 21 h');
    await press('Novi kod');
    expect(mockHouseholds.makeInvite).toHaveBeenCalled();
  });

  test('opened to invite somebody: makes a code and offers to send it, but never cancels one that is out', async () => {
    await screen({ invite: true });
    expect(Share.share.mock.calls[0][0].message).toContain('K7QX4 MTR8N');
    act(() => tree.unmount());
    Share.share.mockClear();
    mockHouseholds.makeInvite.mockClear();
    mockServer.invite = { expiresAt: inHours(21) };
    await screen({ invite: true });
    expect(mockHouseholds.makeInvite).not.toHaveBeenCalled();
    expect(Share.share).not.toHaveBeenCalled();
  });
});

describe('coming in with a code', () => {
  beforeEach(() => { mockServer = { ...mockServer, members: [V], invite: null }; });

  test('sends a request, and says what happens next', async () => {
    await screen();
    await press('Unesi kod');
    await type('k7qx4 mtr8n');
    await press('Pošalji zahtev');
    expect(mockHouseholds.join).toHaveBeenCalledWith('K7QX4MTR8N');
    expect(button('Pošalji zahtev')).toBeUndefined();
  });

  test('a code that is too short is not sent', async () => {
    await screen();
    await press('Unesi kod');
    await type('K7QX4');
    await press('Pošalji zahtev');
    expect(mockHouseholds.join).not.toHaveBeenCalled();
    expect(words()).toContain('Kod ima 10 znakova');
  });

  test.each([
    [404, { code: 'WRONG_CODE' }, 'Kod nije tačan ili više ne važi'],
    [409, { code: 'FULL' }, 'već ima 6 članova'],
    [429, { code: 'SLOW_DOWN', retryAfter: 120 }, 'Probaj ponovo za 2 min.'],
  ])('refused with %s, it says why and keeps what was typed', async (status, data, text) => {
    mockHouseholds.join = jest.fn(() => refused(status, data));
    await screen();
    await press('Unesi kod');
    await type('K7QX4MTR8N');
    await press('Pošalji zahtev');
    expect(words()).toContain(text);
    expect(button('Pošalji zahtev')).toBeDefined();
  });

  test('while it waits the card says so, and it can be taken back', async () => {
    mockHouseholds.requests = [{ id: 'r9', status: 'waiting', createdAt: new Date().toISOString() }];
    await screen();
    expect(words()).toContain('Zahtev je poslat');
    expect(words()).toContain('važi 7 dana');
    await press('Povuci zahtev');
    expect(mockHouseholds.withdraw).toHaveBeenCalledWith('r9');
  });

  test('declined, it says so without saying who, and goes away', async () => {
    mockHouseholds.requests = [{ id: 'r9', status: 'declined', createdAt: new Date().toISOString() }];
    await screen();
    expect(words()).toContain('Zahtev nije odobren');
    await press('U redu');
    expect(mockHouseholds.withdraw).toHaveBeenCalledWith('r9');
  });
});

describe.each([false, true])('somebody asks to come in, dark %s', (dark) => {
  beforeEach(() => { mockDark = dark; mockServer.requests = [ANA]; });

  test('any member sees who, by email, and what they would see', async () => {
    mockServer.viewer = 't';
    await screen();
    const all = words();
    for (const s of ['Ana traži da uđe', 'ana@primer.rs', 'Proveri email']) expect(all).toContain(s);
    await press('Odobri: Ana');
    expect(mockPost).toHaveBeenCalledWith('/households/requests/r1/approve');
    expect(mockHouseholds.refresh).toHaveBeenCalled();
    expect(mockRefreshUser).toHaveBeenCalled();
    expect(mockToast.success).toHaveBeenCalledWith('Novi član: Ana');
  });

  test('declining', async () => {
    await screen();
    await press('Odbij: Ana');
    expect(mockPost).toHaveBeenCalledWith('/households/requests/r1/decline');
  });

  test('somebody else answered first: says so and reads again', async () => {
    mockPost.mockImplementation(() => refused(404, { code: 'NOT_WAITING' }));
    await screen();
    mockServer = { ...mockServer, requests: [] };
    await press('Odobri: Ana');
    expect(mockToast.error).toHaveBeenCalledWith('Na ovaj zahtev je već odgovoreno.');
    expect(words()).not.toContain('Ana traži da uđe');
  });
});

test('somebody let in by another member: this phone learns of it, for the count, the colours and the filters', async () => {
  await screen();
  expect(mockHouseholds.refresh).not.toHaveBeenCalled();
  act(() => tree.unmount());
  mockServer.members = [V, T, { _id: 'a', name: 'Ana', email: 'ana@primer.rs' }];
  await screen();
  expect(mockHouseholds.refresh).toHaveBeenCalledTimes(1);
});

test('opened from "Ana asks to come in" after somebody else has answered, it says so', async () => {
  await screen({ asked: 1 });
  expect(mockToast.info).toHaveBeenCalledWith('Taj zahtev više ne čeka odgovor.');
  act(() => tree.unmount());
  mockToast.info.mockReset();
  mockServer.requests = [ANA];
  await screen({ asked: 2 });
  expect(mockToast.info).not.toHaveBeenCalled();
});

test('an approval that went through is not called a failure because a read after it was', async () => {
  mockServer.requests = [ANA];
  mockRefreshUser.mockImplementationOnce(() => Promise.reject({ code: 'ERR_NETWORK' }));
  await screen();
  await press('Odobri: Ana');
  expect(mockToast.success).toHaveBeenCalledWith('Novi član: Ana');
  expect(mockToast.error).not.toHaveBeenCalled();
});

describe('the owner', () => {
  test('is marked, and only the owner can open another member', async () => {
    await screen();
    expect(words()).toContain('vlasnik');
    expect(button('Tijana')).toBeDefined();
    expect(button('Vladimir')).toBeUndefined();
    act(() => tree.unmount());
    mockServer = { ...mockServer, viewer: 't' };
    await screen();
    expect(words()).toContain('vlasnik');
    expect(button('Tijana')).toBeUndefined();
    expect(button('Vladimir')).toBeUndefined();
  });

  test('removes a member only after typing the name of the household', async () => {
    await screen();
    await press('Tijana');
    expect(words()).toContain('član od 3. jula');
    await press('Ukloni iz domaćinstva');
    expect(words()).toContain('Ukloniti: Tijana?');
    await type('Kuca');
    await press('Ukloni');
    expect(mockPost).not.toHaveBeenCalled();
    expect(words()).toContain('ne poklapa');
    await type(' Kuća ');
    await press('Ukloni');
    expect(mockPost).toHaveBeenCalledWith('/households/members/t/remove', { confirmName: 'Kuća' });
    expect(mockToast.success).toHaveBeenCalledWith('Tijana više nije član');
    expect(mockRefreshUser).toHaveBeenCalled();
  });

  test('hands it over after one question', async () => {
    await screen();
    await press('Tijana');
    await press('Prenesi vlasništvo');
    expect(words()).toContain('Preneti vlasništvo?');
    expect(mockPost).not.toHaveBeenCalled();
    await press('Prenesi');
    expect(mockPost).toHaveBeenCalledWith('/households/owner', { user: 't' });
  });

  test('without a connection nothing is done and the sheet says so', async () => {
    mockPost.mockImplementation(() => Promise.reject({ code: 'ERR_NETWORK' }));
    await screen();
    await press('Tijana');
    await press('Prenesi vlasništvo');
    await press('Prenesi');
    expect(words()).toContain('Nema veze sa serverom');
    expect(mockToast.success).not.toHaveBeenCalled();
  });

  test('leaving says who becomes the owner; a member leaving does not', async () => {
    await screen();
    await press('Napusti domaćinstvo');
    expect(words()).toContain('Novi vlasnik: Tijana');
    act(() => tree.unmount());
    mockServer = { ...mockServer, viewer: 't' };
    await screen();
    await press('Napusti domaćinstvo');
    expect(words()).not.toContain('Novi vlasnik');
  });
});

describe('the phone of somebody who was removed', () => {
  const lost = { id: 'a', name: 'Kuća', to: { id: 'b', name: 'Tijanino domaćinstvo' } };
  const e = (id, household, state = 'waiting') => ({ id, state, method: 'post', url: '/expenses', household, queuedAt: Date.now(), data: '{"amount":1}' });

  test('starts from its first screen in the other household, and says what happened', async () => {
    mockHouseholds.lost = lost;
    await show(<HouseholdNews />);
    expect(mockReset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Tabs' }] });
    expect(words()).toContain('Više nisi član: Kuća');
    expect(words()).toContain('Prebačeno je na „Tijanino domaćinstvo”');
    expect(words()).not.toContain('nije poslat');
  });

  test('counts what was never sent to the one that is gone', async () => {
    mockHouseholds.lost = lost;
    mockQueue = { pending: [e(1, 'a'), e(2, 'b')], refused: [e(3, 'a', 'refused')], unconfirmed: [] };
    await show(<HouseholdNews />);
    expect(words()).toContain('2 unosa za „Kuća” nisu poslata');
  });

  test('a household whose name is not known', async () => {
    mockHouseholds.lost = { ...lost, name: null };
    await show(<HouseholdNews />);
    expect(words()).toContain('Više nisi član domaćinstva');
  });
});

test('being let in is said once, with a way to open it', async () => {
  mockHouseholds.approved = { id: 'c', name: 'Vikendica' };
  await show(<HouseholdNews />);
  expect(mockToast.added).toHaveBeenCalledWith('Zahtev je odobren: Vikendica', expect.any(Function));
  expect(mockHouseholds.clearApproved).toHaveBeenCalled();
  mockToast.added.mock.calls[0][1]();
  expect(mockHouseholds.switchTo).toHaveBeenCalledWith('c');
});

test('on Home the card is one line that opens the household screen', async () => {
  mockHouseholds.requests = [{ id: 'r9', status: 'waiting', createdAt: new Date().toISOString() }];
  const onPress = jest.fn();
  await show(<AskedCard line onPress={onPress} />);
  expect(words()).toContain('Zahtev je poslat');
  expect(button('Povuci zahtev')).toBeUndefined();
  await press('Zahtev je poslat');
  expect(onPress).toHaveBeenCalled();
  mockHouseholds.requests = [];
  act(() => tree.unmount());
  await show(<AskedCard line onPress={onPress} />);
  expect(tree.toJSON()).toBeNull();
});

test('somebody who came with a code is not told to invite a partner while they wait', async () => {
  const steps = (waiting) => <FirstStepsCard variant="creator" done={{ income: true, expense: false, invite: false, count: 1, total: 3 }} waiting={waiting} onStep={jest.fn()} />;
  await show(steps(false));
  expect(words()).toContain('Pozovi partnera');
  expect(words()).toContain('1 od 3');
  act(() => tree.unmount());
  await show(steps(true));
  expect(words()).not.toContain('Pozovi partnera');
  expect(words()).toContain('Prva dva koraka');
  expect(words()).toContain('1 od 2');
});
