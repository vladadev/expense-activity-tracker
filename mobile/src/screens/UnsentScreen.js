import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, Alert, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOfflineQueue } from '../context/OfflineQueueContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';
import Screen from '../components/Screen';
import EmptyState from '../components/EmptyState';
import AddButton from '../components/buttons/AddButton';
import DecideButton, { DecideBar } from '../components/buttons/DecideButton';
import { Glyph } from '../components/category/CategoryTile';
import AssignSheet from '../components/unsent/AssignSheet';
import { EntryLine, toneColor } from '../components/unsent/parts';
import { canRetry, describeEntry, whyKey } from '../utils/queuedEntry';
import { font, space, type } from '../theme/scale';

// A button that spins for 40 ms reads as one that did nothing.
const MIN_SPIN_MS = 1100;

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.lg },
  label: { ...type.label, paddingHorizontal: 4, marginBottom: 8 },
  card: { borderRadius: 18, overflow: 'hidden', marginBottom: 18 },
  acts: { flexDirection: 'row', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 14, paddingBottom: 12, marginTop: -4 },
  discard: { minHeight: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  discardText: { fontFamily: font.display, fontSize: 14.5 },
  note: { ...type.secondary, fontSize: 12.5, paddingHorizontal: 4, marginTop: -6 },
  bar: { paddingHorizontal: space.md, paddingTop: 12, borderTopWidth: 1 },
});

function Section({ label, tone, entries, children }) {
  const { theme } = useTheme();
  if (!entries.length) return null;
  return (
    <>
      <Text style={[styles.label, { color: tone === 'wait' ? theme.textSecondary : toneColor(tone, theme) }]}>{label}</Text>
      <View style={[styles.card, { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border }]}>
        {entries.map((entry, i) => (
          <View key={entry.id} style={i > 0 && { borderTopWidth: 1, borderTopColor: theme.isDark ? theme.border : theme.background }}>
            {children(entry)}
          </View>
        ))}
      </View>
    </>
  );
}

// Everything that has not reached the server, in one place: what was refused
// and why, what only the person can place, and what will go by itself.
export default function UnsentScreen() {
  const { t } = useSettings();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { pending, refused, unconfirmed, flush, retry, confirm, discard } = useOfflineQueue();
  const [trying, setTrying] = useState(false);
  const [assigning, setAssigning] = useState(null);

  const askDiscard = useCallback(
    (entry, then) => {
      Alert.alert(t('unsent.discardTitle'), `${describeEntry(entry, t).title}\n\n${t('unsent.discardBody')}`, [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('unsent.discard'),
          style: 'destructive',
          onPress: () => {
            discard(entry.id);
            then?.();
          },
        },
      ]);
    },
    [t, discard]
  );

  async function tryNow() {
    if (trying) return;
    setTrying(true);
    const [{ left, reached }] = await Promise.all([flush(), new Promise((r) => setTimeout(r, MIN_SPIN_MS))]);
    setTrying(false);
    if (!reached) toast.info(t('unsent.stillOffline'));
    else if (left > refused.length + unconfirmed.length) toast.info(t('unsent.serverDown'));
  }

  const nothing = !pending.length && !refused.length && !unconfirmed.length;

  return (
    <Screen title={t('unsent.title')} showBack showBell={false}>
      <ScrollView contentContainerStyle={styles.content}>
        {nothing ? <EmptyState pose="cheer" title={t('unsent.empty')} text={t('unsent.emptySub')} /> : null}

        <Section label={t('unsent.group.refused', { n: refused.length })} tone="refused" entries={refused}>
          {(entry) => {
            const { title } = describeEntry(entry, t);
            return (
              <>
                <EntryLine entry={entry} tone="refused" why={t(whyKey(entry), { max: entry.max })} />
                <View style={styles.acts}>
                  <Pressable onPress={() => askDiscard(entry)} accessibilityRole="button" accessibilityLabel={`${t('unsent.discard')}: ${title}`} style={({ pressed }) => [styles.discard, pressed && { opacity: 0.5 }]}>
                    <Text style={[styles.discardText, { color: theme.danger }]}>{t('unsent.discard')}</Text>
                  </Pressable>
                  {canRetry(entry) ? (
                    <AddButton label={t('unsent.sendAnyway')} icon={null} accessibilityLabel={`${t('unsent.sendAnyway')}: ${title}`} onPress={() => retry(entry.id)} />
                  ) : null}
                </View>
              </>
            );
          }}
        </Section>

        <Section label={t('unsent.group.ask', { n: unconfirmed.length })} tone="ask" entries={unconfirmed}>
          {(entry) => (
            <Pressable
              onPress={() => setAssigning(entry)}
              accessibilityRole="button"
              accessibilityLabel={`${t('unsent.chooseHousehold')}: ${describeEntry(entry, t).title}`}
              style={({ pressed }) => pressed && { opacity: 0.6 }}
            >
              <EntryLine entry={entry} tone="ask" trailing={<View style={{ alignSelf: 'center' }}><Glyph name="chev" size={16} color={theme.textSecondary} strokeWidth={2.2} /></View>} />
            </Pressable>
          )}
        </Section>

        <Section label={t('unsent.group.waiting', { n: pending.length })} tone="wait" entries={pending}>
          {(entry) => <EntryLine entry={entry} />}
        </Section>
        {pending.length ? <Text style={[styles.note, { color: theme.textSecondary }]}>{t('unsent.note')}</Text> : null}
      </ScrollView>

      {pending.length ? (
        <DecideBar style={[styles.bar, { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: 12 + insets.bottom }]}>
          <DecideButton label={t('unsent.tryNow')} busy={trying} onPress={tryNow} />
        </DecideBar>
      ) : null}

      <AssignSheet
        key={assigning?.id || 'none'}
        entry={assigning}
        onSend={confirm}
        onDiscard={askDiscard}
        onClose={() => setAssigning(null)}
      />
    </Screen>
  );
}
