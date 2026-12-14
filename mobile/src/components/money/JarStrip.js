import { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { JarGlyph, Plain, blend, savingsGold, tint } from './parts';
import { space, radius, type, font, tabular } from '../../theme/scale';

// Savings on Money, one tile per jar. A tile has to read as something you
// can press, so each is its own tinted card with a shadow and a › by the
// name; the round + on it deposits straight away, without opening the jar.
// The first time, a hint under the row says both out loud.
export default function JarStrip({ jars, onOpen, onDeposit, hint, onDismissHint }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const total = jars.reduce((s, j) => s + j.amount, 0);
  const month = jars.reduce((s, j) => s + j.month, 0);
  const solo = jars.length === 1;
  const hintBg = theme.isDark ? '#EDF2EF' : theme.text;
  const hintMuted = theme.isDark ? '#4B5B55' : '#C9D3CE';

  return (
    <View style={styles.wrap}>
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
        {jars.map((jar) => {
          const deltaColor = jar.month > 0 ? gold : theme.textSecondary;
          return (
            <Pressable
              key={jar.key}
              onPress={() => onOpen(jar)}
              style={({ pressed }) => [
                styles.tile,
                solo && styles.soloTile,
                { backgroundColor: blend(jar.color, theme.surface, theme.isDark ? 0.16 : 0.1), borderColor: tint(jar.color, 0.5) },
                pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('jar.open', { jar: jar.label })}
            >
              {(() => {
                const plus = (
                  <Pressable
                    onPress={() => onDeposit(jar)}
                    hitSlop={8}
                    style={({ pressed }) => [styles.plus, { backgroundColor: jar.color }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={t('jar.quickDeposit', { jar: jar.label })}
                  >
                    <Ionicons name="add" size={20} color="#FFFFFF" />
                  </Pressable>
                );
                const glyph = <JarGlyph color={jar.color} share={jar.share} width={28} height={35} />;
                const text = (
                  <View style={solo ? { flex: 1, minWidth: 0, gap: 2 } : { gap: 4 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name} numberOfLines={1}>{jar.label}</Text>
                      <Ionicons name="chevron-forward" size={12} color={theme.textSecondary} />
                    </View>
                    <Plain value={jar.amount} style={styles.amount} numberOfLines={1} adjustsFontSizeToFit />
                    {jar.month === 0 ? (
                      <Text style={[styles.delta, { color: theme.textSecondary }]} numberOfLines={2}>{t('jar.noDeposits')}</Text>
                    ) : (
                      <Text style={[styles.delta, { color: deltaColor }]} numberOfLines={2}>
                        <Plain value={jar.month} signed style={[styles.delta, { color: deltaColor }]} />
                        {` ${t('jar.thisMonthWord')}`}
                      </Text>
                    )}
                  </View>
                );
                // Alone in a household there is one jar: a full-width tile
                // reads better laid out in a line than stacked.
                return solo ? (
                  <>{glyph}{text}{plus}</>
                ) : (
                  <>
                    <View style={styles.top}>{glyph}{plus}</View>
                    {text}
                  </>
                );
              })()}
            </Pressable>
          );
        })}
      </View>

      {hint && (
        <View style={[styles.hint, { backgroundColor: hintBg }]}>
          <View style={[styles.hintArrow, { backgroundColor: hintBg }]} />
          <Ionicons name="hand-left-outline" size={20} color={theme.isDark ? '#0B7A5E' : theme.primary} />
          <Text style={[styles.hintText, { color: theme.isDark ? '#06201A' : theme.surface }]}>
            <Text style={styles.hintStrong}>{t('jar.hintTap')}</Text>
            {` ${t('jar.hintTapRest')}\n`}
            <Text style={styles.hintStrong}>+</Text>
            {` ${t('jar.hintPlus')}`}
          </Text>
          <Pressable onPress={onDismissHint} hitSlop={10} style={styles.hintClose} accessibilityRole="button" accessibilityLabel={t('jar.hintClose')}>
            <Ionicons name="close" size={18} color={hintMuted} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { gap: space.sm },
    head: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 2 },
    label: { ...type.label, color: theme.textSecondary },
    headText: { ...type.secondary, fontSize: 12, color: theme.textSecondary, flexShrink: 1 },
    headStrong: { fontFamily: font.bodySemiBold, fontSize: 12, color: theme.text, ...tabular },
    row: { flexDirection: 'row', gap: space.sm },
    tile: {
      flex: 1,
      minWidth: 0,
      borderRadius: radius.card,
      borderWidth: 1,
      padding: 10,
      elevation: 3,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    soloTile: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: 12 },
    top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 2 },
    plus: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    name: { ...type.secondary, fontSize: 12, color: theme.text, flexShrink: 1 },
    amount: { fontFamily: font.display, fontSize: 16, lineHeight: 20, color: theme.text, ...tabular },
    delta: { fontFamily: font.body, fontSize: 11, lineHeight: 14, ...tabular },
    hint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: 10,
      paddingLeft: 12,
      paddingRight: 6,
      borderRadius: radius.card,
      marginTop: 2,
    },
    hintArrow: { position: 'absolute', top: -6, left: 48, width: 12, height: 12, transform: [{ rotate: '45deg' }] },
    hintText: { flex: 1, fontFamily: font.body, fontSize: 13, lineHeight: 18 },
    hintStrong: { fontFamily: font.bodySemiBold },
    hintClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  });
}
