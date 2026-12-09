import { useCallback, useRef } from 'react';
import { Animated } from 'react-native';

// A short dissolve when a tap changes what a screen is showing — a month, a
// person, a currency — so the new figures arrive rather than snap in.
//
// THE RULE: the Animated.View that wears this opacity must stay mounted for
// as long as the screen does. Never put it behind a condition.
//
// A native-driven value whose last view unmounts is detached, and detaching
// stops its animation wherever it stands. Analysis broke on exactly this: a
// tap on Godišnje or Štednja set the opacity to 0 and started the fade, the
// same render swapped the content for a skeleton (unmounting the view), the
// fade stopped at 0, and when the figures arrived they were drawn fully
// transparent. The screen looked empty until some other tap ran the fade
// again with the view in place. Keep the wrapper mounted and put the
// condition inside it.
export default function useContentFade(duration = 150) {
  const opacity = useRef(new Animated.Value(1)).current;
  const pulse = useCallback(() => {
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration, useNativeDriver: true }).start();
  }, [opacity, duration]);
  return [opacity, pulse];
}
