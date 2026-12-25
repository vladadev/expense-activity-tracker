import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useHouseholds } from '../../context/HouseholdContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { askedAt, refusal } from '../../utils/household';
import { useToast } from '../Toast';
import AddButton from '../buttons/AddButton';
import TextButton from '../buttons/TextButton';
import { Glyph } from '../category/CategoryTile';
import { tint } from '../money/parts';
import { HIT, font, space, type } from '../../theme/scale';

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 14, marginBottom: 14 },
  top: { flexDirection: 'row', gap: 12 },
  tile: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.bodyStrong },
  text: { ...type.secondary, fontSize: 13, lineHeight: 19, marginTop: 1 },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: HIT + 8, borderRadius: 16, borderWidth: 1, paddingHorizontal: space.md - 2 },
  lineTitle: { ...type.bodyStrong, fontSize: 14, lineHeight: 19 },
  lineSub: { fontFamily: font.body, fontSize: 12, lineHeight: 16 },
});

// What came of a code this person entered: it waits, or it was declined (by
// whom is not said). `line` is the form for Home, which has no room to spare
// and only leads to the household screen.
export default function AskedCard({ line = false, onPress }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const toast = useToast();
  const { requests, withdraw } = useHouseholds();
  const [busy, setBusy] = useState(null);

  async function putAway(id) {
    setBusy(id);
    try {
      await withdraw(id);
    } catch (err) {
      const { key, params } = refusal(err);
      toast.error(t(key, params));
    } finally {
      setBusy(null);
    }
  }

  const box = { backgroundColor: theme.surface, borderColor: theme.border };
  const tile = (declined, size) => {
    const color = declined ? theme.danger : theme.primary;
    return (
      <View style={[styles.tile, { width: size, height: size, backgroundColor: tint(color, theme.isDark ? 0.18 : 0.12) }]}>
        <Glyph name={declined ? 'x' : 'clock'} size={19} color={color} />
      </View>
    );
  };

  if (line) {
    // The newest: Home says that there is something, the screen says what.
    const r = requests[0];
    if (!r) return null;
    const declined = r.status === 'declined';
    const title = t(declined ? 'household.declined' : 'household.asked');
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.line, box, pressed && { opacity: 0.7 }]}>
        {tile(declined, 32)}
        <View style={{ flex: 1 }}>
          <Text style={[styles.lineTitle, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.lineSub, { color: theme.textSecondary }]} numberOfLines={1}>
            {t(declined ? 'household.declinedBody' : 'household.askedLine')}
          </Text>
        </View>
        <Glyph name="chev" size={18} color={theme.textSecondary} />
      </Pressable>
    );
  }

  return requests.map((r) => {
    const declined = r.status === 'declined';
    return (
      <View key={r.id} style={[styles.card, box, { borderWidth: theme.isDark ? 1 : 0 }]}>
        <View style={styles.top}>
          {tile(declined, 38)}
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>{t(declined ? 'household.declined' : 'household.asked')}</Text>
            <Text style={[styles.text, { color: theme.textSecondary }]}>
              {declined ? t('household.declinedBody') : t('household.askedBody', { when: askedAt(r.createdAt, t, language) })}
            </Text>
          </View>
        </View>
        <View style={styles.foot}>
          {declined ? (
            <AddButton label={t('household.ok')} icon={null} disabled={busy === r.id} onPress={() => putAway(r.id)} />
          ) : (
            <TextButton label={t('household.withdraw')} danger disabled={busy === r.id} onPress={() => putAway(r.id)} />
          )}
        </View>
      </View>
    );
  });
}
