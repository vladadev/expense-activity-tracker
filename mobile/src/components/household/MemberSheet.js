import { useEffect, useState } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet } from 'react-native';
import client from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { usePersonColor } from '../../context/PersonColorsContext';
import { memberSince, refusal } from '../../utils/household';
import { useToast } from '../Toast';
import FormError from '../FormError';
import Sheet from '../lists/Sheet';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import { Glyph } from '../category/CategoryTile';
import { Group, Row } from '../settings/parts';
import { Initial, tint } from '../money/parts';
import { amber } from './OwnerTag';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  sub: { fontFamily: font.body, fontSize: 13.5, lineHeight: 19 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 7, marginBottom: 16 },
  tile: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  point: { flexDirection: 'row', gap: 10, marginBottom: 7 },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 8 },
  pointText: { flex: 1, fontFamily: font.body, fontSize: 14, lineHeight: 20 },
  confirm: { fontFamily: font.body, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 6 },
  input: { height: 52, borderRadius: 13, borderWidth: 1.5, paddingHorizontal: 14, fontFamily: font.body, fontSize: 16 },
  bar: { marginTop: 14 },
});

const CONSEQUENCES = ['household.removeAccess', 'household.removeRecords', 'household.removeTold', 'household.removeBack'];

// What the owner can do with a member. Handing over asks once; removing asks
// for the household's name, the same as leaving does. `onChanged` runs after
// the server has said yes.
export default function MemberSheet({ member, household, onClose, onChanged }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const toast = useToast();
  const personColor = usePersonColor();
  const [step, setStep] = useState('menu');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!member) return;
    setStep('menu');
    setTyped('');
    setError('');
    setBusy(false);
  }, [member]);

  if (!member) return null;
  const { name } = member;
  const since = memberSince(member.joinedAt, language);

  async function send(url, body, done, close) {
    setBusy(true);
    setError('');
    try {
      await client.post(url, body);
    } catch (err) {
      const { key, params } = refusal(err);
      setError(t(key, params));
      setBusy(false);
      return;
    }
    toast.success(done);
    close();
    onChanged();
  }

  function remove(close) {
    if (typed.trim() !== household.name) {
      setError(t('household.leaveConfirmMismatch'));
      return;
    }
    send(`/households/members/${member._id}/remove`, { confirmName: household.name }, t('household.removed', { name }), close);
  }

  const back = () => {
    setError('');
    setStep('menu');
  };
  const heading = (text) => <Text style={[styles.title, { color: theme.text }]}>{text}</Text>;
  const tile = (icon, color) => (
    <View style={[styles.tile, { backgroundColor: tint(color, theme.isDark ? 0.18 : 0.12) }]}>
      <Glyph name={icon} size={19} color={color} />
    </View>
  );

  const menu = (close) => (
    <>
      <View style={styles.who}>
        <Initial name={name} color={personColor(name)} size={52} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {heading(name)}
          <Text style={[styles.sub, { color: theme.textSecondary }]}>{[member.email, since && t('household.since', { day: since })].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <Group>
        <Row
          lead={tile('crown', amber(theme))}
          title={t('household.handOver')}
          sub={t('household.handOverSub', { name })}
          chevron
          onPress={() => setStep('owner')}
          accessibilityLabel={t('household.handOver')}
        />
        <Row
          lead={tile('removePerson', theme.danger)}
          title={t('household.removeRow')}
          sub={t('household.removeRowSub')}
          danger
          chevron
          onPress={() => setStep('remove')}
          accessibilityLabel={t('household.removeRow')}
        />
      </Group>
      <DecideBar>
        <DecideButton label={t('common.close')} filled={false} onPress={close} />
      </DecideBar>
    </>
  );

  const owner = (close) => (
    <>
      {heading(t('household.handOverTitle'))}
      <Text style={[styles.text, { color: theme.textSecondary }]}>{t('household.handOverBody', { name })}</Text>
      <FormError message={error} />
      <DecideBar style={styles.bar}>
        <DecideButton label={t('common.cancel')} filled={false} disabled={busy} onPress={back} />
        <DecideButton
          label={t('household.handOverButton')}
          grow={2}
          busy={busy}
          onPress={() => send('/households/owner', { user: member._id }, t('household.handedOver', { name }), close)}
        />
      </DecideBar>
    </>
  );

  const removal = (close) => (
    <>
      {heading(t('household.removeTitle', { name }))}
      <Text style={[styles.text, { color: theme.textSecondary }]}>{t('household.removeLead')}</Text>
      {CONSEQUENCES.map((key) => (
        <View key={key} style={styles.point}>
          <View style={[styles.dot, { backgroundColor: theme.primary }]} />
          <Text style={[styles.pointText, { color: theme.text }]}>{t(key)}</Text>
        </View>
      ))}
      <Text style={[styles.confirm, { color: theme.text }]}>
        {t('household.confirmBefore')}
        <Text style={{ fontFamily: font.bodySemiBold }}>{household.name}</Text>
        {t('household.confirmAfter')}
      </Text>
      <TextInput
        style={[styles.input, { backgroundColor: theme.isDark ? theme.background : theme.surface, borderColor: error ? theme.danger : theme.border, color: theme.text }]}
        value={typed}
        onChangeText={(v) => {
          setTyped(v);
          if (error) setError('');
        }}
        accessibilityLabel={t('household.leaveConfirmPrompt', { name: household.name })}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <FormError message={error} />
      <DecideBar style={styles.bar}>
        <DecideButton label={t('common.cancel')} filled={false} disabled={busy} onPress={back} />
        <DecideButton label={t('household.removeButton')} tone="danger" grow={2} busy={busy} onPress={() => remove(close)} />
      </DecideBar>
    </>
  );

  return (
    <Sheet visible onClose={onClose}>
      {(close) => (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {{ menu, owner, remove: removal }[step](close)}
        </ScrollView>
      )}
    </Sheet>
  );
}
