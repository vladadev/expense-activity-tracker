import { act, create } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import ChangePasswordScreen from '../src/screens/ChangePasswordScreen';

// The form drawn for real: what each answer from the server ends in.
const mockToast = { success: jest.fn(), error: jest.fn() };
const mockChange = jest.fn();
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), addListener: () => () => {} }) }));
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/components/Screen', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ changePassword: mockChange }) }));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: false, background: '#F4F2EC', surface: '#FFFFFF', border: '#D9D5CA', text: '#14201C', textSecondary: '#5E6B66', primary: '#0E7C66', danger: '#B42318', success: '#15803D' } }),
}));
jest.mock('../src/context/SettingsContext', () => {
  const { translations } = require('../src/i18n/translations');
  const t = (key, params) => Object.entries(params || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations.sr[key] || key);
  return { useSettings: () => ({ t, language: 'sr' }) };
});

let tree;
const goBack = jest.fn();
const words = () => tree.root.findAllByType(Text).map((n) => [n.props.children].flat(9).filter((c) => typeof c === 'string').join('')).join('\n');
async function send(answer) {
  mockChange.mockReset().mockImplementation(answer);
  await act(async () => { tree = create(<ChangePasswordScreen navigation={{ goBack }} />); });
  const inputs = tree.root.findAllByType(TextInput);
  for (const [i, v] of ['old password', 'a new password', 'a new password'].entries()) await act(async () => { inputs[i].props.onChangeText(v); });
  const save = tree.root.findAll((n) => /lozinku$/.test(n.props.accessibilityLabel || '') && /^Promeni/.test(n.props.accessibilityLabel) && typeof n.props.onPress === 'function')[0];
  await act(async () => { await save.props.onPress(); });
  await act(async () => {});
}
const refused = (status, data) => () => Promise.reject({ response: { status, data } });
beforeEach(() => { goBack.mockReset(); mockToast.success.mockReset(); mockToast.error.mockReset(); });
afterEach(() => act(() => tree.unmount()));

test('changed: says so and closes', async () => {
  await send(() => Promise.resolve());
  expect(mockToast.success).toHaveBeenCalled();
  expect(goBack).toHaveBeenCalled();
});

test('a wrong current password is never reported as changed: the form stays, and the field says why', async () => {
  await send(refused(401, { error: 'Current password is incorrect' }));
  expect(mockToast.success).not.toHaveBeenCalled();
  expect(goBack).not.toHaveBeenCalled();
  expect(words()).toContain('Trenutna lozinka nije tačna.');
});

test('after too many wrong ones it says how long to wait', async () => {
  await send(refused(429, { code: 'SLOW_DOWN', retryAfter: 60, error: 'Too many attempts' }));
  expect(mockToast.success).not.toHaveBeenCalled();
  expect(goBack).not.toHaveBeenCalled();
  expect(words()).toContain('Previše pogrešnih pokušaja. Probaj ponovo za 1 min.');
});

test('a leaked one: the form stays, and the new password says why', async () => {
  await send(refused(400, { code: 'INVALID', field: 'newPassword', why: 'leaked', error: 'x' }));
  expect(goBack).not.toHaveBeenCalled();
  expect(mockToast.error).not.toHaveBeenCalled();
  expect(words()).toContain('Ova lozinka je na spisku procurelih sa drugih sajtova. Izaberi drugu.');
});

test('a short one is not sent', async () => {
  await act(async () => { tree = create(<ChangePasswordScreen navigation={{ goBack }} />); });
  expect(words()).toContain('Najmanje 12 znakova.');
  await act(async () => { tree.root.findAllByType(TextInput)[1].props.onChangeText('12345678'); });
  expect(words()).toContain('Još 4 znak');
});
