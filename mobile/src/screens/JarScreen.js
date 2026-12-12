import { useCallback, useMemo, useState } from 'react';
import { View, Text, Pressable, FlatList, Alert, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import useHistory from '../api/useHistory';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useDataEvents } from '../context/DataEventsContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import LoadFailed from '../components/LoadFailed';
import ListSkeleton from '../components/ListSkeleton';
import { useDeferredSkeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import FeedRow from '../components/money/FeedRow';
import JarSheet from '../components/money/JarSheet';
import useJars from '../components/money/useJars';
import { JarGlyph, Pair, Plain, savingsGold, tint } from '../components/money/parts';
import { jarHistory, jarKeyOf } from '../utils/jars';
import { monthRange, dayOf } from '../utils/money';
import { formatDayHeader } from '../i18n/dateFormat';
import { space, radius, type, font, tabular } from '../theme/scale';

const KINDS = ['savings'];

// One jar: what is in it, what moved this month, and its history, with the
// two things you come here to do. The other jars are one tap away along the
// top, so going from yours to the shared one is not a trip back to Money.
export default function JarScreen({ route }) {
  const { key: startKey, currency: shownCurrency } = route.params || {};
  const { t, language, currency: defaultCurrency } = useSettings();
  const currency = shownCurrency || defaultCurrency;
  const { theme } = useTheme();
  const { emit } = useDataEvents();
  const toast = useToast();
  const personColor = usePersonColor();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const gold = savingsGold(theme);
  const { lists, failed, reload } = useHistory(KINDS);
  const entries = lists.savings;
  const { from, to } = monthRange(0);
  const { jars } = useJars(entries, currency, from, to);
  const [key, setKey] = useState(startKey);
  const [sheet, setSheet] = useState(null);

  const jar = jars.find((j) => j.key === key) || jars[0];
  const history = useMemo(() => (jar ? jarHistory(entries, jar.key).map((e) => ({ id: e._id, type: 'savings', subtitle: e.description, owner: e.owner?.name, amount: e.amount, currency: e.currency, date: dayOf(e), raw: e })) : []), [entries, jar]);

  const remove = useCallback(
    (row) => {
      Alert.alert(t('common.delete'), t('savings.deleteConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await client.delete(`/savings/${row.id}`);
              emit('savings', 'delete', { _id: row.id });
              toast.success(t('toast.savingsDeleted'));
            } catch (err) {
              if (err.queued) {
                emit('savings', 'delete', { _id: row.id });
                toast.success(t('toast.offline'));
              } else toast.error(t('toast.deleteFailed'));
            }
          },
        },
      ]);
    },
    [emit, t, toast]
  );

  const loadFailed = !entries && !!failed.savings;
  const showSkeleton = useDeferredSkeleton(!entries && !loadFailed);

  if (!entries || !jar) {
    return (
      <Screen title={t('jar.title')} showPrivacyToggle>
        {loadFailed ? <LoadFailed onRetry={reload} /> : showSkeleton ? <ListSkeleton cards={1} rows={4} /> : <View />}
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: space.sm + 4, paddingBottom: space.sm }}>
      {jars.length > 1 && (
        <View style={styles.switcher}>
          {jars.map((j) => {
            const on = j.key === jar.key;
            return (
              <Pressable
                key={j.key}
                onPress={() => setKey(j.key)}
                style={[styles.switch, on && { backgroundColor: tint(j.color, 0.18), borderColor: j.color }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Pair people={j.people} size={20} ring={theme.surface} />
                <Text style={[styles.switchText, on && { color: theme.text, fontFamily: font.bodySemiBold }]} numberOfLines={1}>
                  {j.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={[styles.hero, { backgroundColor: tint(jar.color, theme.isDark ? 0.16 : 0.1) }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.label}>{t('jar.balance')}</Text>
          <View style={styles.amountRow}>
            <Plain value={jar.amount} style={styles.amount} numberOfLines={1} adjustsFontSizeToFit />
            <Text style={styles.currency}>{currency}</Text>
          </View>
          {jar.month !== 0 ? (
            <Text style={styles.month} numberOfLines={1}>
              <Plain value={jar.month} signed style={[styles.month, { color: jar.month > 0 ? gold : theme.textSecondary, fontFamily: font.bodySemiBold }]} />
              {` ${t('jar.thisMonth', { amount: '' }).trim()}`}
            </Text>
          ) : null}
        </View>
        <JarGlyph color={jar.color} share={jar.share} width={60} height={76} />
      </View>

      <View style={styles.buttons}>
        <Pressable
          onPress={() => setSheet({ key: jar.key, direction: 'deposit' })}
          style={[styles.button, { backgroundColor: gold }]}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={20} color="#14201C" />
          <Text style={[styles.buttonText, { color: '#14201C' }]}>{t('jar.deposit')}</Text>
        </Pressable>
        <Pressable
          onPress={() => setSheet({ key: jar.key, direction: 'withdrawal' })}
          style={[styles.button, styles.buttonOutline]}
          accessibilityRole="button"
        >
          <Ionicons name="remove" size={20} color={theme.text} />
          <Text style={styles.buttonText}>{t('jar.withdraw')}</Text>
        </Pressable>
      </View>

      <Text style={[styles.label, { marginTop: space.sm }]}>{t('jar.history')}</Text>
    </View>
  );

  return (
    <Screen title={t('jar.title')} showPrivacyToggle>
      <FlatList
        data={history}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={styles.empty}>{t('jar.noHistory')}</Text>}
        renderItem={({ item, index }) => (
          <FeedRow
            row={{ ...item, subtitle: [formatDayHeader(item.date, language), item.subtitle].filter(Boolean).join(' · ') }}
            first={index === 0}
            last={index === history.length - 1}
            jarLabel={() => t(item.raw.direction === 'withdrawal' ? 'jar.withdrawKind' : 'jar.depositKind')}
            personColor={personColor}
            onPress={() => setSheet({ key: jarKeyOf(item.raw), direction: item.raw.direction, entry: item.raw })}
            onLongPress={() => remove(item)}
            plainSub
          />
        )}
        contentContainerStyle={{ padding: space.md, paddingBottom: space.xl }}
        initialNumToRender={12}
      />
      {sheet && (
        <JarSheet
          visible
          onClose={() => setSheet(null)}
          jars={jars}
          entries={entries}
          startKey={sheet.key}
          startDirection={sheet.direction}
          entry={sheet.entry}
        />
      )}
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    switcher: {
      flexDirection: 'row',
      gap: 2,
      padding: 3,
      borderRadius: 26,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
    },
    switch: {
      flex: 1,
      minWidth: 0,
      height: 44,
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: 'transparent',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 6,
    },
    switchText: { ...type.secondary, color: theme.textSecondary, flexShrink: 1 },
    hero: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      padding: space.md + 2,
      borderRadius: radius.card + 6,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    label: { ...type.label, color: theme.textSecondary },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.sm + 2 },
    amount: { fontFamily: font.display, fontSize: 38, lineHeight: 42, color: theme.text, ...tabular, flexShrink: 1 },
    currency: { ...type.secondary, color: theme.textSecondary },
    month: { ...type.secondary, color: theme.textSecondary, marginTop: space.sm },
    buttons: { flexDirection: 'row', gap: space.sm + 2 },
    button: { flex: 1, height: 52, borderRadius: radius.card, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
    buttonOutline: { backgroundColor: theme.surface, borderWidth: 1.5, borderColor: theme.border },
    buttonText: { fontFamily: font.display, fontSize: 15, color: theme.text },
    empty: { ...type.secondary, color: theme.textSecondary, textAlign: 'center', paddingVertical: space.lg },
  });
}
