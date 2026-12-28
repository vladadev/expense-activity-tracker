import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import client from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { Field } from '../auth/parts';
import DecideButton from '../buttons/DecideButton';
import FormError from '../FormError';
import { Group, Row } from '../settings/parts';
import { page } from './page';
import { whyNot } from './refused';

const styles = StyleSheet.create({ row: { flexDirection: 'row', marginTop: 2 } });

// What it is for, what it takes, and the password. `onStarted` gets { secret,
// link } for the app for codes; nothing is on yet.
export default function TurnOn({ onStarted, onAlready }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const grey = { color: theme.textSecondary };

  async function start() {
    if (busy) return;
    if (!password) {
      setErrors({ password: t('password.currentRequired') });
      inputRef.current?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await client.post('/auth/two-step/start', { password });
      onStarted(res.data);
    } catch (err) {
      setBusy(false);
      if (err.response?.data?.code === 'ALREADY_ON') return void onAlready();
      setErrors(whyNot(err, t, { field: 'password' }));
    }
  }

  return (
    <ScrollView contentContainerStyle={page.content} keyboardShouldPersistTaps="handled">
      <Text style={[page.lead, { color: theme.text }]}>{t('twoStep.why')}</Text>
      <Group>
        <Row icon="lock-closed-outline" title={t('twoStep.p1')} sub={t('twoStep.p1sub')} />
        <Row icon="phone-portrait-outline" title={t('twoStep.p2')} sub={t('twoStep.p2sub')} />
        <Row icon="document-text-outline" title={t('twoStep.p3')} sub={t('twoStep.p3sub')} />
      </Group>
      <Field
        icon="lock-closed-outline"
        label={t('twoStep.password')}
        inputRef={inputRef}
        secure
        error={errors.password}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setErrors({});
        }}
        returnKeyType="done"
        onSubmitEditing={start}
      />
      <FormError message={errors.form} />
      <View style={styles.row}>
        <DecideButton label={t(busy ? 'twoStep.checking' : 'auth.continue')} busy={busy} onPress={start} />
      </View>
      <Text style={[page.small, grey]}>{t('twoStep.needApp')}</Text>
    </ScrollView>
  );
}
