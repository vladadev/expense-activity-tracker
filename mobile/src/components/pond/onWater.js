import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { setStatusBarStyle } from 'expo-status-bar';
import { useTheme } from '../../context/ThemeContext';

// What it takes to put anything on top of the water.
//
// The pond is dark in both themes — the day sky is deep green, the night sky
// is nearly black — so ink over it does not come from the palette. It is this
// one colour in both, which is also the Pond background, so a title over the
// water and the page under it are made of the same stuff.

export const ON_WATER = '#F4F2EC';
// A second line under a title: present, but not competing with it.
export const ON_WATER_DIM = 'rgba(244,242,236,0.78)';

// A soft dark halo under type that sits straight on the scene. The scene is
// dark on the whole, but not everywhere: the snow on the peaks, the sun and
// the moon are nearly the colour of the type itself, and where a word crosses
// one of them it went missing ("Dobro veče" over the peaks, 10 December). A
// halo darkens only the few pixels around each letter, so the picture behind
// stays as it is everywhere else.
export const ON_WATER_HALO = {
  textShadowColor: 'rgba(2, 22, 18, 0.75)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 8,
};

// The veil under a control that floats on the water — the switch on Money,
// the calendar and the lists. The sun or the moon stands right behind its
// second half, so this has to be dark enough that a light label stays legible
// on bare glow: at 0.42 the inactive label vanished into the moon.
export function waterVeil(isDark) {
  return isDark ? 'rgba(4, 15, 20, 0.72)' : 'rgba(5, 44, 37, 0.66)';
}

// The label of the switch's other half: full strength, with the halo. Which
// half is chosen is carried by the light pill behind it, not by dimming this
// one into the glow.
export const WATER_LABEL = { color: ON_WATER, ...ON_WATER_HALO };

// The app sets the status bar from the theme, which is right everywhere except
// here: on a screen with water behind the top, `pondLight` asks for dark icons
// and puts them on the darkest thing in the app.
//
// Tied to focus, and restoring the theme's own style on the way out. Rendering
// another <StatusBar style="light" /> instead would be shorter and wrong —
// expo-status-bar applies a style and does not put the previous one back, so
// leaving this screen would leave light icons on the light screen after it.
// `enabled` is a flag rather than a reason not to call this: the shared header
// decides whether it has water behind it from its props, and a hook that is
// sometimes called and sometimes not is the one rule React does not bend.
export function useStatusBarOnWater(enabled = true) {
  const { theme } = useTheme();
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      setStatusBarStyle('light');
      return () => setStatusBarStyle(theme.statusBarStyle);
    }, [enabled, theme.statusBarStyle])
  );
}
