import { useEffect, useState } from 'react';
import { Text, ScrollView, StyleSheet } from 'react-native';
import client from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { deviceTitle, lastUsed } from '../../utils/devices';
import { refusal } from '../../utils/household';
import { useToast } from '../Toast';
import FormError from '../FormError';
import Points from '../Points';
import Sheet from '../lists/Sheet';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 7, marginBottom: 14 },
  bar: { marginTop: 12 },
});

// Before a device is signed out. `asked` is { one: session } or { all: how
// many }, or null when nothing is being asked. Nothing has to be typed: the
// device comes back by signing in, so nothing is lost. `onEnded` runs after
// the server has said yes.
export default function EndDevicesSheet({ asked, onClose, onEnded }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const { endOtherDevices } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!asked) return;
    setBusy(false);
    setError('');
  }, [asked]);

  if (!asked) return null;
  const { one, all } = asked;

  async function end(close) {
    setBusy(true);
    setError('');
    try {
      if (one) await client.delete(`/auth/sessions/${one.id}`);
      else await endOtherDevices();
    } catch (err) {
      // Not signed in there any more, which is what was wanted.
      if (!one || err.response?.status !== 404) {
        const { key, params } = refusal(err);
        setError(t(key, params));
        setBusy(false);
        return;
      }
    }
    toast.success(t(one ? 'devices.ended' : 'devices.endedAll'));
    close();
    onEnded();
  }

  return (
    <Sheet visible onClose={onClose}>
      {(close) => (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body}>
          <Text style={[styles.title, { color: theme.text }]}>
            {one ? t('devices.endTitle', { name: deviceTitle(one, t) }) : t('devices.endAllTitle', { count: all })}
          </Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>
            {one ? t('devices.endLead', { when: lastUsed(one.lastUsedAt, t, language) }) : t('devices.endAllLead')}
          </Text>
          <Points lines={one ? [t('devices.endAccess'), t('devices.endUnsent')] : [t('devices.endAllAccess'), t('devices.endAllPassword')]} />
          <FormError message={error} />
          <DecideBar style={styles.bar}>
            <DecideButton label={t('common.cancel')} filled={false} disabled={busy} onPress={close} />
            <DecideButton label={t(one ? 'devices.end' : 'devices.endAllButton')} tone="danger" grow={2} busy={busy} onPress={() => end(close)} />
          </DecideBar>
        </ScrollView>
      )}
    </Sheet>
  );
}
