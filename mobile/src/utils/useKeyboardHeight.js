import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

// Height of the on-screen keyboard, or 0 when it is closed.
//
// Expo SDK 54 enforces edge-to-edge on Android, which breaks both
// KeyboardAvoidingView and the native windowSoftInputMode=resize setting: the
// root view no longer actually resizes when the keyboard opens, so there is
// nothing to "avoid" into. Reading the real keyboardDidShow height and padding
// by hand is what works.
//
// Modals need this separately from the rest of the app — they render in their
// own native window, so padding applied by the screen underneath does not
// reach them.
export default function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return height;
}

// Where the top of the keyboard is, in window coordinates, or null when it is
// closed. A screen compares this with where its own bottom edge is, because
// the keyboard's height alone says nothing about how much of a particular
// screen it covers: inside a tab, the screen ends above the tab bar and the
// navigation bar, and padding by the full height left that much empty space
// between a form and the keys.
export function useKeyboardTop() {
  const [top, setTop] = useState(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => setTop(e.endCoordinates.screenY));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setTop(null));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return top;
}
