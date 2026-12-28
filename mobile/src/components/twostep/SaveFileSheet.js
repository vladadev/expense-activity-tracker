import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { reportError } from '../../utils/errorReporting';
import { saveTextFile } from '../../utils/saveTextFile';
import { fileName } from '../../utils/twoStep';
import { Field } from '../auth/parts';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import FieldLine from '../FieldLine';
import FormError from '../FormError';
import Sheet from '../lists/Sheet';
import { useToast } from '../Toast';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 4, marginBottom: 14 },
  ending: { fontFamily: font.body, fontSize: 15, paddingRight: 8 },
  bar: { marginTop: 8 },
});

// The codes as a .txt file: a name that is ready and can be changed, then the
// folder, which Android's own window asks for.
export default function SaveFileSheet({ visible, text, onClose }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(t('twoStep.fileDefault'));
    setError('');
  }, [visible, t]);

  if (!visible) return null;

  async function save(close) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const saved = await saveTextFile(fileName(name, t), text);
      if (saved) {
        toast.success(t('twoStep.fileSaved', { name: saved }));
        close();
      }
    } catch (err) {
      reportError(err, { action: 'save backup codes' });
      setError(t('twoStep.fileFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible onClose={onClose}>
      {(close) => (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: theme.text }]}>{t('twoStep.saveTitle')}</Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>{t('twoStep.saveLead')}</Text>
          <Field
            icon="document-text-outline"
            label={t('twoStep.fileName')}
            value={name}
            onChangeText={setName}
            below={<FieldLine text={t('twoStep.saveHint')} />}
            right={<Text style={[styles.ending, { color: theme.textSecondary }]}>.txt</Text>}
            returnKeyType="done"
          />
          <FormError message={error} />
          <DecideBar style={styles.bar}>
            <DecideButton label={t('common.cancel')} filled={false} disabled={busy} onPress={close} />
            <DecideButton label={t('twoStep.pickFolder')} icon="folder" grow={2} busy={busy} onPress={() => save(close)} />
          </DecideBar>
        </ScrollView>
      )}
    </Sheet>
  );
}
