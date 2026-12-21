import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';
import { ToastProvider, useToast } from '../src/components/Toast';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../src/theme/variant', () => ({ IS_DESIGN: true }));
jest.mock('../src/utils/haptics', () => ({ notifyError: jest.fn(), notifySuccess: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({
    theme: { isDark: true, surface: '#1A2421', border: '#2A3531', text: '#FFFFFF', textSecondary: '#99AAAA',
      primary: '#2FA383', success: '#34D399', danger: '#F87171' },
  }),
}));

let api;
function Grab() {
  api = useToast();
  return <Text>screen</Text>;
}

function mount() {
  let tree;
  act(() => {
    tree = create(<ToastProvider><Grab /></ToastProvider>);
  });
  return tree;
}

const hosts = (tree, id) => tree.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');

test('in the redesign the toast sits at the top and its timer is inside the card', () => {
  jest.useFakeTimers();
  const tree = mount();
  act(() => api.success('Sačuvano'));
  const [card] = hosts(tree, 'toast-card');
  expect(card).toBeTruthy();
  // The draining bar is cut by the card's own rounded corners.
  expect(card.findAll((n) => n.props.testID === 'toast-bar' && typeof n.type === 'string').length).toBe(1);
  const [wrap] = hosts(tree, 'toast-wrap');
  const flat = [].concat(wrap.props.style).reduce((a, s) => ({ ...a, ...(s || {}) }), {});
  expect(flat.top).toBeGreaterThanOrEqual(24);
  expect(flat.bottom).toBeUndefined();
  act(() => tree.unmount());
  jest.useRealTimers();
});

test('it can be thrown away with a finger', () => {
  jest.useFakeTimers();
  const tree = mount();
  act(() => api.success('Sačuvano'));
  const [card] = hosts(tree, 'toast-swipe');
  expect(typeof card.props.onResponderRelease).toBe('function');
  act(() => tree.unmount());
  jest.useRealTimers();
});
