import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import Sheet from '../lists/Sheet';
import DecideButton from '../buttons/DecideButton';
import { EntryLine } from './parts';
import { font } from '../../theme/scale';

const SHOWN = 3;

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 7, marginBottom: 16 },
  card: { borderRadius: 18, overflow: 'hidden', marginBottom: 16 },
  more: { fontFamily: font.body, fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  actions: { gap: 10 },
  // The buttons share a row elsewhere; stacked, each keeps its own height.
  stacked: { flex: 0 },
  remove: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontFamily: font.display, fontSize: 15 },
});

// Instead of "are you sure", when signing out would lose something. Sending
// comes first; deleting is at the bottom, red, and says how many.
export default function SignOutSheet({ visible, onClose, onSignOut, onReview }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { pending, refused, unconfirmed, flush, discardAll } = useOfflineQueue();
  const [busy, setBusy] = useState(false);
  // null until a try has failed, then why: the phone or the server.
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    if (!visible) setFailed(null);
  }, [visible]);

  const all = [...refused, ...unconfirmed, ...pending];
  const count = all.length;
  const canSend = pending.length > 0;

  async function sendAndSignOut() {
    if (busy) return;
    setBusy(true);
    const { left, reached } = await flush();
    if (left === 0) {
      await onSignOut();
      return;
    }
    setBusy(false);
    setFailed(reached ? 'server' : 'offline');
  }

  async function deleteAndSignOut() {
    // Before anything is said to the server: the answer to signing out is an
    // answer, and an answer is what sets the queue going.
    discardAll();
    await onSignOut();
  }

  const title =
    canSend && failed
      ? t(failed === 'offline' ? 'unsent.out.offlineTitle' : 'unsent.out.serverTitle')
      : !canSend && refused.length
        ? t('unsent.strip.refused', { count: refused.length })
        : t('unsent.out.title', { count });

  return (
    <Sheet visible={visible && count > 0} onClose={onClose}>
      {(close) => {
        const send = <DecideButton key="send" label={t(failed ? 'unsent.out.tryAgain' : 'unsent.out.sendFirst')} filled={!failed} busy={busy} onPress={sendAndSignOut} style={styles.stacked} />;
        const review = (
          <DecideButton
            key="review"
            label={t('unsent.out.review')}
            onPress={() => {
              close();
              onReview();
            }}
            style={styles.stacked}
          />
        );
        const stay = <DecideButton key="stay" label={t('unsent.out.stay')} filled={canSend && !!failed} disabled={busy} onPress={close} style={styles.stacked} />;
        const actions = !canSend ? [review, stay] : failed ? [stay, send] : [send, stay];
        return (
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body}>
            <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
            <Text style={[styles.text, { color: theme.textSecondary }]}>{t(canSend && failed ? 'unsent.out.offlineBody' : 'unsent.out.body')}</Text>
            <View style={[styles.card, { backgroundColor: theme.isDark ? theme.background : theme.surface }]}>
              {all.slice(0, SHOWN).map((entry, i) => (
                <View key={entry.id} style={i > 0 && { borderTopWidth: 1, borderTopColor: theme.border }}>
                  <EntryLine entry={entry} tone={{ refused: 'refused', unconfirmed: 'ask' }[entry.state] || 'wait'} />
                </View>
              ))}
              {count > SHOWN ? (
                <Text style={[styles.more, { color: theme.textSecondary, borderTopWidth: 1, borderTopColor: theme.border }]}>{t('unsent.out.more', { n: count - SHOWN })}</Text>
              ) : null}
            </View>
            <View style={styles.actions}>
              {actions}
              <Pressable
                onPress={deleteAndSignOut}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={t('unsent.out.delete', { count })}
                style={({ pressed }) => [styles.remove, (pressed || busy) && { opacity: 0.5 }]}
              >
                <Text style={[styles.removeText, { color: theme.danger }]}>{t('unsent.out.delete', { count })}</Text>
              </Pressable>
            </View>
          </ScrollView>
        );
      }}
    </Sheet>
  );
}
