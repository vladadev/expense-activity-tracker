import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import DuoLoader from './duo/DuoLoader';
import { IS_DESIGN } from '../theme/variant';
import AddButton from './buttons/AddButton';
import EmptyState, { COMPACT_ACTION } from './EmptyState';

// "Nothing here yet" and "I could not find out" are different sentences, and
// showing the first when the second is true is the app telling the user their
// records are gone. This is the second sentence.
export default function LoadFailed({ onRetry }) {
  const { t } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [trying, setTrying] = useState(false);

  async function retry() {
    if (trying || !onRetry) return;
    setTrying(true);
    const started = Date.now();
    try {
      await onRetry();
    } finally {
      setTimeout(() => setTrying(false), Math.max(0, 900 - (Date.now() - started)));
    }
  }

  if (IS_DESIGN) {
    // The same card as an empty part, with the puzzled frog — and never the
    // same words as "empty", because the records are not gone.
    return (
      <EmptyState
        size="compact"
        pose="oops"
        title={t('offline.cannotLoad')}
        text={t('offline.cannotLoadShort')}
        style={styles.card}
        action={
          onRetry ? (
            trying ? (
              <View style={styles.trying}>
                <DuoLoader size={18} />
              </View>
            ) : (
              <AddButton label={t('offline.retry')} icon="refresh" filled onPress={retry} style={COMPACT_ACTION} />
            )
          ) : null
        }
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <Ionicons name="cloud-offline-outline" size={30} color={theme.textSecondary} />
      <Text style={styles.title}>{t('offline.cannotLoad')}</Text>
      <Text style={styles.body}>{t('offline.cannotLoadBody')}</Text>
      {onRetry && IS_DESIGN ? (
        <View style={{ marginTop: 8, height: 44, justifyContent: 'center' }}>
          {trying ? <DuoLoader size={18} /> : <AddButton label={t('offline.retry')} icon="refresh" onPress={retry} />}
        </View>
      ) : onRetry ? (
        <TouchableOpacity style={styles.button} onPress={retry} disabled={trying} activeOpacity={0.8}>
          {trying ? <DuoLoader size={18} /> : <Text style={styles.buttonText}>{t('offline.retry')}</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 32, gap: 10 },
    card: { marginVertical: 16 },
    trying: { height: 36, minWidth: 72, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 15, fontWeight: '700', color: theme.text, marginTop: 4 },
    body: { fontSize: 13, color: theme.textSecondary, textAlign: 'center', lineHeight: 19 },
    button: {
      marginTop: 8,
      minHeight: 42,
      minWidth: 120,
      paddingHorizontal: 20,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: { fontSize: 14, fontWeight: '700', color: theme.primary },
  });
}
