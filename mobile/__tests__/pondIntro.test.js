import { act, create } from 'react-test-renderer';
import { AccessibilityInfo } from 'react-native';
import PondIntro from '../src/components/intro/PondIntro';
import LeafLoader from '../src/components/duo/LeafLoader';

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

function mount(el) {
  let tree;
  act(() => {
    tree = create(el);
  });
  return tree;
}

describe('the opening', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('draws, plays and hands over to the app', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const onFinish = jest.fn();
    const tree = mount(<PondIntro onFinish={onFinish} />);
    expect(tree.toJSON()).toBeTruthy();
    // The working name, in the scene and in its reflection.
    const names = tree.root.findAll((n) => n.type === 'Text' && n.props.children === 'Pond Keep');
    expect(names.length).toBeGreaterThanOrEqual(2);
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      jest.advanceTimersByTime(4000);
    });
    expect(onFinish).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  test('with motion turned off it shows the finished scene and still hands over', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const onFinish = jest.fn();
    const tree = mount(<PondIntro onFinish={onFinish} />);
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
      jest.advanceTimersByTime(2000);
    });
    expect(onFinish).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});

test('the leaf loader draws at every size the app uses', () => {
  [16, 18, 20, 22, 64].forEach((size) => {
    const tree = mount(<LeafLoader size={size} />);
    expect(tree.toJSON()).toBeTruthy();
    act(() => tree.unmount());
  });
});
