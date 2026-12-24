import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { useHouseholds } from '../../context/HouseholdContext';
import { describeEntry, whenLabel } from '../../utils/queuedEntry';
import { Glyph } from '../category/CategoryTile';
import { tint } from '../money/parts';
import Money from '../AmountText';
import { font, type, tabular } from '../../theme/scale';

// What the strip, the page and the sheets about unsent entries share: three
// tones, a tile, and one entry as a line.

const styles = StyleSheet.create({
  tile: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { ...type.body, lineHeight: 20, flex: 1 },
  amount: { fontFamily: font.bodySemiBold, fontSize: 15, lineHeight: 20, ...tabular },
  sub: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17 },
  why: { fontFamily: font.body, fontSize: 13, lineHeight: 18, marginTop: 5 },
});

// Waiting is green, refused is red, a question is amber.
export function toneColor(tone, theme) {
  if (tone === 'refused') return theme.danger;
  if (tone === 'ask') return theme.isDark ? '#E9B96A' : '#92500B';
  return theme.primary;
}

export function ToneTile({ icon, tone, size = 36 }) {
  const { theme } = useTheme();
  const color = toneColor(tone, theme);
  return (
    <View style={[styles.tile, { width: size, height: size, backgroundColor: tint(color, theme.isDark ? 0.18 : 0.12) }]}>
      <Glyph name={icon} size={19} color={color} />
    </View>
  );
}

// "Kuća · danas 09:15". The household is said on every entry, since the one
// open now need not be the one it was made in.
function useWhere() {
  const { t, language } = useSettings();
  const { households } = useHouseholds();
  return (entry) => {
    const home = entry.household && (households.find((h) => String(h.id) === String(entry.household))?.name || t('unsent.otherHousehold'));
    return [home, whenLabel(entry.queuedAt, t, language)].filter(Boolean).join(' · ');
  };
}

export function EntryLine({ entry, tone = 'wait', why, trailing }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const where = useWhere();
  const d = describeEntry(entry, t);
  return (
    <View style={styles.row}>
      <ToneTile icon={d.icon} tone={tone} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.top}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {d.title}
          </Text>
          {d.amount != null ? <Money value={d.amount} currency={d.currency} prefix={d.sign} style={[styles.amount, { color: theme.text }]} numberOfLines={1} /> : null}
        </View>
        <Text style={[styles.sub, { color: theme.textSecondary }]} numberOfLines={1}>
          {where(entry)}
        </Text>
        {why ? <Text style={[styles.why, { color: toneColor(tone, theme) }]}>{why}</Text> : null}
      </View>
      {trailing}
    </View>
  );
}
