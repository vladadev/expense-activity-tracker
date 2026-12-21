import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createLiftClaims } from '../utils/liftClaims';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PoseFrog from './pond/PoseFrog';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';
import useKeyboardHeight from '../utils/useKeyboardHeight';
import { notifyError, notifySuccess } from '../utils/haptics';
import { IS_DESIGN } from '../theme/variant';
import ToastPond from './ToastPond';

// Every action the user takes gets an answer.
//
// Until now the app only ever spoke up to block: an Alert for errors, silence
// for everything else. So a folder that saved correctly and a folder that
// failed to save looked identical for the half second in between, and after
// that the only difference was whether a modal appeared. That silence is what
// makes an app feel cheap, far more than the milliseconds do.
//
// A toast is non-blocking on purpose: success needs acknowledging, not
// confirming, and an error the user can retry should not stop them mid-flow.
// Destructive actions carry an Undo, which is both kinder and faster than a
// confirmation dialog — it costs nothing when you meant it.

const ToastContext = createContext(null);

// Whether a toast is on screen, for the one thing that has to know: the
// pending banner, so the two never overlap or leave a gap. Kept apart from
// the API so only it re-renders when a toast comes and goes.
const ToastVisibleContext = createContext(false);

const DURATION = { success: 2200, error: 4000, undo: 5000, moved: 5000, info: 3500 };

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  // Extra height a screen asks for while it is in front, so a toast clears
  // something that sits at the bottom of it (the Lists quick-add bar).
  const [lift, setLift] = useState(0);
  const liftClaims = useMemo(() => createLiftClaims(setLift), []);
  const anim = useRef(new Animated.Value(0)).current;
  const countdown = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef(null);
  const lifeMs = useRef(0);

  const dismiss = useCallback(() => {
    clearTimeout(hideTimer.current);
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setToast(null);
    });
  }, [anim]);

  const show = useCallback(
    (next) => {
      clearTimeout(hideTimer.current);
      setToast(next);
      // Failure gets the sharper pattern; success gets the light one. Undo
      // stays silent — it is an offer, not an outcome, and buzzing at someone
      // who deliberately deleted something is nagging.
      if (next.kind === 'error') notifyError();
      else if (next.kind === 'success') notifySuccess();
      const life = next.life || DURATION[next.kind] || DURATION.success;
      lifeMs.current = life;
      anim.setValue(0);
      countdown.setValue(1);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 9, tension: 70 }).start();
      Animated.timing(countdown, {
        toValue: 0,
        duration: life,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
      hideTimer.current = setTimeout(dismiss, life);
    },
    [anim, countdown, dismiss]
  );

  // A finger on the toast holds its timer; letting go without throwing it
  // gives back the time that was left.
  const pause = useCallback(() => {
    clearTimeout(hideTimer.current);
    countdown.stopAnimation();
  }, [countdown]);

  const resume = useCallback(() => {
    countdown.stopAnimation((v) => {
      const left = Math.max(400, v * lifeMs.current);
      Animated.timing(countdown, { toValue: 0, duration: left, easing: Easing.linear, useNativeDriver: true }).start();
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(dismiss, left);
    });
  }, [countdown, dismiss]);

  // Thrown away: it has already left the screen under the finger.
  const remove = useCallback(() => {
    clearTimeout(hideTimer.current);
    anim.setValue(0);
    setToast(null);
  }, [anim]);

  const showing = useRef(false);
  showing.current = toast != null;

  // Never changes. Most screens in the app hold this, and when it carried the
  // toast's own state every one of them re-rendered as a toast appeared and
  // again as it left — which is exactly when a form has just closed and the
  // screen under it is animating back in.
  const api = useMemo(
    () => ({
      isShowing: () => showing.current,
      success: (message) => show({ kind: 'success', message }),
      // A success worth a moment: the frog cheers instead of the tick.
      celebrate: (message) => show({ kind: 'success', message, frog: true, life: 3600 }),
      error: (message, onRetry) => show({ kind: 'error', message, actionLabel: 'retry', onAction: onRetry }),
      // `onUndo` runs if the user taps; nothing happens otherwise.
      undo: (message, onUndo) => show({ kind: 'undo', message, actionLabel: 'undo', onAction: onUndo }),
      // Says where something went and offers to go there.
      added: (message, onOpen) => show({ kind: 'success', message, actionLabel: 'open', onAction: onOpen }),
      // Something was done that can be taken back, and nothing was lost:
      // the success mark, with Undo.
      moved: (message, onUndo) => show({ kind: 'moved', message, actionLabel: 'undo', onAction: onUndo }),
      // A word of explanation; nothing happened and nothing failed.
      info: (message) => show({ kind: 'info', message }),
      setLift,
      claimLift: liftClaims.claim,
      dismiss,
    }),
    [show, dismiss, liftClaims]
  );

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  return (
    <ToastContext.Provider value={api}>
      <ToastVisibleContext.Provider value={toast != null}>
        {children}
        {IS_DESIGN ? (
          <ToastPond
            toast={toast}
            anim={anim}
            countdown={countdown}
            onDismiss={dismiss}
            onPause={pause}
            onResume={resume}
            onRemove={remove}
          />
        ) : (
          <ToastView toast={toast} anim={anim} countdown={countdown} onDismiss={dismiss} lift={lift} />
        )}
      </ToastVisibleContext.Provider>
    </ToastContext.Provider>
  );
}

