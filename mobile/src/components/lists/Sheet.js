import { useEffect, useMemo, useRef } from 'react';
import { Modal, View, Pressable, Animated, PanResponder, StyleSheet, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import useKeyboardHeight from '../../utils/useKeyboardHeight';

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(9,24,20,0.42)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    paddingBottom: 18,
  },
  grip: { paddingTop: 9, paddingBottom: 6, alignItems: 'center' },
  handle: { width: 38, height: 5, borderRadius: 3 },
});

// A window that comes up from the bottom over the Lists screens: where an
// item goes, an item's details, a new list, a list's menu. As tall as what is
// in it, never taller than most of the screen; the backdrop or a drag on the
// handle puts it away, and it rides up on the keyboard.
//
// `children` may be a function, which is handed `close` so a choice inside can
// put the window away with the same slide as the backdrop does.

export default function Sheet({ visible, onClose, children, tall = false }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const slide = useRef(new Animated.Value(height)).current;
  const closing = useRef(false);

  useEffect(() => {
    if (!visible) return;
    closing.current = false;
    slide.setValue(height);
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
  }, [visible, height, slide]);

  const closeRef = useRef(() => {});
  closeRef.current = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(slide, { toValue: height, duration: 180, useNativeDriver: true }).start(() => onClose());
  };
  const close = () => closeRef.current();

  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => slide.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 1) closeRef.current();
          else Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
        },
      }),
    [slide]
  );

  const maxHeight = Math.round(height * 0.88) - keyboard;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityRole="button" accessibilityLabel={t('common.close')} />
      <Animated.View
        style={[
          styles.sheet,
          {
            maxHeight,
            height: tall ? maxHeight : undefined,
            bottom: keyboard,
            backgroundColor: theme.isDark ? theme.surface : '#F4F2EC',
            transform: [{ translateY: slide }],
          },
        ]}
      >
        <View {...drag.panHandlers} style={styles.grip}>
          <View style={[styles.handle, { backgroundColor: theme.isDark ? theme.border : '#CFCBC0' }]} />
        </View>
        {typeof children === 'function' ? children(close) : children}
      </Animated.View>
    </Modal>
  );
}
