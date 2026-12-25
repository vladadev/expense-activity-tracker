import { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { PondPad } from '../EmptyState';
import { space, radius, type, HIT } from '../../theme/scale';

// In place of the month card while a household is new to the person looking:
// three steps (two for someone who joined by code), each opening the place
// that does it. Ticks come from the data, so the order does not matter.
//
// `waiting`: they came with a code and wait to be let in, so there is nobody
// for them to invite.
const STEPS = {
  income: { icon: 'arrow-down', color: '#E9B949', title: 'firstSteps.income', sub: 'firstSteps.incomeSub' },
  expense: { icon: 'card-outline', color: '#3DBE9B', title: 'firstSteps.expense', sub: 'firstSteps.expenseSub' },
  invite: { icon: 'people-outline', color: '#DB2777', title: 'firstSteps.invite', sub: 'firstSteps.inviteSub' },
};

export default function FirstStepsCard({ variant, done, householdName, waiting = false, onStep, onHide, already, onAlready }) {
  const { t } = useSettings();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const keys = variant === 'joined' || waiting ? ['income', 'expense'] : ['income', 'expense', 'invite'];
  const count = keys.filter((k) => done[k]).length;

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={styles.frog}>
            <PondPad pose="wave" height={48} frogSize={50} radius={12} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={2}>
              {variant === 'joined' ? t('firstSteps.welcome', { name: householdName || '' }) : t(waiting ? 'firstSteps.titleTwo' : 'firstSteps.title')}
            </Text>
            <Text style={styles.count}>{t('firstSteps.count', { done: count, total: keys.length })}</Text>
          </View>
          <Pressable onPress={onHide} hitSlop={12} accessibilityRole="button" style={styles.hide}>
            <Text style={styles.hideText}>{t('firstSteps.hide')}</Text>
          </Pressable>
        </View>
        <View style={styles.bar}>
          {keys.map((k, i) => (
            <View key={k} style={[styles.barPart, i < count && { backgroundColor: theme.primary }]} />
          ))}
        </View>
        {keys.map((k) => {
          const s = STEPS[k];
          const isDone = done[k];
          return (
            <Pressable
              key={k}
              onPress={() => onStep(k)}
              disabled={isDone}
              accessibilityRole="button"
              accessibilityState={{ disabled: isDone, checked: isDone }}
              style={({ pressed }) => [styles.step, pressed && { opacity: 0.7 }]}
            >
              {isDone ? (
                <View style={[styles.badge, styles.badgeDone]}>
                  <Ionicons name="checkmark" size={18} color={theme.isDark ? '#06201A' : '#FFFFFF'} />
                </View>
              ) : (
                <View style={[styles.badge, { backgroundColor: s.color + '22', borderColor: s.color + '66' }]}>
                  <Ionicons name={s.icon} size={17} color={s.color} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, isDone && styles.stepTitleDone]}>{t(s.title)}</Text>
                <Text style={styles.stepSub}>{t(s.sub)}</Text>
              </View>
              {!isDone && <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />}
            </Pressable>
          );
        })}
      </View>
      {variant === 'joined' && already > 0 && (
        <Pressable onPress={onAlready} accessibilityRole="button" style={({ pressed }) => [styles.already, pressed && { opacity: 0.7 }]}>
          <Ionicons name="receipt-outline" size={18} color={theme.primary} />
          <Text style={styles.alreadyText} numberOfLines={2}>
            {t('firstSteps.already', { count: already })}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { gap: space.md },
    card: {
      paddingHorizontal: space.lg - 4,
      paddingTop: space.md,
      paddingBottom: space.xs,
      backgroundColor: theme.surface,
      borderRadius: radius.card + 4,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      shadowColor: '#07382F',
      shadowOpacity: theme.isDark ? 0 : 0.16,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 10 },
      elevation: theme.isDark ? 0 : 6,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
    frog: { width: 56, height: 48 },
    title: { ...type.section, fontSize: 17, lineHeight: 22, color: theme.text },
    count: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    hide: { minHeight: HIT, justifyContent: 'center', paddingLeft: space.sm },
    hideText: { ...type.secondary, color: theme.textSecondary },
    bar: { flexDirection: 'row', gap: 5, marginTop: space.xs, marginBottom: space.sm },
    barPart: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.border },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: 60,
      paddingVertical: space.sm,
      borderTopWidth: 1,
      borderTopColor: theme.isDark ? '#212C27' : theme.border,
    },
    badge: { width: 34, height: 34, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    badgeDone: { borderRadius: 17, borderWidth: 0, backgroundColor: theme.primary },
    stepTitle: { ...type.bodyStrong, fontSize: 14.5, lineHeight: 20, color: theme.text },
    stepTitleDone: { color: theme.textSecondary, textDecorationLine: 'line-through' },
    stepSub: { ...type.secondary, fontSize: 12.5, lineHeight: 17, color: theme.textSecondary },
    already: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: HIT + 8,
      paddingHorizontal: space.md - 2,
      backgroundColor: theme.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: theme.border,
    },
    alreadyText: { ...type.bodyStrong, fontSize: 14, flex: 1, color: theme.text },
  });
}
