import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions, Platform, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import NotificationBell from './NotificationBell';
import ProfileButton from './ProfileButton';
import HouseholdChip from './HouseholdChip';
import PondHorizon from './pond/PondHorizon';
import { ON_WATER, ON_WATER_DIM, useStatusBarOnWater } from './pond/onWater';
import { IS_DESIGN } from '../theme/variant';
import { useKeyboardTop } from '../utils/useKeyboardHeight';
import { space, type, HIT } from '../theme/scale';

// Replaces React Navigation's native stack header everywhere in the app.
// The native header wasn't reserving space for the status bar correctly on
// this device/Android setup (overlapping content on every pushed screen,
// not just stack roots) — this JS-rendered header lives inside the same
// SafeAreaView we already confirmed works, so it can't have that problem.
//
// Keyboard handling on Android is done by hand — see useKeyboardHeight for why
// KeyboardAvoidingView and windowSoftInputMode=resize both stopped working.

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: { marginRight: 4, padding: 4 },
  privacyButton: { padding: 4, marginRight: 4 },
  title: { fontSize: 18, fontWeight: '700', flex: 1 },

  // The calm header: what a screen you push into wears in the redesign. Same
  // colours and type as the tab roots, no water. You are on "add an expense"
  // for eight seconds, movement behind a field slows the eye trying to read
  // it, and the horizon's 150 points are exactly what a form with the
  // keyboard up does not have.
  //
  // It sits on the page colour with no line under it, as the canvas draws it
  // ("Add expense"), so the screen reads as one surface with a title at the
  // top of it instead of a toolbar bolted above a page.
  calmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: space.xs,
    paddingRight: space.sm,
  },
  // The whole 48 is the target, not the 24 of the glyph inside it.
  calmBack: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  calmTitle: { ...type.title, fontSize: 20, flex: 1 },
  calmIcon: { minWidth: HIT - 8, height: HIT, alignItems: 'center', justifyContent: 'center' },
});

// showPrivacyToggle is opt-in: the eye only belongs on screens that actually
// display amounts, otherwise it is a control that appears to do nothing.
//
// showSettings is opt-out, and defaults to "wherever there is no back arrow" —
// that is, the root of a tab. Settings is reachable from every screen you can
// stop on, and does not offer itself from inside the stack it is already in.
//
// horizon puts the pond behind the header: sky, the sun or the moon, one wave.
// It is for screens that carry figures, which get a strip of the scene instead
// of the whole of it.
//
// bare renders the children and nothing else. It is for a screen that has
// become one face of another screen — Finances and Stats inside Money — where
// the title, the eye and the gear belong to the screen above, and a second
// header inside the first would be both wrong and crooked.
export default function Screen({
  title,
  children,
  showBack,
  showBell = true,
  showPrivacyToggle = false,
  showSettings,
  horizon = false,
  bare = false,
  // Extra buttons at the right end of the header, before the bell.
  headerRight = null,
}) {
  const { theme } = useTheme();
  const { t, hideAmounts, toggleHideAmounts } = useSettings();
  const navigation = useNavigation();
  const displayBack = showBack !== undefined ? showBack : navigation.canGoBack();
  // Room is made for what the keyboard actually covers of THIS screen: from
  // its top edge down to where the screen ends. Padding by the keyboard's
  // whole height lifted every form inside a tab by the tab bar and the
  // navigation bar as well, and left that much empty space between the
  // form's buttons and the keys.
  const root = useRef(null);
  const keyboardTop = useKeyboardTop();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (keyboardTop == null) {
      setKeyboardHeight(0);
      return;
    }
    // The two are measured from different tops: the keyboard from the top of
    // the screen, measureInWindow from below the status bar (it puts this
    // screen's top, which is the top of the screen, at -24). Without the
    // status bar added back, the form's buttons ended up resting on the keys.
    const offset = Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0;
    root.current?.measureInWindow((x, y, w, h) => setKeyboardHeight(Math.max(0, y + h + offset - keyboardTop)));
  }, [keyboardTop]);
  const { width } = useWindowDimensions();

  // Both the gear and the pond belong to the redesign, so the app in daily use
  // keeps the header and the tab bar it has until the whole thing moves across.
  const onWater = IS_DESIGN && horizon && !bare;
  const displaySettings = IS_DESIGN && (showSettings !== undefined ? showSettings : !displayBack);
  const chipInstead = displaySettings && !displayBack;
  useStatusBarOnWater(onWater);

  if (bare) return <>{children}</>;

  const ink = onWater ? ON_WATER : theme.text;
  // Every screen in the design build that is not on the water: the screens you
  // push into, and the two on the outer stack (notifications, your profile).
  const calm = IS_DESIGN && !onWater;

  return (
    <View ref={root} collapsable={false} style={{ flex: 1, backgroundColor: theme.background }}>
      {/* Outside the SafeAreaView on purpose: the water has to run up under
          the status bar, and the safe area is the padding that keeps the title
          out of it. */}
      {onWater && <PondHorizon width={width} fadeTo={theme.background} />}

      <SafeAreaView style={[styles.safe, !onWater && { backgroundColor: theme.background }]} edges={['top']}>
        {title != null && (
          <View
            style={[
              calm ? styles.calmHeader : styles.header,
              onWater
                ? { borderBottomColor: 'transparent', backgroundColor: 'transparent' }
                : calm
                  ? { backgroundColor: theme.background }
                  : { borderBottomColor: theme.border, backgroundColor: theme.surface },
            ]}
          >
            {/* On a tab root the household takes the title's place. The tab
                bar already says which screen you are on, and it says so in
                colour at the bottom of it; nothing else says whose figures
                these are. On a pushed screen the title stays, because there
                the tab bar no longer answers the question. */}
            {chipInstead && <HouseholdChip onWater={onWater} />}
            {displayBack && (
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={calm ? styles.calmBack : styles.backButton}
                hitSlop={calm ? undefined : { top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t('common.back')}
              >
                <Ionicons name="chevron-back" size={24} color={onWater || calm ? ink : theme.primary} />
              </TouchableOpacity>
            )}
            {chipInstead ? (
              <View style={{ flex: 1 }} />
            ) : (
              <Text
                style={[calm ? styles.calmTitle : styles.title, { color: ink }, calm && !displayBack && { marginLeft: space.sm + 4 }]}
                numberOfLines={1}
              >
                {title}
              </Text>
            )}
            {showPrivacyToggle && (
              <TouchableOpacity
                onPress={toggleHideAmounts}
                style={calm ? styles.calmIcon : styles.privacyButton}
                hitSlop={calm ? undefined : { top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={hideAmounts ? t('common.showAmounts') : t('common.hideAmounts')}
              >
                {/* On water the eye keeps its two states in brightness, not
                    in hue: the accent green is close to invisible against the
                    day sky. The glyph changes either way, so the state is
                    never carried by colour alone. */}
                <Ionicons
                  name={hideAmounts ? 'eye-off' : 'eye-outline'}
                  size={22}
                  color={
                    onWater
                      ? hideAmounts
                        ? ON_WATER
                        : ON_WATER_DIM
                      : hideAmounts
                        ? theme.primary
                        : theme.textSecondary
                  }
                />
              </TouchableOpacity>
            )}
            {headerRight}
            {showBell && <NotificationBell color={onWater ? ink : undefined} />}
            {displaySettings && <ProfileButton onWater={onWater} />}
          </View>
        )}
        <View style={{ flex: 1, paddingBottom: keyboardHeight }}>{children}</View>
      </SafeAreaView>
    </View>
  );
}
