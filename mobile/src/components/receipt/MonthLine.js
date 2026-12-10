import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { BlurredText } from '../AmountText';
import { formatNumber } from '../../i18n/numberFormat';
import { monthName } from '../../i18n/dateFormat';
import { font, space } from '../../theme/scale';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingTop: space.sm + 4 },
  text: { fontFamily: font.mono, fontSize: 12, fontVariant: ['tabular-nums'] },
  label: { flexShrink: 1 },
  leader: { flexGrow: 1, minWidth: 12, height: 4 },
});

// One printed line: what this category has had this month, and what it will
// have with this expense — "GORIVO · DECEMBAR ........ 8.200 → 9.769". The
// figure the chart in Analysis would show tomorrow, shown while it can still
// change the decision.
export default function MonthLine({ category, date, current, adding }) {
  const { theme } = useTheme();
  const { language } = useSettings();
  const month = monthName(new Date(`${date}T00:00:00`).getMonth(), language);
  const after = current + (adding > 0 ? adding : 0);
  const fmt = (v) => formatNumber(v, language, 0);

  return (
    <View style={styles.row} accessible accessibilityLabel={`${category}, ${month}: ${fmt(current)} → ${fmt(after)}`}>
      {/* A long name gives way, the month does not: "HRANA I NABAV… · DECEMBAR". */}
      <Text numberOfLines={1} style={[styles.text, styles.label, { color: theme.textSecondary }]}>
        {category.toUpperCase()}
      </Text>
      <Text style={[styles.text, { color: theme.textSecondary, marginLeft: -6 }]}>{` · ${month.toUpperCase()}`}</Text>
      <View style={styles.leader}>
        <Svg width="100%" height={4}>
          <Line x1="2" y1="2" x2="100%" y2="2" stroke={theme.border} strokeWidth={1.6} strokeDasharray="0.1,4" strokeLinecap="round" />
        </Svg>
      </View>
      <BlurredText style={[styles.text, { color: theme.textSecondary }]}>{fmt(current)}</BlurredText>
      {adding > 0 && (
        <>
          <Text style={[styles.text, { color: theme.textSecondary }]}>→</Text>
          <BlurredText style={[styles.text, { color: theme.text, fontFamily: font.monoMedium }]}>{fmt(after)}</BlurredText>
        </>
      )}
    </View>
  );
}
