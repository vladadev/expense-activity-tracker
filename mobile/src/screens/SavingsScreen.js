import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import client from '../api/client';
import { cachedGet, peekCache } from '../api/cachedGet';
import { dropMemory } from '../api/memoryCache';
import useHistory from '../api/useHistory';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useHouseholds } from '../context/HouseholdContext';
import Screen from '../components/Screen';
import StaleNotice from '../components/StaleNotice';
import LoadFailed from '../components/LoadFailed';
import { useToast } from '../components/Toast';
import { useDataEvents } from '../context/DataEventsContext';
import PersonTag from '../components/PersonTag';
import Money from '../components/AmountText';
import ListSkeleton from '../components/ListSkeleton';
import { useDeferredSkeleton } from '../components/Skeleton';
import { usePersonColor } from '../context/PersonColorsContext';
import { savingsBalances } from '../utils/money';

const KINDS = ['savings'];

// Balances and entries both come from the one savings list Money has already
// read, so this screen opens on its figures. It used to read a server summary
// of that same list as well, and show a skeleton — or, with no connection and
// nothing cached, a skeleton forever, since a failed read had nowhere to go.
export default function SavingsScreen({ navigation }) {
  const personColor = usePersonColor();
  const { t, currency: defaultCurrency } = useSettings();
  const { theme } = useTheme();
  const { activeId } = useHouseholds();
  const toast = useToast();
  const { emit } = useDataEvents();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { lists, failed, staleAt, reload } = useHistory(KINDS);
  const entries = lists.savings;
  const [users, setUsers] = useState(() => peekCache('/auth/users')?.users || null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    cachedGet('/auth/users')
      .then((res) => {
        if (!cancelled) setUsers(res.data.users || []);
      })
      .catch(() => {
        // Without the member list the cards fall back to the people who
        // appear in the entries; nothing else depends on it.
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const summary = useMemo(() => savingsBalances(entries), [entries]);
  // Everyone in the household, and anyone who appears in the entries without
  // being in the list (someone who has left keeps their history).
  const people = useMemo(() => {
    const known = (users || []).map((u) => ({ key: u._id, name: u.name }));
    const names = new Set(known.map((p) => p.name));
    for (const name of Object.keys(summary.personal)) {
      if (!names.has(name) && name !== 'Unknown') known.push({ key: `name:${name}`, name });
    }
    return known;
  }, [users, summary]);

  async function onRefresh() {
    setRefreshing(true);
    dropMemory();
    await reload();
    setRefreshing(false);
  }

  function handleDelete(id) {
    Alert.alert(t('common.delete'), t('savings.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          // A delete with no answer used to throw out of this handler and
          // leave the row standing with no word about why.
          try {
            await client.delete(`/savings/${id}`);
            emit('savings', 'delete', { _id: id });
            toast.success(t('toast.savingsDeleted'));
          } catch (err) {
            if (err.queued) {
              emit('savings', 'delete', { _id: id });
              toast.success(t('toast.offline'));
            } else {
              toast.error(t('toast.deleteFailed'));
            }
          }
        },
      },
    ]);
  }

  // Always show a card for BOTH people, even with zero entries, so it's
  // unambiguous that personal savings are fully visible to each other —
  // an empty card is not the same as a hidden one.
  const togetherCurrencies = Object.keys(summary.together);

  const loadFailed = !entries && !!failed.savings;
  const showSkeleton = useDeferredSkeleton(!entries && !loadFailed);

  if (!entries) {
    return (
      <Screen title={t('nav.savings')} showPrivacyToggle>
        {loadFailed ? <LoadFailed onRetry={reload} /> : showSkeleton ? <ListSkeleton cards={2} rows={3} /> : <View />}
      </Screen>
    );
  }

  return (
    <Screen title={t('nav.savings')} showPrivacyToggle>
      <StaleNotice at={staleAt} />
      <ScrollView
        contentContainerStyle={{ padding: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.sectionTitle}>{t('savings.personal')}</Text>
        {people.map((u) => {
          const balances = summary.personal[u.name] || {};
          const currenciesForUser = Object.keys(balances);
          return (
            <View key={u.key} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: personColor(u.name) }]}>
              <PersonTag name={u.name} />
              {currenciesForUser.length === 0 ? (
                <Money value={0} currency={defaultCurrency} style={styles.balance} />
              ) : (
                currenciesForUser.map((currency) => (
                  <Money key={currency} value={balances[currency]} currency={currency} style={styles.balance} />
                ))
              )}
            </View>
          );
        })}

        <Text style={styles.sectionTitle}>{t('savings.together')}</Text>
        {togetherCurrencies.length === 0 ? (
          <Text style={styles.emptyText}>{t('savings.noneYet')}</Text>
        ) : (
          <View style={styles.card}>
            {togetherCurrencies.map((currency) => (
              <Money key={currency} value={summary.together[currency]} currency={currency} style={styles.balance} />
            ))}
          </View>
        )}

        <TouchableOpacity style={styles.addButton} onPress={() => navigation.navigate('SavingsForm')}>
          <Text style={styles.addButtonText}>{t('savings.addEntry')}</Text>
        </TouchableOpacity>

        {/* It said "All expenses" over a list of deposits and withdrawals. */}
        <Text style={styles.sectionTitle}>{t('savings.allEntries')}</Text>
        {entries.map((e) => (
          <TouchableOpacity
            key={e._id}
            style={[styles.entryRow, { borderLeftWidth: 4, borderLeftColor: personColor(e.owner?.name) }]}
            onLongPress={() => handleDelete(e._id)}
            onPress={() => navigation.navigate('SavingsForm', { entry: e })}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.entryTitle}>
                {e.direction === 'deposit' ? t('savings.deposit') : t('savings.withdrawal')}
              </Text>
              {e.description ? <Text style={styles.cardSubtext}>{e.description}</Text> : null}
              <PersonTag name={e.owner?.name} />
            </View>
            <Money
              value={e.amount}
              currency={e.currency}
              prefix={e.direction === 'withdrawal' ? '-' : '+'}
              style={[styles.entryAmount, e.direction === 'withdrawal' && { color: theme.danger }]}
            />
          </TouchableOpacity>
        ))}
        <Text style={styles.hint}>{t('expenseStats.hint')}</Text>
      </ScrollView>
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    heading: { fontSize: 20, fontWeight: '700', color: theme.text, marginBottom: 8 },
    sectionTitle: { fontSize: 16, fontWeight: '700', marginTop: 12, marginBottom: 8, color: theme.text },
    card: { backgroundColor: theme.surface, borderRadius: 12, padding: 16, marginBottom: 8 },
    cardTitle: { fontSize: 15, fontWeight: '600', marginBottom: 4, color: theme.text },
    balance: { fontSize: 20, fontWeight: '700', color: theme.text },
    cardSubtext: { fontSize: 13, color: theme.textSecondary, marginTop: 2 },
    emptyText: { color: theme.textSecondary, marginBottom: 8 },
    addButton: {
      backgroundColor: theme.primary,
      borderRadius: 10,
      padding: 16,
      alignItems: 'center',
      marginVertical: 16,
    },
    addButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
    entryRow: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: 10,
      padding: 12,
      marginBottom: 8,
      alignItems: 'center',
    },
    entryTitle: { fontSize: 15, fontWeight: '600', color: theme.text },
    entryAmount: { fontSize: 16, fontWeight: '700', color: theme.success },
    hint: { fontSize: 12, color: theme.textSecondary, textAlign: 'center', marginVertical: 16 },
  });
}
