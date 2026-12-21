import React, { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { useFonts, Outfit_300Light, Outfit_500Medium, Outfit_600SemiBold } from '@expo-google-fonts/outfit';
import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
} from '@expo-google-fonts/ibm-plex-sans';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { SettingsProvider } from './src/context/SettingsContext';
import { AuthProvider } from './src/context/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';
import ErrorBoundary from './src/components/ErrorBoundary';
import { HouseholdProvider } from './src/context/HouseholdContext';
import { PersonColorsProvider } from './src/context/PersonColorsContext';
import { initErrorReporting, reportError } from './src/utils/errorReporting';
import DuoSplash from './src/components/duo/DuoSplash';
import PondIntro, { INTRO_BG } from './src/components/intro/PondIntro';
import { IS_DESIGN } from './src/theme/variant';
import useAppUpdates from './src/utils/useAppUpdates';

// Started before the tree renders so a crash during startup is still caught.
// No-ops safely when the DSN is unset or the native module isn't in this build.
initErrorReporting(Constants.expoConfig?.extra?.sentryDsn);

// How long the splash will wait for its typeface before going ahead without
// it. Long enough for a normal load, short enough that nobody stares at a
// blank screen wondering whether the app is broken.
const FONT_DEADLINE_MS = 2500;

// And a ceiling on the intro itself. The animation reports its own completion,
// but nothing that stands between the user and their app should depend on a
// callback firing — if it ever does not, this hands over anyway.
const INTRO_DEADLINE_MS = 6000;

function ThemedStatusBar({ intro = false }) {
  const { theme } = useTheme();
  // While the night pond is on top, light icons whatever the theme.
  return <StatusBar style={intro ? 'light' : theme.statusBarStyle} />;
}

export default function App() {
  // Before anything else: make sure the app running is the app that was
  // published. Without this it launched whatever it already had and applied
  // the new bundle one cold start later — see useAppUpdates.
  useAppUpdates();

  // The splash plays once per launch and hands over when it finishes.
  // Outfit is the face that gets noticed — titles, and above all amounts.
  // Plex Sans is the one that gets read. A family named in the tokens but not
  // loaded here does not fail loudly: React Native quietly substitutes the
  // system font, and the app looks almost right everywhere.
  const [fontsLoaded, fontError] = useFonts({
    Outfit_300Light,
    Outfit_500Medium,
    Outfit_600SemiBold,
    IBMPlexSans_400Regular,
    IBMPlexSans_500Medium,
    IBMPlexSans_600SemiBold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  });
  const [introDone, setIntroDone] = useState(false);
  const [waitedForFont, setWaitedForFont] = useState(false);

  // Waiting for the font avoids a visible seam: without it the name renders in
  // the system face, then re-measures and jumps when the real one arrives.
  //
  // But waiting must have an end. This gate previously had neither an error
  // path nor a deadline, so a font that never resolved left the app sitting on
  // a blank navy screen with no way forward — a hang, which is worse than the
  // seam it was avoiding and worse than a crash, since nothing is even
  // reported. A missing typeface is a cosmetic problem; it must never be able
  // to hold the whole app.
  useEffect(() => {
    const fontTimer = setTimeout(() => setWaitedForFont(true), FONT_DEADLINE_MS);
    const introTimer = setTimeout(() => setIntroDone(true), INTRO_DEADLINE_MS);
    return () => {
      clearTimeout(fontTimer);
      clearTimeout(introTimer);
    };
  }, []);

  const fontSettled = fontsLoaded || !!fontError || waitedForFont;

  // Worth knowing about: the app still works, but the splash is not what it
  // was designed to be, and silence would hide that indefinitely.
  useEffect(() => {
    if (fontError) reportError(fontError, { stage: 'font-load' });
  }, [fontError]);

  // The redesign: the pond plays on top while the app loads underneath, so
  // the hand-over is a fade straight into a ready screen. The scene needs no
  // font until the name appears, so it starts at once.
  if (IS_DESIGN) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: INTRO_BG }}>
          {fontSettled ? <AppTree intro={!introDone} /> : null}
          {!introDone ? (
            <PondIntro onFinish={() => setIntroDone(true)} fontFamily={fontsLoaded ? 'Outfit_600SemiBold' : undefined} />
          ) : null}
          {!fontSettled ? <StatusBar style="light" /> : null}
        </View>
      </SafeAreaProvider>
    );
  }

  if (!introDone && !fontSettled) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#0C447C' }} />
        <StatusBar style="light" />
      </SafeAreaProvider>
    );
  }

  if (!introDone) {
    return (
      <SafeAreaProvider>
        {/* No ThemeProvider here: it reads the logged-in account to pick a
            palette, and the splash has its own fixed colours anyway. */}
        {/* The tagline is English copy in a Serbian app, so it stays off
            until it has been written and translated. */}
        <DuoSplash
          loop={false}
          showTagline={false}
          onFinish={() => setIntroDone(true)}
          fontFamily={fontsLoaded ? 'Outfit_500Medium' : undefined}
        />
        <StatusBar style="light" />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <AppTree />
    </SafeAreaProvider>
  );
}

// The outer boundary catches what the per-tab ones cannot: a provider or the
// navigator itself throwing. Without it such an error unmounts everything and
// the app vanishes off the screen.
function AppTree({ intro = false }) {
  return (
    <ErrorBoundary name="app">
      {/* AuthProvider must wrap Theme/Settings — both personalize their
          storage per logged-in account, so they need to know who's logged in. */}
      <AuthProvider>
        <ThemeProvider>
          <SettingsProvider>
            {/* Households before colours: a member's colour is their place in
                the household being looked at, so the colours have to know
                which one that is. Both sit inside AuthProvider, since both
                belong to the signed-in account and must go on sign out. */}
            <HouseholdProvider>
              <PersonColorsProvider>
                <RootNavigator />
              </PersonColorsProvider>
            </HouseholdProvider>
            <ThemedStatusBar intro={intro} />
          </SettingsProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
