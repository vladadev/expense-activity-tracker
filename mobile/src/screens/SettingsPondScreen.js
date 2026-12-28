import { useCallback, useMemo, useState } from 'react';
import { Text, Pressable, ScrollView, Alert, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { cachedGet } from '../api/cachedGet';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useOfflineQueue } from '../context/OfflineQueueContext';
import { useCategories } from '../context/CategoriesContext';
import { useHouseholdPeople, usePersonColor } from '../context/PersonColorsContext';
import { CURRENCIES } from '../config/categories';
import Screen from '../components/Screen';
import SignOutSheet from '../components/unsent/SignOutSheet';
import MemberCard from '../components/settings/MemberCard';
import { Group, Row, MiniSegment } from '../components/settings/parts';
import { formatTime, formatShortDateTime } from '../i18n/dateFormat';
import { latestActivity, memberCard } from '../utils/activityFeed';
import { memberLine } from '../utils/memberNews';
import { localDayKey } from '../utils/notificationFeed';
import { stateLine } from '../utils/twoStep';
import { isErrorReportingEnabled, sendTestEvent } from '../utils/errorReporting';
import { checkForUpdateNow } from '../utils/useAppUpdates';
import { font, space } from '../theme/scale';

// Settings in the redesign: the member card on top, then what changes in place
// (theme, language, currency), then what opens a screen of its own.

const LANGUAGES = [
  { key: 'sr', label: 'Srpski' },
  { key: 'en', label: 'English' },
];

