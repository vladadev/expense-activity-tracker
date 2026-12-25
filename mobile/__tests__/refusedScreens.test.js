import { act, create } from 'react-test-renderer';
import { Linking, TextInput } from 'react-native';
import ItemSheet from '../src/components/lists/ItemSheet';
import QuickAddBar from '../src/components/lists/QuickAddBar';
import ManageCategoriesScreen from '../src/screens/ManageCategoriesScreen';

// What happens to what a person typed when some of it cannot be saved.
const mockToast = { success: jest.fn(), error: jest.fn(), added: jest.fn(), undo: jest.fn() };
const mockUpdate = jest.fn();
const mockAdd = jest.fn();
const mockCategory = { add: jest.fn(), rename: jest.fn() };
jest.mock('@react-native-community/datetimepicker', () => ({ DateTimePickerAndroid: { open: jest.fn() } }));
jest.mock('../src/components/category/CategoryTile', () => ({ Glyph: () => null }));
jest.mock('../src/components/lists/ListIcon', () => () => null);
jest.mock('../src/components/lists/TargetSheet', () => () => null);
jest.mock('../src/components/lists/SoonList', () => ({ whenText: () => '' }));
jest.mock('../src/components/lists/Sheet', () => ({ children, onClose }) => children(onClose));
jest.mock('../src/components/Screen', () => ({ children }) => children);
jest.mock('../src/components/Toast', () => ({ useToast: () => mockToast }));
jest.mock('../src/utils/useListHistory', () => () => ({ listItems: [], suggestFor: () => [] }));
jest.mock('../src/context/HouseholdContext', () => ({ useHouseholds: () => ({ activeId: 'h' }) }));
jest.mock('../src/context/PersonColorsContext', () => ({ usePersonColor: () => () => '#2563EB', usePersonName: () => () => '' }));
jest.mock('../src/context/WishlistItemsContext', () => ({
  useWishlistItems: () => ({ updateItem: mockUpdate, addItem: mockAdd, deleteItem: jest.fn(), togglePurchased: jest.fn() }),
}));
jest.mock('../src/context/CategoriesContext', () => ({
  useCategories: () => ({
    wishlistCategories: [{ _id: 'l', name: 'Za stan', scope: 'wishlist' }],
    todoCategories: [],
    expenseCategories: [{ _id: 'c', name: 'Hrana' }],
    eventCategories: [],
    addCategory: mockCategory.add,
    renameCategory: mockCategory.rename,
  }),
}));
jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: { isDark: false, background: '#FFFFFF', surface: '#FFFFFF', border: '#DDDDDD', text: '#111111', textSecondary: '#555555', primary: '#1E8E70', danger: '#B91C1C' } }),
}));
jest.mock('../src/context/SettingsContext', () => {
  const { translations } = require('../src/i18n/translations');
  const t = (key, params) => Object.entries(params || {}).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations.sr[key] || key);
  return { useSettings: () => ({ t, language: 'sr', currency: 'RSD', formatAmount: String }) };
});

let tree;
const show = async (el) => {
  await act(async () => {
    tree = create(el);
  });
};
const inputs = () => tree.root.findAllByType(TextInput);
const field = (label) => inputs().find((n) => n.props.accessibilityLabel === label);
const type = (input, value) => act(async () => input.props.onChangeText(value));
const queued = () => Promise.reject(Object.assign(new Error('offline'), { queued: true }));
const refused = (data) => Promise.reject({ response: { status: 400, data } });

beforeEach(() => {
  [...Object.values(mockToast), mockUpdate, mockAdd, ...Object.values(mockCategory)].forEach((f) => f.mockReset().mockResolvedValue(undefined));
});

afterEach(() => act(async () => tree.unmount()));

describe("a thing's details", () => {
  const item = { _id: 'i', title: 'Tiganj', link: 'https://x.rs/1', notes: '', category: 'l' };
  const open = () => show(<ItemSheet item={item} scope="wishlist" visible onClose={() => {}} />);
  const close = () => act(async () => tree.root.findByType(ItemSheet).children[0].props.onClose());

  test('a link that is no address is not sent, and the note beside it is', async () => {
    await open();
    await type(field('Link'), 'u prodavnici');
    await type(field('Napomena'), 'veliki');
    await close();
    expect(mockUpdate).toHaveBeenCalledWith('i', { notes: 'veliki' });
    expect(mockToast.error).toHaveBeenCalledWith('Link nije sačuvan: to nije web adresa.');
  });

  test('of a sentence shared by a shop, the address is kept', async () => {
    await open();
    await type(field('Link'), 'Vidi ovo https://temu.com/a super je');
    await close();
    expect(mockUpdate).toHaveBeenCalledWith('i', { link: 'https://temu.com/a' });
    expect(mockToast.error).not.toHaveBeenCalled();
  });

  test('the arrow opens a web page and nothing else', async () => {
    const url = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await open();
    const arrow = () => tree.root.findAll((n) => n.props.accessibilityRole === 'link' && n.props.onPress)[0];
    await type(field('Link'), 'temu.com');
    arrow().props.onPress();
    expect(url).toHaveBeenLastCalledWith('https://temu.com');
    await type(field('Link'), 'tel:123');
    expect(arrow()).toBeUndefined();
    url.mockRestore();
  });

  test('what the server refuses is said by its reason', async () => {
    mockUpdate.mockImplementation(() => refused({ code: 'INVALID', why: 'list' }));
    await open();
    await type(field('Napomena'), 'x');
    await close();
    expect(mockToast.error).toHaveBeenCalledWith('Ta lista više ne postoji.');
  });
});

test('a line too long for a name stays in the bar', async () => {
  await show(<QuickAddBar scope="wishlist" target={{ listId: 'l' }} onPickTarget={() => {}} onOpen={() => {}} onNewList={() => {}} />);
  const long = 'reč '.repeat(60).trim();
  await type(inputs()[0], long);
  await act(async () => inputs()[0].props.onSubmitEditing());
  expect(mockAdd).not.toHaveBeenCalled();
  expect(mockToast.error).toHaveBeenCalledWith('Tekst je predugačak: najviše 200 znakova.');
  expect(inputs()[0].props.value).toBe(long);
});

describe('a new category', () => {
  const add = async () => {
    await show(<ManageCategoriesScreen route={{}} />);
    await type(inputs()[0], 'Pokloni');
    await act(async () => tree.root.findAll((n) => typeof n.props.onPress === 'function' && 'disabled' in n.props)[0].props.onPress());
  };

  test('without a connection is kept, not reported as a duplicate', async () => {
    mockCategory.add.mockImplementation(queued);
    await add();
    expect(mockToast.error).not.toHaveBeenCalled();
    expect(mockToast.success).toHaveBeenCalled();
    expect(inputs()[0].props.value).toBe('');
  });

  test('with a taken name says that, and keeps the name', async () => {
    mockCategory.add.mockImplementation(() => Promise.reject({ response: { status: 409, data: { error: 'x' } } }));
    await add();
    expect(mockToast.error).toHaveBeenCalledWith('Taj naziv već postoji.');
    expect(inputs()[0].props.value).toBe('Pokloni');
  });
});
