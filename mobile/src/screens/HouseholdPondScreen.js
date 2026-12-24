import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, Share, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useHouseholds } from '../context/HouseholdContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import ListSkeleton from '../components/ListSkeleton';
import LoadFailed from '../components/LoadFailed';
import FormError from '../components/FormError';
import { useToast } from '../components/Toast';
import AddButton from '../components/buttons/AddButton';
import DecideButton, { DecideBar } from '../components/buttons/DecideButton';
import { Group, Row } from '../components/settings/parts';
import { Perforation, paperColor } from '../components/receipt/Receipt';
import { Initial, tint } from '../components/money/parts';
import { font, space, type } from '../theme/scale';

// The household in the redesign: which one you are looking at, who is in it,
// the invite printed as a ticket, and leaving set apart at the bottom.

export default function HouseholdPondScreen({ route }) {
  const personColor = usePersonColor();
  const { t } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const { households, activeId, switchTo, join: joinHousehold, leave: leaveHousehold, create } = useHouseholds();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [household, setHousehold] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');

  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');

  const [showLeave, setShowLeave] = useState(false);
  const [leaveText, setLeaveText] = useState('');
  const [leaveError, setLeaveError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await cachedGet('/households/mine');
      setHousehold(res.data.household);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Opened from the first-steps card ("Pozovi partnera"): make a code if
  // there is no live one, then go straight to sending it. Once per visit.
  const inviteAsked = useRef(!!route?.params?.invite);
  useEffect(() => {
    if (!inviteAsked.current || !household) return;
    inviteAsked.current = false;
    (async () => {
      let code = household.inviteCode;
      const live = code && household.inviteCodeExpiresAt && new Date(household.inviteCodeExpiresAt) > new Date();
      try {
        if (!live) {
          await client.post('/households/invite');
          const res = await cachedGet('/households/mine');
          setHousehold(res.data.household);
          code = res.data.household.inviteCode;
        }
        if (code) await Share.share({ message: `${t('household.shareThisCode')}: ${code}` });
      } catch {
        // Dismissed, or the code could not be made: the screen shows why.
      }
    })();
  }, [household, t]);

  async function generateCode() {
    setBusy(true);
    try {
      await client.post('/households/invite');
      toast.success(t('toast.inviteCreated'));
      await load();
    } catch (err) {
      toast.error(err.response?.data?.error || t('toast.saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  // The share sheet already offers "Copy" beside the messaging apps, and it
  // ships with React Native, so it works over an OTA update.
  async function shareCode() {
    try {
      await Share.share({ message: `${t('household.shareThisCode')}: ${household.inviteCode}` });
    } catch {
      // Dismissed.
    }
  }

  async function handleSwitch(target) {
    if (String(target.id) === String(activeId)) return;
    await switchTo(target.id);
    await load();
    toast.success(t('household.switched', { name: target.name }));
  }

  async function handleCreate() {
    if (!newName.trim()) {
      setCreateError(t('household.nameRequired'));
      return;
    }
    setBusy(true);
    setCreateError('');
    try {
      const created = await create(newName.trim());
      closeCreate();
      await load();
      toast.success(t('household.created', { name: created.name }));
    } catch (err) {
      setCreateError(err.response?.data?.error || t('toast.saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin() {
    if (!joinCode.trim()) {
      setJoinError(t('household.codeRequired'));
      return;
    }
    setBusy(true);
    setJoinError('');
    try {
      const joined = await joinHousehold(joinCode.trim());
      await refreshUser();
      closeJoin();
      await load();
      toast.success(t('household.joined', { name: joined.name }));
    } catch (err) {
      setJoinError(err.response?.data?.error || t('wishlist.saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    if (leaveText.trim() !== household.name) {
      setLeaveError(t('household.leaveConfirmMismatch'));
      return;
    }
    setBusy(true);
    setLeaveError('');
    try {
      await leaveHousehold(leaveText.trim());
      toast.success(t('toast.householdLeft'));
      await refreshUser();
      closeLeave();
      await load();
    } catch (err) {
      setLeaveError(err.response?.data?.error || (err.response ? t('household.leaveFailed') : t('toast.needsConnection')));
    } finally {
      setBusy(false);
    }
  }

  function closeCreate() {
    setShowCreate(false);
    setNewName('');
    setCreateError('');
  }
  function closeJoin() {
    setShowJoin(false);
    setJoinCode('');
    setJoinError('');
  }
  function closeLeave() {
    setShowLeave(false);
    setLeaveText('');
    setLeaveError('');
  }

  if (!household) {
    return (
      <Screen title={t('household.title')} showBack>
        {failed ? <LoadFailed onRetry={load} /> : <ListSkeleton cards={2} rows={2} />}
      </Screen>
    );
  }

  const isAlone = household.members.length < 2;
  const hoursLeft = household.inviteCodeExpiresAt
    ? Math.max(0, Math.round((new Date(household.inviteCodeExpiresAt) - Date.now()) / 3600000))
    : 0;
  const code = household.inviteCode ? `${household.inviteCode.slice(0, 3)} ${household.inviteCode.slice(3)}` : null;
  const paper = paperColor(theme);

  const houseTile = (on) => (
    <View style={[styles.tile, { backgroundColor: on ? tint(theme.primary, theme.isDark ? 0.2 : 0.12) : theme.isDark ? '#26312C' : '#EFEAE0' }]}>
      <Ionicons name={on ? 'home' : 'home-outline'} size={17} color={on ? theme.primary : theme.textSecondary} />
    </View>
  );
  const radio = (on) => (
    <View style={[styles.radio, { borderColor: on ? theme.primary : theme.border }]}>{on ? <View style={[styles.radioDot, { backgroundColor: theme.primary }]} /> : null}</View>
  );

  return (
    <Screen title={t('household.title')} showBack>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Group label={t('household.yours')}>
          {households.map((h) => {
            const on = String(h.id) === String(activeId);
            const count = t('household.memberCount', { count: h.memberCount ?? 1 });
            return (
              <Row
                key={h.id}
                lead={houseTile(on)}
                title={h.name}
                sub={on ? `${count} · ${t('household.open')}` : count}
                right={radio(on)}
                onPress={() => handleSwitch(h)}
                accessibilityState={{ selected: on }}
              />
            );
          })}
          <Row
            lead={
              <View style={[styles.tile, styles.dashed, { borderColor: tint(theme.primary, 0.55) }]}>
                <Ionicons name="add" size={19} color={theme.primary} />
              </View>
            }
            title={<Text style={{ color: theme.primary, fontFamily: font.bodySemiBold }}>{t('household.createTitleShort')}</Text>}
            onPress={() => setShowCreate(true)}
          />
        </Group>

        {showCreate && (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>{t('household.createTitle')}</Text>
            <Text style={styles.formBody}>{t('household.createBody')}</Text>
            <TextInput
              style={[styles.input, !!createError && styles.inputError]}
              placeholder={t('household.namePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              value={newName}
              onChangeText={(v) => {
                setNewName(v);
                if (createError) setCreateError('');
              }}
              autoCorrect={false}
              autoFocus
            />
            <FormError message={createError} />
            <DecideBar style={styles.formBar}>
              <DecideButton label={t('common.cancel')} filled={false} onPress={closeCreate} />
              <DecideButton label={t('common.save')} grow={2} busy={busy} onPress={handleCreate} />
            </DecideBar>
          </View>
        )}

        <Group label={`${t('household.members')} · ${household.members.length}`}>
          {household.members.map((m) => {
            const me = String(m._id) === String(user?.id);
            return (
              <Row
                key={m._id}
                lead={<Initial name={m.name} color={personColor(m.name)} size={36} />}
                title={m.name}
                sub={me ? `${t('household.you')} · ${m.email}` : m.email}
              />
            );
          })}
        </Group>

        {household.canInvite && (
          <>
            <Text style={[styles.label, { color: theme.textSecondary }]}>{t('household.invitePartner')}</Text>
            <View
              style={[
                styles.ticket,
                { backgroundColor: paper },
                theme.isDark
                  ? { borderWidth: 1, borderColor: theme.border }
                  : { shadowColor: '#14201C', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
              ]}
            >
              <View style={styles.ticketHead}>
                <Text style={[styles.mono, { color: theme.textSecondary }]} numberOfLines={1}>
                  {t('household.ticket', { name: household.name.toUpperCase() })}
                </Text>
                {code ? <Text style={[styles.mono, { color: theme.textSecondary }]}>{t('household.validFor', { hours: hoursLeft })}</Text> : null}
              </View>
              {code ? (
                <>
                  <Text style={[styles.code, { color: theme.text }]} selectable accessibilityLabel={household.inviteCode}>
                    {code}
                  </Text>
                  <Text style={styles.ticketHint}>{t('household.ticketHint')}</Text>
                </>
              ) : (
                <Text style={[styles.ticketHint, { marginTop: space.sm, textAlign: 'left' }]}>{t('household.ticketEmpty')}</Text>
              )}
              <Perforation />
              <View style={styles.ticketFoot}>
                {code ? (
                  <AddButton label={t('household.share')} icon="share" filled onPress={shareCode} />
                ) : (
                  <AddButton label={t('household.generateCode')} icon="key" filled disabled={busy} onPress={generateCode} />
                )}
              </View>
            </View>
          </>
        )}

        {showJoin ? (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>{t('household.joinTitle')}</Text>
            <Text style={styles.formBody}>{t('household.joinBody')}</Text>
            <TextInput
              style={[styles.input, styles.codeInput, !!joinError && styles.inputError]}
              placeholder={t('household.codePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              value={joinCode}
              onChangeText={(v) => {
                setJoinCode(v.replace(/\s/g, '').toUpperCase());
                if (joinError) setJoinError('');
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              autoFocus
            />
            <FormError message={joinError} />
            <DecideBar style={styles.formBar}>
              <DecideButton label={t('common.cancel')} filled={false} onPress={closeJoin} />
              <DecideButton label={t('household.join')} grow={2} busy={busy} onPress={handleJoin} />
            </DecideBar>
          </View>
        ) : (
          <Pressable onPress={() => setShowJoin(true)} accessibilityRole="button" style={styles.haveCode}>
            <Text style={styles.haveCodeText}>
              {t('household.haveCode')} <Text style={{ color: theme.primary, fontFamily: font.bodySemiBold }}>{t('household.enterIt')}</Text>
            </Text>
          </Pressable>
        )}

        {!isAlone && (
          <View style={[styles.leaveZone, { borderTopColor: theme.border }]}>
            {showLeave ? (
              <View style={[styles.formCard, { borderWidth: 1, borderColor: tint(theme.danger, 0.4), marginTop: space.sm }]}>
                <Text style={[styles.formTitle, { color: theme.danger }]}>{t('household.leaveTitle')}</Text>
                <Text style={styles.formBody}>{t('household.leaveBody')}</Text>
                <Text style={[styles.formBody, { color: theme.text }]}>{t('household.leaveConfirmPrompt', { name: household.name })}</Text>
                <TextInput
                  style={[styles.input, !!leaveError && styles.inputError]}
                  placeholder={household.name}
                  placeholderTextColor={theme.textSecondary}
                  value={leaveText}
                  onChangeText={(v) => {
                    setLeaveText(v);
                    if (leaveError) setLeaveError('');
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <FormError message={leaveError} />
                <DecideBar style={styles.formBar}>
                  <DecideButton label={t('common.cancel')} filled={false} onPress={closeLeave} />
                  <DecideButton label={t('household.leaveButton')} tone="danger" grow={2} busy={busy} onPress={handleLeave} />
                </DecideBar>
              </View>
            ) : (
              <Pressable onPress={() => setShowLeave(true)} accessibilityRole="button" style={({ pressed }) => [styles.leave, pressed && { opacity: 0.6 }]}>
                <View style={styles.leaveLine}>
                  <Ionicons name="log-out-outline" size={17} color={theme.danger} />
                  <Text style={[styles.leaveText, { color: theme.danger }]}>{t('household.leave')}</Text>
                </View>
                <Text style={[styles.leaveSub, { color: theme.textSecondary }]}>{t('household.leaveHint')}</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    content: { paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.xl },
    label: { ...type.label, paddingHorizontal: 4, marginBottom: 7 },
    tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    dashed: { borderWidth: 1.5, borderStyle: 'dashed' },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    radioDot: { width: 11, height: 11, borderRadius: 6 },

    formCard: { backgroundColor: theme.surface, borderRadius: 18, padding: space.md, marginBottom: 14, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border },
    formTitle: { ...type.section, color: theme.text, marginBottom: 4 },
    formBody: { ...type.secondary, color: theme.textSecondary, marginBottom: space.sm + 2 },
    formBar: { marginTop: space.sm + 2 },
    input: {
      height: 50,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: theme.border,
      paddingHorizontal: 14,
      fontFamily: font.body,
      fontSize: 15,
      color: theme.text,
      backgroundColor: theme.background,
    },
    codeInput: { fontFamily: font.monoMedium, fontSize: 20, letterSpacing: 6, textAlign: 'center' },
    inputError: { borderColor: theme.danger },

    ticket: { borderRadius: 18, overflow: 'hidden', marginBottom: 12 },
    ticketHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.md, paddingTop: 14 },
    mono: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3, flexShrink: 1 },
    code: { fontFamily: font.monoMedium, fontSize: 32, letterSpacing: 6, textAlign: 'center', marginTop: 12, marginBottom: 4 },
    ticketHint: { ...type.secondary, fontSize: 12.5, color: theme.textSecondary, textAlign: 'center', paddingHorizontal: space.md, marginBottom: 10 },
    ticketFoot: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: space.md, paddingTop: 4, paddingBottom: 14 },

    haveCode: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
    haveCodeText: { ...type.secondary, fontSize: 13.5, color: theme.textSecondary, textAlign: 'center' },

    leaveZone: { borderTopWidth: 1, paddingTop: space.xs },
    leave: { minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
    leaveLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    leaveText: { fontFamily: font.bodySemiBold, fontSize: 14 },
    leaveSub: { fontFamily: font.body, fontSize: 12 },
  });
}
