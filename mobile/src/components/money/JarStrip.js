import { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { JarGlyph, Plain, savingsGold } from './parts';
import { space, radius, type, font, tabular } from '../../theme/scale';

// Savings on Money, as one row of jars: whose, how much, and what moved this
// month. A jar opens it. It replaces the "savings total" line, so the list
// under it still starts on the first screen.
export default function JarStrip({ jars, onOpen }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const total = jars.reduce((s, j) => s + j.amount, 0);
  const month = jars.reduce((s, j) => s + j.month, 0);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.label}>{t('jar.title')}</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.headText} numberOfLines={1}>
          {`${t('jar.total')} `}
          <Plain value={total} style={styles.headStrong} />
          {month !== 0 ? <Text style={{ color: month > 0 ? gold : theme.textSecondary }}>{' · '}</Text> : null}
          {month !== 0 ? <Plain value={month} signed style={[styles.headText, { color: month > 0 ? gold : theme.textSecondary }]} /> : null}
        </Text>
      </View>
      <View style={styles.row}>
        {jars.map((jar) => (
          <Pressable
            key={jar.key}
            onPress={() => onOpen(jar)}
            style={({ pressed }) => [styles.jar, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel={t('jar.open', { jar: jar.label })}
          >
            <JarGlyph color={jar.color} share={jar.share} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{jar.label}</Text>
              <Plain value={jar.amount} style={styles.amount} numberOfLines={1} adjustsFontSizeToFit />
              {jar.month === 0 ? (
                <Text style={[styles.delta, { color: theme.textSecondary }]}>—</Text>
              ) : (
                <Plain value={jar.month} signed style={[styles.delta, { color: jar.month > 0 ? gold : theme.textSecondary }]} numberOfLines={1} />
              )}
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    card: {
      backgroundColor: theme.surface,
      borderRadius: radius.card + 2,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      paddingTop: space.sm + 2,
      paddingHorizontal: space.sm + 4,
      paddingBottom: space.xs,
    },
    head: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 2 },
    label: { ...type.label, color: theme.textSecondary },
    headText: { ...type.secondary, fontSize: 12, color: theme.textSecondary, flexShrink: 1 },
    headStrong: { fontFamily: font.bodySemiBold, fontSize: 12, color: theme.text, ...tabular },
    row: { flexDirection: 'row', gap: space.xs },
    jar: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60, paddingVertical: 6 },
    name: { ...type.secondary, fontSize: 12, color: theme.textSecondary },
    amount: { fontFamily: font.display, fontSize: 15, lineHeight: 19, color: theme.text, ...tabular },
    delta: { fontFamily: font.body, fontSize: 11, lineHeight: 14, ...tabular },
  });
}
