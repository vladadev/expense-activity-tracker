import { useEffect, useState } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { font, HIT } from '../theme/scale';

// The server sends one code a minute to an address, and says nothing when it
// is asked sooner (backend/src/utils/mailedCodes.js; a test compares the two).
export const CODE_GAP_MS = 60 * 1000;

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// Never more than the whole minute, also when the phone's clock was put back.
const secondsLeft = (sentAt) => Math.min(CODE_GAP_MS / 1000, Math.max(0, Math.ceil((sentAt + CODE_GAP_MS - Date.now()) / 1000)));

const styles = StyleSheet.create({
  hit: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: 6 },
  text: { fontSize: 14, fontVariant: ['tabular-nums'] },
});

// "Send a new code", and until one would be sent, how long that is. Ticks on
// its own, so that the screen around it is not drawn again every second.
export default function ResendLink({ sentAt, onPress, disabled }) {
  const { t } = useSettings();
  const { theme } = useTheme();
  const [left, setLeft] = useState(() => secondsLeft(sentAt));
  useEffect(() => {
    setLeft(secondsLeft(sentAt));
    const timer = setInterval(() => {
      const now = secondsLeft(sentAt);
      setLeft(now);
      if (!now) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [sentAt]);

  if (left > 0) {
    return (
      <View style={styles.hit}>
        <Text style={[styles.text, { fontFamily: font.body, color: theme.textSecondary }]}>{t('auth.newCodeIn', { time: clock(left) })}</Text>
      </View>
    );
  }
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} style={styles.hit} accessibilityRole="button">
      <Text style={[styles.text, { fontFamily: font.bodySemiBold, color: theme.primary }]}>{t('auth.sendAgain')}</Text>
    </Pressable>
  );
}
