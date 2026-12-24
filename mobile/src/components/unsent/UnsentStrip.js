import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { stripState } from '../../utils/queuedEntry';
import { Glyph } from '../category/CategoryTile';
import { ToneTile, toneColor } from './parts';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 60,
    paddingVertical: 9,
    paddingLeft: 11,
    paddingRight: 14,
    borderRadius: 18,
    elevation: 4,
    shadowColor: '#14201C',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  title: { fontFamily: font.bodySemiBold, fontSize: 14.5, lineHeight: 19 },
  sub: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17 },
  action: { fontFamily: font.display, fontSize: 14.5 },
});

// There only while something has not reached the server: standing state rather
// than a message, so anyone can look at any moment and know whether their
// entries are safely away.
//
// It stands in the layout above the tab bar, not over the screen, so whatever
// a screen keeps at its bottom — Trošak, the quick-add bar — moves up by
// itself and nothing is ever under it.
export default function UnsentStrip({ onOpen }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const state = stripState(useOfflineQueue());
  if (!state) return null;
  const color = toneColor(state.tone, theme);
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.strip,
          { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border },
          pressed && { opacity: 0.85 },
        ]}
      >
        <ToneTile icon={state.icon} tone={state.tone} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {t(state.title, { count: state.count })}
          </Text>
          <Text style={[styles.sub, { color: theme.textSecondary }]} numberOfLines={1}>
            {t(state.sub, { count: state.subCount })}
          </Text>
        </View>
        <Text style={[styles.action, { color }]}>{t(state.tone === 'wait' ? 'unsent.strip.view' : 'unsent.strip.solve')}</Text>
        <Glyph name="chev" size={16} color={color} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}
