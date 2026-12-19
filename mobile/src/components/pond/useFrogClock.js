import { useContext, useEffect, useRef } from 'react';
import { Animated, AppState, AccessibilityInfo, Easing } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

// One clock per frog: a value running 0 to 1 over the pose's period, on the
// native driver, so the whole pose moves on the UI thread with no JavaScript
// per frame.
//
// It runs only while someone can see it. Stopping is done from the event
// itself — blur, background, motion turned off — and not through React state,
// because a screen that is blurred is frozen, and a frozen screen never
// commits the state change that would have stopped it. A loop left running on
// a hidden tab costs battery for nothing.

export function shouldRun({ focused, active, reduceMotion, still, done }) {
  return focused && active && !reduceMotion && !still && !done;
}

// Asked once for the whole app, not once per frog.
let reduceMotion = false;
let asked = false;
const listeners = new Set();
function watchReduceMotion() {
  if (asked) return;
  asked = true;
  const set = (v) => {
    reduceMotion = !!v;
    listeners.forEach((f) => f());
  };
  AccessibilityInfo.isReduceMotionEnabled?.().then(set, () => {});
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', set);
}

export default function useFrogClock(period, { iterations = -1, rest = 0, still = false } = {}) {
  const t = useRef(new Animated.Value(rest)).current;
  const navigation = useContext(NavigationContext);

  useEffect(() => {
    t.setValue(rest);
    if (still) return undefined;
    watchReduceMotion();

    let loop = null;
    let running = false;
    let done = false;
    let focused = navigation ? navigation.isFocused() : true;

    const sync = () => {
      const run = shouldRun({ focused, active: AppState.currentState === 'active', reduceMotion, still, done });
      if (run && !running) {
        running = true;
        t.setValue(0);
        loop = Animated.loop(
          Animated.timing(t, { toValue: 1, duration: period, easing: Easing.linear, useNativeDriver: true }),
          { iterations }
        );
        loop.start(({ finished }) => {
          if (finished && iterations > 0) {
            done = true;
            running = false;
            t.setValue(rest);
          }
        });
      } else if (!run && running) {
        running = false;
        loop?.stop();
        t.setValue(rest);
      }
    };

    listeners.add(sync);
    const app = AppState.addEventListener('change', sync);
    const offFocus = navigation?.addListener?.('focus', () => {
      focused = true;
      sync();
    });
    const offBlur = navigation?.addListener?.('blur', () => {
      focused = false;
      sync();
    });
    sync();

    return () => {
      listeners.delete(sync);
      app.remove();
      offFocus?.();
      offBlur?.();
      loop?.stop();
    };
  }, [t, period, iterations, rest, still, navigation]);

  return t;
}
