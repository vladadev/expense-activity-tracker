import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePersonColor } from '../../context/PersonColorsContext';
import { cachedGet } from '../../api/cachedGet';
import PondSwitch from '../form/PondSwitch';
import { ReceiptCaption } from './Receipt';
import { font, space } from '../../theme/scale';

// Whose expense this is, said with the people rather than with a word: your
// circle alone, or the household's circles overlapping. The switch is the
// choice; the whole row is the place to tap.

const styles = StyleSheet.create({
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingHorizontal: space.md },
  caption: { width: 44 },
  people: { flexDirection: 'row', alignItems: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#FFFFFF', fontFamily: font.display },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.display, fontSize: 16 },
  sub: { fontSize: 11.5, marginTop: 1 },
});

function Avatar({ name, color, size, first }) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color, marginLeft: first ? 0 : -Math.round(size * 0.32) },
      ]}
    >
      <Text style={[styles.initial, { fontSize: Math.round(size * 0.44) }]}>{String(name || '?')[0].toUpperCase()}</Text>
    </View>
  );
}

export default function WhoseRow({ value, onChange }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { user } = useAuth();
  const personColor = usePersonColor();
  const [members, setMembers] = useState([]);

  useEffect(() => {
    let live = true;
    cachedGet('/auth/users')
      .then((res) => live && setMembers(res.data.users || []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const shared = value === 'together';
  const me = user?.name || '';
  const everyone = members.length ? members.map((m) => m.name) : [me];
  const people = shared ? everyone : [me];
  const ring = theme.isDark ? theme.surface : '#FFFDF8';

  return (
    <Pressable
      onPress={() => onChange(shared ? 'personal' : 'together')}
      style={styles.row}
      accessibilityRole="switch"
      accessibilityState={{ checked: shared }}
      accessibilityLabel={`${t('receipt.whose')}: ${shared ? t('receipt.shared') : t('receipt.personal')}`}
    >
      <ReceiptCaption style={styles.caption}>{t('receipt.whose').toUpperCase()}</ReceiptCaption>
      <View style={styles.people}>
        {people.map((name, i) => (
          <View key={`${name}-${i}`} style={{ borderRadius: 16, borderWidth: 2, borderColor: ring, marginLeft: i ? -11 : 0 }}>
            <Avatar name={name} color={personColor(name)} size={26} first />
          </View>
        ))}
      </View>
      <View style={styles.words}>
        <Text style={[styles.title, { color: theme.text }]}>{shared ? t('receipt.shared') : t('receipt.personal')}</Text>
        <Text numberOfLines={1} style={[styles.sub, { color: theme.textSecondary }]}>
          {shared ? everyone.join(` ${t('receipt.and')} `) : me}
        </Text>
      </View>
      <PondSwitch value={shared} onChange={(on) => onChange(on ? 'together' : 'personal')} label={t('receipt.shared')} />
    </Pressable>
  );
}