export default function SettingsPondScreen({ navigation }) {
  const { user, logout } = useAuth();
  const { t, language, setLanguage, currency, setCurrency } = useSettings();
  const { theme, themeName, setThemeName } = useTheme();
  const { active, activeId } = useHouseholds();
  const { expenseCategories, eventCategories } = useCategories();
  const people = useHouseholdPeople();
  const personColor = usePersonColor();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [household, setHousehold] = useState(null);
  const [latest, setLatest] = useState(null);
  const [devices, setDevices] = useState(null);
  const [twoStep, setTwoStep] = useState(null);
  const [checking, setChecking] = useState(false);
  const [testing, setTesting] = useState(false);
  const { pending, refused, unconfirmed } = useOfflineQueue();
  const unsent = pending.length + refused.length + unconfirmed.length;
  const [signingOut, setSigningOut] = useState(false);

  // Small reads, each allowed to fail on its own: without them the card has no
  // number, two rows no line under them and one row is missing, and nothing
  // else.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      cachedGet('/households/mine')
        .then((res) => !cancelled && setHousehold(res.data.household))
        .catch(() => {});
      cachedGet('/audit-log', { params: { limit: 20, members: 1 } })
        .then((res) => !cancelled && setLatest(latestActivity(res.data.logs)))
        .catch(() => {});
      cachedGet('/auth/sessions', { noHousehold: true })
        .then((res) => !cancelled && setDevices(res.data.sessions.length))
        .catch(() => {});
      cachedGet('/auth/two-step', { noHousehold: true })
        .then((res) => !cancelled && setTwoStep(res.data))
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [activeId])
  );

  const card = useMemo(() => memberCard(household, user?.id), [household, user]);
  const pair = useMemo(() => people.map((p) => ({ name: p.name, color: personColor(p.name) })), [people, personColor]);
  const alone = (household?.members?.length ?? active?.memberCount ?? 2) < 2;

  function latestLine() {
    if (!latest) return null;
    const when = new Date(latest.createdAt);
    const time = localDayKey(when) === localDayKey(new Date()) ? formatTime(when) : formatShortDateTime(when, language);
    if (latest.entityType === 'member') return [memberLine(latest, t).title, time].join(' · ');
    const kind = t(`notif.kind.${latest.entityType}.${latest.action}`);
    const known = !kind.startsWith('notif.');
    const me = user && String(latest.user?._id || latest.user) === String(user.id);
    return [me ? t('settings.you') : latest.userName, known ? kind : null, time].filter(Boolean).join(' · ');
  }

  async function handleCheckUpdate() {
    if (checking) return;
    setChecking(true);
    const result = await checkForUpdateNow();
    setChecking(false);
    if (result.state === 'ready') {
      Alert.alert(t('settings.checkUpdate'), t('settings.updateReady'));
      await Updates.reloadAsync();
      return;
    }
    Alert.alert(
      t('settings.checkUpdate'),
      result.state === 'current'
        ? t('settings.updateCurrent')
        : result.state === 'disabled'
          ? t('settings.updateDisabled')
          : t('settings.updateFailed', { reason: result.reason })
    );
  }

  // Long-press on the version line, not a button: a diagnostic, not a feature.
  async function handleDiagnostics() {
    if (testing) return;
    setTesting(true);
    const result = await sendTestEvent();
    setTesting(false);
    Alert.alert(
      t('settings.diagnostics'),
      result.ok
        ? t('settings.diagnosticsOk')
        : result.reason === 'disabled'
          ? t('settings.diagnosticsDisabled')
          : t('settings.diagnosticsFailed', { reason: result.reason })
    );
  }

  function handleLogout() {
    if (unsent > 0) {
      setSigningOut(true);
      return;
    }
    Alert.alert(t('settings.logoutConfirmTitle'), t('settings.logoutConfirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.logout'), style: 'destructive', onPress: logout },
    ]);
  }

  const twoStepLine = stateLine(twoStep, t, language);
  const categoryCount = (expenseCategories?.length || 0) + (eventCategories?.length || 0);
  const updateId = Updates.updateId ? Updates.updateId.slice(0, 8) : 'embedded';

  return (
    <Screen title={t('nav.settings')} showBack>
      <ScrollView contentContainerStyle={styles.content}>
        <MemberCard
          name={user?.name}
          email={user?.email}
          householdName={household?.name || active?.name || ''}
          people={pair}
          card={card}
          alone={alone}
          onHousehold={() => navigation.navigate('Household')}
          onInvite={() => navigation.navigate('Household')}
        />

        <Group label={t('settings.group.look')}>
          <Row
            icon={theme.isDark ? 'moon-outline' : 'sunny-outline'}
            title={t('settings.theme')}
            right={
              <MiniSegment
                value={themeName === 'pondDark' ? 'pondDark' : 'pondLight'}
                onChange={setThemeName}
                options={[
                  { key: 'pondLight', label: t('settings.themeLight'), icon: 'sunny-outline' },
                  { key: 'pondDark', label: t('settings.themeDark'), icon: 'moon-outline' },
                ]}
              />
            }
          />
          <Row icon="language-outline" title={t('settings.language')} right={<MiniSegment value={language} onChange={setLanguage} options={LANGUAGES} />} />
          <Row
            icon="cash-outline"
            title={t('settings.currencyShort')}
            right={<MiniSegment value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ key: c, label: c }))} />}
          />
        </Group>

        <Group label={t('settings.group.household')}>
          <Row icon="time-outline" title={t('nav.activityHistory')} sub={latestLine()} chevron onPress={() => navigation.navigate('ActivityLog')} />
          <Row
            icon="pricetags-outline"
            title={t('settings.categories')}
            value={categoryCount ? String(categoryCount) : null}
            chevron
            onPress={() => navigation.navigate('ManageCategories')}
          />
        </Group>

        <Group label={t('settings.group.account')}>
          <Row icon="key-outline" title={t('settings.password')} sub={t('settings.passwordSub')} chevron onPress={() => navigation.navigate('ChangePassword')} />
          <Row
            icon="phone-portrait-outline"
            title={t('devices.title')}
            sub={devices ? t('devices.count', { count: devices }) : null}
            chevron
            onPress={() => navigation.navigate('Devices')}
          />
          {twoStepLine ? (
            <Row icon="shield-checkmark-outline" title={t('twoStep.title')} sub={twoStepLine} chevron onPress={() => navigation.navigate('TwoStep')} />
          ) : null}
        </Group>

        <Pressable onPress={handleLogout} accessibilityRole="button" style={({ pressed }) => [styles.logout, pressed && { opacity: 0.6 }]}>
          <Text style={[styles.logoutText, { color: theme.danger }]}>{t('settings.logout')}</Text>
        </Pressable>

        {/* The app version only changes with a new APK; the update id is what
            says which bundle a phone is running. */}
        <Pressable onLongPress={handleDiagnostics} delayLongPress={800} style={styles.versionRow}>
          <Text style={[styles.version, { color: theme.textSecondary }]}>
            {t('settings.version', { version: Constants.expoConfig?.version || '?', id: updateId })}
            {'  ·  '}
            {isErrorReportingEnabled() ? t('settings.reportingOn') : t('settings.reportingOff')}
            {testing ? '  ·  …' : ''}
          </Text>
          <Text onPress={handleCheckUpdate} suppressHighlighting style={[styles.check, { color: theme.primary }]}>
            {checking ? t('settings.checking') : t('settings.checkUpdate')}
          </Text>
        </Pressable>
      </ScrollView>
      <SignOutSheet visible={signingOut} onClose={() => setSigningOut(false)} onSignOut={logout} onReview={() => navigation.navigate('Unsent')} />
    </Screen>
  );
}

function createStyles() {
  return StyleSheet.create({
    content: { paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.xl },
    logout: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: -2 },
    logoutText: { fontFamily: font.bodySemiBold, fontSize: 15 },
    versionRow: { alignItems: 'center', paddingTop: 2, paddingBottom: space.sm, gap: 2 },
    version: { fontFamily: font.body, fontSize: 11.5 },
    check: { fontFamily: font.bodySemiBold, fontSize: 12.5, paddingVertical: 8, paddingHorizontal: 12 },
  });
}
