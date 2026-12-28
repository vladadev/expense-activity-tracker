import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import client from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { typedCode } from '../../utils/twoStep';
import { Field } from '../auth/parts';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import FieldLine from '../FieldLine';
import FormError from '../FormError';
import Sheet from '../lists/Sheet';
import { whyNot } from './refused';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 7, marginBottom: 14 },
  bar: { marginTop: 8 },
});

const KINDS = {
  codes: { url: '/auth/two-step/codes', title: 'twoStep.newTitle', lead: 'twoStep.newLead', button: 'twoStep.make' },
  off: { url: '/auth/two-step/off', title: 'twoStep.offTitle', lead: 'twoStep.offLead', button: 'twoStep.turnOff', tone: 'danger' },
};

// The password and a code, before anything about the second step is changed.
// `kind` is 'codes' or 'off', or null while nothing is asked.
export default function ProveSheet({ kind, onClose, onProved }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    if (!kind) return;
    setPassword('');
    setCode('');
    setErrors({});
    setBusy(false);
  }, [kind]);

  if (!kind) return null;
  const { url, title, lead, button, tone } = KINDS[kind];

  async function send(close) {
    if (busy) return;
    const typed = typedCode(code);
    const missing = {};
    if (!password) missing.password = t('password.currentRequired');
    if (!typed) missing.code = t('twoStep.eitherNeeded');
    setErrors(missing);
    if (missing.password) return void passwordRef.current?.focus();
    if (missing.code) return void codeRef.current?.focus();
    setBusy(true);
    try {
      const res = await client.post(url, { password, code: typed });
      close();
      onProved(kind, res.data);
    } catch (err) {
      const why = whyNot(err, t, { badCode: t(typed.length === 6 ? 'twoStep.badCode' : 'twoStep.badBackup') });
      setErrors(why);
      setBusy(false);
      if (why.password) passwordRef.current?.focus();
      if (why.code) codeRef.current?.focus();
    }
  }

  return (
    <Sheet visible onClose={onClose}>
      {(close) => (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: theme.text }]}>{t(title)}</Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>{t(lead)}</Text>
          <Field
            icon="lock-closed-outline"
            label={t('twoStep.password')}
            inputRef={passwordRef}
            secure
            error={errors.password}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setErrors({});
            }}
            returnKeyType="next"
            onSubmitEditing={() => codeRef.current?.focus()}
          />
          <Field
            icon="key-outline"
            label={t('twoStep.either')}
            inputRef={codeRef}
            error={errors.code}
            value={code}
            autoCapitalize="characters"
            onChangeText={(v) => {
              setCode(v);
              setErrors({});
            }}
            below={<FieldLine text={t('twoStep.eitherHint')} />}
            returnKeyType="done"
            onSubmitEditing={() => send(close)}
          />
          <FormError message={errors.form} />
          <DecideBar style={styles.bar}>
            <DecideButton label={t('common.cancel')} filled={false} disabled={busy} onPress={close} />
            <DecideButton label={t(button)} tone={tone} grow={2} busy={busy} onPress={() => send(close)} />
          </DecideBar>
        </ScrollView>
      )}
    </Sheet>
  );
}
