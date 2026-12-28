import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import client from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { askedAt, memberSince, refusal } from '../../utils/household';
import { offWhen, OFF_WAIT_MS } from '../../utils/twoStep';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import TextButton from '../buttons/TextButton';
import { Glyph } from '../category/CategoryTile';
import FormError from '../FormError';
import { tint } from '../money/parts';
import { Group, Row } from '../settings/parts';
import { useToast } from '../Toast';
import ProveSheet from './ProveSheet';
import { page } from './page';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1.5, padding: 13, marginBottom: 18 },
  head: { flexDirection: 'row', gap: 12 },
  tile: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.display, fontSize: 16.5, lineHeight: 22 },
  text: { fontFamily: font.body, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  bar: { marginTop: 12 },
  tag: { height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center' },
  tagText: { fontFamily: font.bodySemiBold, fontSize: 12.5 },
  off: { alignSelf: 'center', marginTop: 4 },
});

// Somebody without the phone and the codes asked at sign-in for it to be
// turned off. Whoever holds this phone is signed in, and one tap is enough:
// it only leaves things as they are.
function Ending({ offAt, onKept, onPassword }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function keep() {
    setBusy(true);
    setError('');
    try {
      await client.post('/auth/two-step/keep');
      toast.success(t('twoStep.kept'));
      await onKept();
    } catch (err) {
      const { key, params } = refusal(err);
      setError(t(key, params));
    }
    setBusy(false);
  }

  const asked = new Date(new Date(offAt).getTime() - OFF_WAIT_MS);
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: tint(theme.danger, 0.7) }]}>
      <View style={styles.head}>
        <View style={[styles.tile, { backgroundColor: tint(theme.danger, theme.isDark ? 0.18 : 0.1) }]}>
          <Glyph name="alert" size={20} color={theme.danger} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, { color: theme.text }]}>{t('twoStep.ending', { when: offWhen(offAt, t, language) })}</Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>{t('twoStep.askedOff', { when: askedAt(asked, t, language) })}</Text>
        </View>
      </View>
      <FormError message={error} />
      <DecideBar style={styles.bar}>
        <DecideButton label={t('password.save')} filled={false} disabled={busy} onPress={onPassword} style={{ paddingHorizontal: 8 }} />
        <DecideButton label={t('twoStep.keep')} grow={1.2} busy={busy} onPress={keep} style={{ paddingHorizontal: 8 }} />
      </DecideBar>
    </View>
  );
}

// It is on: since when, how many of the ten codes are left, and the way out.
export default function StateOn({ status, navigation, onChanged, onCodes }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const toast = useToast();
  const [asking, setAsking] = useState(null);

  function proved(kind, data) {
    if (kind === 'codes') return onCodes(data.codes);
    toast.success(t('twoStep.turnedOff'));
    return onChanged();
  }

  const works = (
    <View style={[styles.tag, { backgroundColor: tint(theme.primary, theme.isDark ? 0.22 : 0.12) }]}>
      <Text style={[styles.tagText, { color: theme.primary }]}>{t('twoStep.works')}</Text>
    </View>
  );
  return (
    <>
      <ScrollView contentContainerStyle={page.content}>
        {status.offAt ? <Ending offAt={status.offAt} onKept={onChanged} onPassword={() => navigation.navigate('ChangePassword')} /> : null}
        <Group>
          <Row icon="shield-checkmark-outline" title={t('twoStep.on')} sub={t('twoStep.since', { day: memberSince(status.since, language) })} right={works} />
        </Group>
        <Group label={t('twoStep.codesLeft', { count: status.codesLeft })}>
          <Row
            icon="document-text-outline"
            title={t('twoStep.makeNew')}
            sub={t(status.codesLeft ? 'twoStep.makeNewSub' : 'twoStep.noneLeft')}
            chevron
            onPress={() => setAsking('codes')}
            accessibilityLabel={t('twoStep.makeNew')}
          />
        </Group>
        <TextButton label={t('twoStep.turnOff')} danger onPress={() => setAsking('off')} style={styles.off} />
      </ScrollView>
      <ProveSheet kind={asking} onClose={() => setAsking(null)} onProved={proved} />
    </>
  );
}
