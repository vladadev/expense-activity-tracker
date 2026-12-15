import { View, Text, Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import Frog from '../pond/Frog';
import { Perforation, paperColor } from '../receipt/Receipt';
import { Pair, tint } from '../money/parts';
import { font, type } from '../../theme/scale';

// Who you are, printed as a membership card: the same paper family as the
// expense receipt and the calendar leaf. The stub below the perforation is the
// way to bring someone else in.

const INK = '#B42318';

const styles = StyleSheet.create({
  shadow: { borderRadius: 18, marginBottom: 16, shadowColor: '#14201C', shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  card: { borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  band: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 9 },
  bandText: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1.6, color: '#FFFFFF' },
  body: { flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  photo: { width: 76, height: 88, borderRadius: 10, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  name: { ...type.title, marginBottom: 1 },
  email: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17 },
  mono: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1, marginTop: 6 },
  household: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 },
  householdName: { fontFamily: font.bodySemiBold, fontSize: 15, flexShrink: 1 },
  stamp: {
    position: 'absolute',
    right: 14,
    top: 12,
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-16deg' }],
  },
  stampInner: { position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 23, borderWidth: 1 },
  stampText: { fontFamily: font.monoMedium, fontSize: 8, letterSpacing: 0.6 },
  stub: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 48 },
  stubLabel: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.2, flexShrink: 1 },
  stubAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  stubActionText: { fontFamily: font.bodySemiBold, fontSize: 13.5 },
});

// Faint water lines behind the printing, like the guilloche on a real card.
function Waves({ color }) {
  return (
    <Svg width="100%" height={150} style={{ position: 'absolute', left: 0, top: 34, opacity: 0.08 }} pointerEvents="none">
      {Array.from({ length: 10 }, (_, i) => (
        <Path key={i} d={`M-10 ${18 + i * 13}c40-10 80-10 120 0s80 10 120 0 80-10 140 0`} stroke={color} strokeWidth={1} fill="none" />
      ))}
    </Svg>
  );
}

function since(date) {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

// people: [{ name, color }]. card: { number, since } or null while unknown.
export default function MemberCard({ name, email, householdName, people, card, alone, onHousehold, onInvite }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const paper = paperColor(theme);
  const muted = theme.textSecondary;
  const date = since(card?.since);

  return (
    // Shadow on an outer view, clipping on the inner one, and the same style
    // keys by day and by night: Android stopped drawing the clipped children
    // when a theme switch took the border off and put elevation on one view.
    <View style={[styles.shadow, { backgroundColor: paper, elevation: theme.isDark ? 0 : 4, shadowOpacity: theme.isDark ? 0 : 0.1 }]}>
    <View style={[styles.card, { backgroundColor: paper, borderColor: theme.isDark ? theme.border : paper }]}>
      <View style={[styles.band, { backgroundColor: theme.primary }]}>
        <Text style={[styles.bandText, theme.isDark && { color: '#06201A' }]}>{t('settings.card.title')}</Text>
        {card ? <Text style={[styles.bandText, { opacity: 0.8 }, theme.isDark && { color: '#06201A' }]}>{t('settings.card.number', { number: card.number })}</Text> : null}
      </View>
      <Waves color={theme.primary} />
      <View style={styles.body}>
        <View style={[styles.photo, { borderColor: theme.border, backgroundColor: tint(theme.primary, theme.isDark ? 0.14 : 0.08) }]}>
          <Frog size={84} still style={{ marginBottom: -6 }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingRight: 46 }}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.email, { color: muted }]} numberOfLines={1}>
            {email}
          </Text>
          <Text style={[styles.mono, { color: muted }]}>{t('settings.card.household')}</Text>
          <Pressable
            onPress={onHousehold}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.household, pressed && { opacity: 0.6 }]}
          >
            <Text style={[styles.householdName, { color: theme.text }]} numberOfLines={1}>
              {householdName}
            </Text>
            {people.length > 1 ? <Pair people={people} size={22} ring={paper} /> : null}
            <Ionicons name="chevron-forward" size={15} color={muted} />
          </Pressable>
          {date ? <Text style={[styles.mono, { color: muted, marginTop: 2 }]}>{t('settings.card.since', { date })}</Text> : null}
        </View>
        <View style={[styles.stamp, { borderColor: tint(INK, 0.6) }]} pointerEvents="none">
          <View style={[styles.stampInner, { borderColor: tint(INK, 0.4) }]} />
          <Text style={[styles.stampText, { color: tint(INK, theme.isDark ? 0.85 : 0.75) }]}>{t('settings.card.stamp')}</Text>
        </View>
      </View>
      <Perforation />
      <Pressable
        onPress={alone ? onInvite : onHousehold}
        accessibilityRole="button"
        style={({ pressed }) => [styles.stub, pressed && { backgroundColor: tint(theme.primary, 0.06) }]}
      >
        <Text style={[styles.stubLabel, { color: muted }]} numberOfLines={1}>
          {alone ? t('settings.card.invite') : t('settings.card.members', { count: people.length })}
        </Text>
        <View style={styles.stubAction}>
          <Text style={[styles.stubActionText, { color: theme.primary }]}>{alone ? t('settings.card.inviteAction') : t('settings.card.manage')}</Text>
          <Ionicons name="chevron-forward" size={15} color={theme.primary} />
        </View>
      </Pressable>
    </View>
    </View>
  );
}
