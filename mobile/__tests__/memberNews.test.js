import { act, create } from 'react-test-renderer';
import { StyleSheet, Text } from 'react-native';
import { describe as say, FeedRow, createFeedStyles } from '../src/components/feed/FeedRow';
import { groupNotifications, notificationTarget } from '../src/utils/notificationFeed';
import { activityKind, countActivity, filterActivity, isOpenable, latestActivity } from '../src/utils/activityFeed';
import { openNotificationTarget } from '../src/utils/openNotification';
import { translations } from '../src/i18n/translations';

// Who asked, came, left, was removed, became the owner: in the bell, in the
// history, and from a tap on a push.
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
jest.mock('../src/context/SettingsContext', () => ({ useSettings: () => ({ t: (k) => k, language: 'sr' }) }));

const t = (key, p) => Object.entries(p || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations.sr[key] || key);
const theme = { isDark: false, text: '#000000', textSecondary: '#666666', primary: '#0E7C66', surface: '#FFFFFF', background: '#F4F2EC', border: '#DDDDDD', success: '#15803D' };
const ctx = { t, theme, gold: '#B8860B', categories: {} };
const ACTION = { asked: 'create', joined: 'create', declined: 'update', owner: 'update', left: 'delete', removed: 'delete' };
let n = 0;
const log = (change, person = 'Marko', actor = 'Tijana', at = '2026-12-25T10:00:00Z') => ({
  _id: `m${++n}`, entityType: 'member', action: ACTION[change], entityId: person.toLowerCase(), user: actor.toLowerCase(), userName: actor, details: { change, name: person }, createdAt: at,
});

describe('in words', () => {
  test.each([
    ['asked', 'Marko traži da uđe', ''],
    ['joined', 'Marko je novi član', 'odobrava Tijana'],
    ['declined', 'Marko: zahtev nije odobren', 'odbija Tijana'],
    ['left', 'Marko više nije član', ''],
    ['removed', 'Marko više nije član', 'uklanja Tijana'],
    ['owner', 'Marko je sada vlasnik', 'prenosi Tijana'],
  ])('%s', (change, title, kind) => {
    expect(say(log(change), ctx)).toMatchObject({ title, kind, amount: null, tile: { person: 'Marko' } });
  });

  test('a kind of news this version has no words for is not a raw key', () => {
    expect(say(log('crowned'), ctx)).toMatchObject({ title: 'Marko', kind: '' });
  });

  test('is a person’s own row: their initial, and never crossed out, also when they left', () => {
    let tree;
    const row = log('removed');
    act(() => {
      tree = create(<FeedRow row={{ ...row, logs: [row] }} info={say(row, ctx)} sub="x" styles={createFeedStyles(theme)} theme={theme} personColor={(name) => (name === 'Marko' ? '#111111' : '#222222')} />);
    });
    const texts = tree.root.findAllByType(Text);
    const title = texts.find((x) => x.props.children === 'Marko više nije član');
    expect(StyleSheet.flatten(title.props.style).textDecorationLine).toBeUndefined();
    expect(texts.filter((x) => x.props.children === 'M')).toHaveLength(1);
    expect(texts.filter((x) => x.props.children === 'T')).toHaveLength(0);
    act(() => tree.unmount());
  });
});

test('never folds into one row: each is about somebody else', () => {
  expect(groupNotifications([log('joined', 'Ana'), log('joined', 'Marko')])).toHaveLength(2);
});

test('in the history: under everything and under the account, and nothing to open', () => {
  const logs = [log('joined'), { _id: 'a', entityType: 'auth', action: 'login' }, { _id: 'e', entityType: 'expense', action: 'create', entityId: '1' }];
  expect(activityKind(logs[0])).toBe('member');
  expect(filterActivity(logs, 'all').map((l) => l._id)).toEqual([logs[0]._id, 'e']);
  expect(filterActivity(logs, 'account').map((l) => l._id)).toEqual([logs[0]._id, 'a']);
  expect(countActivity(logs)).toMatchObject({ all: 2, account: 2, money: 1 });
  expect(isOpenable(logs[0])).toBe(false);
  expect(latestActivity(logs)).toBe(logs[0]);
});

describe('a tap', () => {
  const push = (over) => notificationTarget({ entityType: 'member', entityId: 'marko', household: 'h1', action: 'asked', ...over });
  function deps(over = {}) {
    const calls = { navigate: [], toast: [], switchTo: [] };
    return {
      calls,
      navigate: (...a) => calls.navigate.push(a),
      toast: (m) => calls.toast.push(m),
      switchTo: async (id) => calls.switchTo.push(id),
      t: (k) => k,
      households: [{ id: 'h1', name: 'Kuća' }],
      activeId: 'h1',
      viewerId: 'vladimir',
      refreshHouseholds: async () => [{ id: 'h1', name: 'Kuća' }],
      ...over,
    };
  }
  const household = (asked) => ['Settings', { screen: 'Household', initial: false, params: { asked } }];

  test('on a request opens the household, where it is answered', async () => {
    const d = deps();
    expect(await openNotificationTarget(push(), d)).toBe('opened');
    expect(d.calls.navigate).toEqual([household(expect.any(Number))]);
  });

  test('on the row in the bell does the same', async () => {
    const row = groupNotifications([log('asked')])[0];
    const d = deps();
    await openNotificationTarget(notificationTarget(row), d);
    expect(d.calls.navigate).toEqual([household(expect.any(Number))]);
  });

  test('on other news of members opens the household, looking for no request', async () => {
    const d = deps();
    await openNotificationTarget(push({ action: 'left' }), d);
    expect(d.calls.navigate).toEqual([household(undefined)]);
  });

  test('on "your request was approved" opens the new household, which this phone has not heard of', async () => {
    const d = deps({ viewerId: 'marko', activeId: 'own', households: [{ id: 'own', name: 'M' }], refreshHouseholds: async () => [{ id: 'own', name: 'M' }, { id: 'h1', name: 'Kuća' }] });
    expect(await openNotificationTarget(push({ action: 'joined' }), d)).toBe('opened');
    expect(d.calls.switchTo).toEqual(['h1']);
    expect(d.calls.navigate).toEqual([['Tabs', { screen: 'Home' }]]);
  });

  test('a household the person is truly not in is still said to be so, and no connection is no verdict', async () => {
    const gone = deps({ households: [], activeId: 'own', refreshHouseholds: async () => [] });
    expect(await openNotificationTarget(push(), gone)).toBe('not-member');
    const offline = deps({ households: [], activeId: 'own', refreshHouseholds: async () => null });
    expect(await openNotificationTarget(push(), offline)).toBe('offline');
    expect(offline.calls.toast).toEqual(['notif.offline']);
  });
});
