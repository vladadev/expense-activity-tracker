import { useMemo, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PoseFrog from './pond/PoseFrog';
import { useTheme } from '../context/ThemeContext';
import { swipeOutcome } from './pondMotion';
import { font } from '../theme/scale';

// The toast in the redesign. It answers at the top of the screen, under the
// status bar, because the bottom is where the buttons are that carry an action
// on (Sačuvaj, the floating Trošak, the quick-add bar) and a message sitting
// on them for five seconds is in the way exactly when it matters. At the top
// it also never has to dodge the keyboard.
//
// A finger can throw it off to either side or push it up; while it is held,
// its timer waits. The draining bar lives inside the card and is cut by the
// card's own corners.

const LABELS = {
  retry: 'Pokušaj',
  undo: 'Vrati',
  open: 'Otvori',
};

function tint(hex, alpha) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const a = Math.round(alpha * 255).toString(16).padStart(2, '0');
  return `${hex}${a}`;
}

export default function ToastPond({ toast, anim, countdown, onDismiss, onPause, onResume, onRemove }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const dx = useRef(new Animated.Value(0)).current;
  const dy = useRef(new Animated.Value(0)).current;
  const shown = useRef(null);
  if (toast && shown.current !== toast) {
    shown.current = toast;
    dx.setValue(0);
    dy.setValue(0);
  }

  const handlers = useRef(null);
  const live = useRef({});
  live.current = { onPause, onResume, onRemove };
  if (!handlers.current) {
    handlers.current = PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 || g.dy < -6,
      onPanResponderGrant: () => live.current.onPause?.(),
      onPanResponderMove: (_, g) => {
        dx.setValue(g.dx);
        dy.setValue(Math.min(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        const out = swipeOutcome(g);
        if (out === 'left' || out === 'right') {
          Animated.timing(dx, { toValue: out === 'right' ? 480 : -480, duration: 170, useNativeDriver: false }).start(
            () => live.current.onRemove?.()
          );
        } else if (out === 'up') {
          Animated.timing(dy, { toValue: -160, duration: 170, useNativeDriver: false }).start(() => live.current.onRemove?.());
        } else {
          Animated.parallel([
            Animated.spring(dx, { toValue: 0, useNativeDriver: false, friction: 7 }),
            Animated.spring(dy, { toValue: 0, useNativeDriver: false, friction: 7 }),
          ]).start();
          live.current.onResume?.();
        }
      },
      onPanResponderTerminate: () => {
        dx.setValue(0);
        dy.setValue(0);
        live.current.onResume?.();
      },
    });
  }

  if (!toast) return null;

  const tone =
    toast.kind === 'error' ? theme.danger : toast.kind === 'undo' || toast.kind === 'info' ? theme.textSecondary : theme.success;
  const icon =
    toast.kind === 'error'
      ? 'alert-circle'
      : toast.kind === 'undo'
        ? 'trash-outline'
        : toast.kind === 'info'
          ? 'information-circle'
          : 'checkmark-circle';
  const fade = dx.interpolate({ inputRange: [-240, 0, 240], outputRange: [0.2, 1, 0.2], extrapolate: 'clamp' });

  return (
    <Animated.View
      testID="toast-wrap"
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          top: insets.top + 8,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-28, 0] }) }],
        },
      ]}
    >
      <Animated.View
        testID="toast-swipe"
        {...handlers.current.panHandlers}
        style={[styles.swipe, { opacity: fade, transform: [{ translateX: dx }, { translateY: dy }] }]}
      >
        <View testID="toast-card" style={styles.card} accessibilityRole="alert">
          {toast.frog ? (
            <PoseFrog pose="cheer" size={44} style={styles.frog} />
          ) : (
            <View style={[styles.badge, { backgroundColor: tint(tone, 0.16) }]}>
              <Ionicons name={icon} size={18} color={tone} />
            </View>
          )}
          <Text style={styles.message} numberOfLines={2}>
            {toast.message}
          </Text>
          {toast.onAction ? (
            <Pressable
              onPress={() => {
                onDismiss();
                toast.onAction();
              }}
              hitSlop={8}
              style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.actionText}>{LABELS[toast.actionLabel] || ''}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onDismiss} hitSlop={10} style={styles.close} accessibilityLabel="Zatvori">
            <Ionicons name="close" size={17} color={theme.textSecondary} />
          </Pressable>
          <View style={styles.track} pointerEvents="none">
            <Animated.View
              testID="toast-bar"
              style={[styles.bar, { backgroundColor: tone, transform: [{ scaleX: countdown }] }]}
            />
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
    swipe: { width: '100%', maxWidth: 520 },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 58,
      backgroundColor: theme.surface,
      borderRadius: 18,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      paddingVertical: 11,
      paddingLeft: 12,
      paddingRight: 10,
      // The card clips its own timer to its corners.
      overflow: 'hidden',
      elevation: 10,
      shadowColor: '#000',
      shadowOpacity: theme.isDark ? 0.4 : 0.16,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
    },
    badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    frog: { marginVertical: -10, marginLeft: -4, marginRight: -4 },
    message: { flex: 1, fontFamily: font.bodySemiBold, fontSize: 14, lineHeight: 19, color: theme.text },
    action: {
      paddingHorizontal: 14,
      height: 32,
      borderRadius: 16,
      justifyContent: 'center',
      backgroundColor: tint(theme.primary, 0.16),
    },
    actionText: { fontFamily: font.bodySemiBold, fontSize: 14, color: theme.primary },
    close: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
    // scaleX drains towards the left edge, not into the middle.
    bar: { width: '100%', height: 3, opacity: 0.6, transformOrigin: 'left' },
  });
}