export function useToastVisible() {
  return useContext(ToastVisibleContext);
}

const LABELS = {
  retry: { en: 'Retry', sr: 'Pokušaj' },
  undo: { en: 'Undo', sr: 'Vrati' },
  open: { en: 'Open', sr: 'Otvori' },
};

function ToastView({ toast, anim, countdown, onDismiss, lift }) {
  const { theme } = useTheme();
  const keyboardHeight = useKeyboardHeight();
  const styles = useMemo(() => createStyles(theme), [theme]);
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

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          bottom: 78 + keyboardHeight + lift,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
        },
      ]}
    >
      <View style={[styles.toast, { borderLeftColor: tone }]}>
        {toast.frog ? <PoseFrog pose="cheer" size={40} style={styles.frog} /> : <Ionicons name={icon} size={18} color={tone} />}
        <Text style={styles.message} numberOfLines={2}>
          {toast.message}
        </Text>
        {toast.onAction ? (
          <TouchableOpacity
            onPress={() => {
              onDismiss();
              toast.onAction();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={[styles.action, { color: theme.primary }]}>
              {LABELS[toast.actionLabel]?.sr || ''}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={onDismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={16} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.trackWrap} pointerEvents="none">
        <Animated.View
          style={[
            styles.track,
            { backgroundColor: tone, transform: [{ scaleX: countdown }] },
          ]}
        />
      </View>
    </Animated.View>
  );
}

// While the calling screen is in front, toasts sit `px` higher.
export function useToastLift(px) {
  const { claimLift } = useToast();
  useFocusEffect(useCallback(() => claimLift(px), [claimLift, px]));
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

function createStyles(theme) {
  return StyleSheet.create({
    frog: { marginVertical: -8, marginLeft: -4 },
    wrap: {
      position: 'absolute',
      // Clear of the tab bar, so it never covers the thing you just tapped.
      // The concrete offset is applied at render, lifted by the keyboard.
      left: 12,
      right: 12,
      alignItems: 'center',
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      maxWidth: 520,
      width: '100%',
      backgroundColor: theme.surface,
      borderRadius: 12,
      borderLeftWidth: 4,
      paddingVertical: 13,
      paddingHorizontal: 14,
      elevation: 6,
      shadowColor: '#000',
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
    },
    message: { flex: 1, fontSize: 14, color: theme.text },
    trackWrap: {
      width: '100%',
      maxWidth: 520,
      height: 3,
      marginTop: -3,
      borderBottomLeftRadius: 12,
      borderBottomRightRadius: 12,
      overflow: 'hidden',
    },
    // scaleX scales about the centre by default, which would make the bar
    // close in on itself instead of draining. RN 0.76+ supports transformOrigin.
    track: { width: '100%', height: 3, opacity: 0.55, transformOrigin: 'left' },
    action: { fontSize: 14, fontWeight: '700' },
  });
}
