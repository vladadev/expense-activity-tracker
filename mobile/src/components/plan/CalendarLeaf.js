import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { Glyph } from '../category/CategoryTile';
import { paperColor } from '../receipt/Receipt';
import { monthName, weekdayName } from '../../i18n/dateFormat';
import { relativeDay } from '../../utils/planForm';
import { font, space, type, HIT } from '../../theme/scale';

// The day a plan is for, as a leaf off a wall calendar: the month on a band,
// the date large, the weekday and how far off it is under it. The arrows step
// a day at a time, which is most changes ("no, Saturday"); the leaf itself
// opens the full picker for anything further.

export default function CalendarLeaf({ date, today, onShift, onPick }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const d = new Date(`${date}T12:00:00`);
  const rel = relativeDay(date, today);
  const relText = t(`planForm.${rel.key}`, { count: rel.count });
  const band = `${monthName(d.getMonth(), language)} ${d.getFullYear()}`.toUpperCase();

  return (
    <View style={styles.wrap}>
      <View style={styles.rings} pointerEvents="none">
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={styles.ring} />
        ))}
      </View>
      <View style={styles.leaf}>
        <View style={styles.band}>
          <Text style={styles.bandText}>{band}</Text>
        </View>
        <View style={styles.body}>
          <Pressable
            onPress={() => onShift(-1)}
            style={styles.arrow}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('planForm.prevDay')}
          >
            <View style={{ transform: [{ scaleX: -1 }] }}>
              <Glyph name="chev" size={22} color={theme.textSecondary} />
            </View>
          </Pressable>
          <Pressable
            onPress={onPick}
            style={styles.center}
            accessibilityRole="button"
            accessibilityLabel={`${weekdayName(date, language)} ${d.getDate()}. ${monthName(d.getMonth(), language)}, ${t('eventForm.changeDay')}`}
          >
            <Text style={styles.day}>{d.getDate()}</Text>
            <Text style={styles.sub}>
              {weekdayName(date, language)} · {relText}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onShift(1)}
            style={styles.arrow}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('planForm.nextDay')}
          >
            <Glyph name="chev" size={22} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { marginBottom: space.md, paddingTop: 6 },
    // The binding the leaf hangs from: five short bars over the top edge.
    rings: { position: 'absolute', top: 0, left: 40, right: 40, flexDirection: 'row', justifyContent: 'space-around', zIndex: 2 },
    ring: { width: 10, height: 16, borderRadius: 5, backgroundColor: theme.isDark ? '#5C6B65' : '#38473F' },
    leaf: {
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: paperColor(theme),
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      shadowColor: '#07382F',
      shadowOpacity: theme.isDark ? 0 : 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: theme.isDark ? 0 : 3,
    },
    band: { backgroundColor: theme.primary, paddingVertical: 8, alignItems: 'center' },
    bandText: { fontFamily: font.monoMedium, fontSize: 12, letterSpacing: 2, color: theme.isDark ? '#06201A' : '#FFFFFF' },
    body: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingTop: 4, paddingBottom: 10 },
    arrow: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
    center: { flex: 1, alignItems: 'center' },
    day: { fontFamily: font.display, fontSize: 58, lineHeight: 64, color: theme.text },
    sub: { ...type.bodyStrong, fontSize: 14, color: theme.textSecondary },
  });
}
