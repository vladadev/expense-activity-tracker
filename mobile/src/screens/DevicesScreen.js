import { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { freshGet } from '../api/cachedGet';
import { exchange } from '../api/session';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import Screen from '../components/Screen';
import ListSkeleton from '../components/ListSkeleton';
import LoadFailed from '../components/LoadFailed';
import EndDevicesSheet from '../components/settings/EndDevicesSheet';
import { Group, Row } from '../components/settings/parts';
import { tint } from '../components/money/parts';
import { deviceIcon, deviceTitle, lastUsed } from '../utils/devices';
import { deviceName } from '../utils/deviceName';
import { memberSince } from '../utils/household';
import { font, space } from '../theme/scale';

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.xl },
  tag: { height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center' },
  tagText: { fontFamily: font.bodySemiBold, fontSize: 12.5 },
  end: { minHeight: 44, paddingLeft: 12, justifyContent: 'center' },
  endText: { fontFamily: font.bodySemiBold, fontSize: 14 },
  note: { fontFamily: font.body, fontSize: 13, lineHeight: 19, paddingHorizontal: 4 },
  endAll: { minHeight: 52, marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  endAllText: { fontFamily: font.display, fontSize: 16 },
});

// Where this account is signed in. One's own devices only: the server does
// not say where the partner is signed in, and neither does this.
export default function DevicesScreen() {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const [sessions, setSessions] = useState(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(null);

  // Always asked for: somebody opens this to see what is true now. An answer
  // that comes after a later question is dropped.
  const asking = useRef(0);
  const load = useCallback(async () => {
    asking.current += 1;
    const turn = asking.current;
    try {
      // Without a session of its own this phone would not be in the list.
      await exchange(deviceName());
      const res = await freshGet('/auth/sessions', { noHousehold: true });
      if (turn !== asking.current) return;
      setSessions(res.data.sessions);
      setFailed(false);
    } catch {
      if (turn === asking.current) setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const here = (sessions || []).filter((s) => s.current);
  const others = (sessions || []).filter((s) => !s.current);
  const note = (text, style) => <Text style={[styles.note, { color: theme.textSecondary }, style]}>{text}</Text>;

  const thisOne = (
    <View style={[styles.tag, { backgroundColor: tint(theme.primary, theme.isDark ? 0.22 : 0.12) }]}>
      <Text style={[styles.tagText, { color: theme.primary }]}>{t('devices.thisTag')}</Text>
    </View>
  );
  const endOne = (s) => (
    <Pressable
      onPress={() => setAsked({ one: s })}
      hitSlop={{ left: 8, right: 14 }}
      accessibilityRole="button"
      accessibilityLabel={`${t('devices.end')}: ${deviceTitle(s, t)}`}
      style={({ pressed }) => [styles.end, pressed && { opacity: 0.5 }]}
    >
      <Text style={[styles.endText, { color: theme.danger }]}>{t('devices.end')}</Text>
    </Pressable>
  );

  function body() {
    if (!sessions) return failed ? <LoadFailed onRetry={load} /> : <ListSkeleton cards={2} rows={2} />;
    return (
      <>
        {here.length > 0 && (
          <Group label={t('devices.this')}>
            {here.map((s) => (
              <Row key={s.id} icon={deviceIcon(s)} title={deviceTitle(s, t)} sub={t('devices.since', { day: memberSince(s.createdAt, language) })} right={thisOne} />
            ))}
          </Group>
        )}
        {others.length > 0 ? (
          <>
            <Group label={t('devices.others', { count: others.length })}>
              {others.map((s) => (
                <Row key={s.id} icon={deviceIcon(s)} title={deviceTitle(s, t)} sub={t('devices.used', { when: lastUsed(s.lastUsedAt, t, language) })} right={endOne(s)} />
              ))}
            </Group>
            {note(t('devices.dontKnow'))}
            <Pressable
              onPress={() => setAsked({ all: others.length })}
              accessibilityRole="button"
              accessibilityLabel={t('devices.endAll')}
              style={({ pressed }) => [styles.endAll, pressed && { opacity: 0.5 }]}
            >
              <Ionicons name="log-out-outline" size={18} color={theme.danger} />
              <Text style={[styles.endAllText, { color: theme.danger }]}>{t('devices.endAll')}</Text>
            </Pressable>
          </>
        ) : (
          note(t('devices.onlyThis'))
        )}
        {note(t('devices.thirtyDays'), { textAlign: others.length ? 'center' : 'left', marginTop: 10 })}
      </>
    );
  }

  return (
    <Screen title={t('devices.title')} showBell={false}>
      <ScrollView contentContainerStyle={styles.content}>{body()}</ScrollView>
      <EndDevicesSheet asked={asked} onClose={() => setAsked(null)} onEnded={load} />
    </Screen>
  );
}
