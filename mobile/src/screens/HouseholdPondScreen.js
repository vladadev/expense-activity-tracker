import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, View, Text, Pressable, ScrollView, TextInput, Share, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { freshGet } from '../api/cachedGet';
import { dropMemory } from '../api/memoryCache';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useNotifications } from '../context/NotificationsContext';
import { usePersonColor } from '../context/PersonColorsContext';
import Screen from '../components/Screen';
import ListSkeleton from '../components/ListSkeleton';
import LoadFailed from '../components/LoadFailed';
import FormError from '../components/FormError';
import { useToast } from '../components/Toast';
import DecideButton, { DecideBar } from '../components/buttons/DecideButton';
import { Group, Row } from '../components/settings/parts';
import AskedCard from '../components/household/AskedCard';
import InviteTicket from '../components/household/InviteTicket';
import MemberSheet from '../components/household/MemberSheet';
import OwnerTag from '../components/household/OwnerTag';
import RequestCard from '../components/household/RequestCard';
import { Initial, tint } from '../components/money/parts';
import { cleanInviteCode, groupInviteCode, INVITE_LENGTH } from '../utils/authForm';
import { inviteState, isOwner, nextOwner, refusal } from '../utils/household';
import { font, space, type } from '../theme/scale';

// The household in the redesign: who is asking to come in, which one you are
// looking at, who is in it, the invite printed as a ticket, and leaving set
// apart at the bottom.

export default function HouseholdPondScreen({ route }) {
  const personColor = usePersonColor();
  const { t } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const {
    households, activeId, requests: asked, minted, switchTo, create, refresh,
    join: joinHousehold, leave: leaveHousehold, makeInvite, cancelInvite,
  } = useHouseholds();
  const { unreadCount } = useNotifications();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [household, setHousehold] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // The request being answered, and the member the owner has opened.
  const [answering, setAnswering] = useState(null);
  const [member, setMember] = useState(null);
  const scroll = useRef(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');

  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');

  const [showLeave, setShowLeave] = useState(false);
  const [leaveText, setLeaveText] = useState('');
  const [leaveError, setLeaveError] = useState('');

  // Always asked for, never the copy in memory: other people change this
  // screen, and a request to come in is what one opens it for. An answer that
  // comes after a later question is dropped.
  const asking = useRef(0);
  const lookedFor = useRef(null);
  const known = useRef(households);
  known.current = households;
  const load = useCallback(async () => {
    asking.current += 1;
    const turn = asking.current;
    try {
      const res = await freshGet('/households/mine');
      if (turn !== asking.current) return;
      setHousehold(res.data.household);
      setFailed(false);
      // Came from "X asks to come in", and nobody is waiting any more.
      if (lookedFor.current && !res.data.household.requests?.length) toast.info(t('household.requestGone'));
      lookedFor.current = null;
      // Somebody came or went by another member's hand: the count beside the
      // household's name, the colours and the filters are from before it.
      const { id, members } = res.data.household;
      const listed = known.current.find((h) => String(h.id) === String(id));
      if (listed?.memberCount != null && listed.memberCount !== members.length) {
        dropMemory();
        refresh();
      }
    } catch {
      if (turn === asking.current) setFailed(true);
    }
  }, [refresh, toast, t]);

  const askedParam = route?.params?.asked;
  useEffect(() => {
    if (!askedParam) return;
    lookedFor.current = askedParam;
    load();
  }, [askedParam, load]);

  // On opening, on coming back to the app, on moving to another household,
  // and when the bell says something has happened.
  useFocusEffect(
    useCallback(() => {
      load();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') load();
      });
      return () => sub.remove();
    }, [load, activeId, unreadCount])
  );

  const say = (err) => {
    const { key, params } = refusal(err);
    return t(key, params);
  };

  // The share sheet already offers "Copy" beside the messaging apps, and it
  // ships with React Native, so it works over an OTA update.
  const share = useCallback(
    async (code) => {
      try {
        await Share.share({ message: `${t('household.shareThisCode')}: ${groupInviteCode(code)}` });
      } catch {
        // Dismissed.
      }
    },
    [t]
  );

  // Opened from the first-steps card ("Pozovi partnera"): straight to sending
  // the code, made now if there is none. One that is out but was made on
  // another phone is left alone, since a new one would switch it off. Once
  // per visit.
  const inviteAsked = useRef(!!route?.params?.invite);
  useEffect(() => {
    if (!inviteAsked.current || !household) return;
    inviteAsked.current = false;
    const state = inviteState(household, minted);
    if (!household.canInvite || state.kind === 'hidden') return;
    (async () => {
      try {
        const code = state.kind === 'code' ? state.code : (await makeInvite()).code;
        load();
        await share(code);
      } catch (err) {
        const { key, params } = refusal(err);
        toast.error(t(key, params));
      }
    })();
  }, [household, minted, makeInvite, load, share, toast, t]);

  async function handleMakeCode() {
    setBusy(true);
    try {
      await makeInvite();
      await load();
    } catch (err) {
      toast.error(say(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelCode() {
    setBusy(true);
    try {
      await cancelInvite();
      toast.success(t('household.codeCancelled'));
      await load();
    } catch (err) {
      toast.error(say(err));
    } finally {
      setBusy(false);
    }
  }

  // Who is in the household is also in the colours, the filters and the count
  // beside its name.
  const peopleChanged = useCallback(
    // What was done is done; a read that fails after it is not its failure.
    () => Promise.all([load(), refresh(), refreshUser().catch(() => {})]),
    [load, refresh, refreshUser]
  );

  async function answer(request, what) {
    setAnswering(request.id);
    try {
      await client.post(`/households/requests/${request.id}/${what}`);
      toast.success(what === 'approve' ? t('household.newMember', { name: request.name }) : t('household.requestDeclined'));
      if (what === 'approve') await peopleChanged();
      else await load();
    } catch (err) {
      toast.error(say(err));
      // Another member may have answered first.
      if (err.response) await load();
    } finally {
      setAnswering(null);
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
    if (joinCode.length !== INVITE_LENGTH) {
      setJoinError(t('auth.inviteTooShort'));
      return;
    }
    setBusy(true);
    setJoinError('');
    try {
      await joinHousehold(joinCode);
      closeJoin();
      // The card that says what happens now is at the top.
      scroll.current?.scrollTo?.({ y: 0, animated: true });
    } catch (err) {
      setJoinError(say(err));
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
      await refreshUser().catch(() => {});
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
  const ownerHere = isOwner(household, user?.id);
  const heir = nextOwner(household, user?.id);
  // What is on screen until the household just switched to has been read.
  const settled = !activeId || String(household.id) === String(activeId);
  const invite = inviteState(household, minted);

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
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {settled &&
          (household.requests || []).map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              busy={answering === request.id}
              onApprove={() => answer(request, 'approve')}
              onDecline={() => answer(request, 'decline')}
            />
          ))}
        <AskedCard />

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
            sub={t('household.newSub')}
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

        <View pointerEvents={settled ? 'auto' : 'none'} style={!settled && { opacity: 0.45 }}>
          <Group label={`${t('household.members')} · ${household.members.length}`}>
            {household.members.map((m) => {
              const me = String(m._id) === String(user?.id);
              const canManage = ownerHere && !me;
              return (
                <Row
                  key={m._id}
                  lead={<Initial name={m.name} color={personColor(m.name)} size={36} />}
                  title={m.name}
                  sub={me ? `${t('household.you')} · ${m.email}` : m.email}
                  right={isOwner(household, m._id) ? <OwnerTag /> : null}
                  chevron={canManage}
                  onPress={canManage ? () => setMember(m) : undefined}
                  accessibilityLabel={m.name}
                />
              );
            })}
          </Group>

          {household.canInvite && (
            <>
              <Text style={[styles.label, { color: theme.textSecondary }]}>{t('household.invitePartner')}</Text>
              <InviteTicket
                name={household.name}
                state={invite}
                busy={busy}
                onMake={handleMakeCode}
                onShare={() => share(invite.code)}
                onCancel={handleCancelCode}
              />
            </>
          )}
        </View>

        {showJoin ? (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>{t('household.joinTitle')}</Text>
            <Text style={styles.formBody}>{t('household.joinBody')}</Text>
            <TextInput
              style={[styles.input, styles.codeInput, !!joinError && styles.inputError]}
              placeholder={t('household.codePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              value={groupInviteCode(joinCode)}
              onChangeText={(v) => {
                setJoinCode(cleanInviteCode(v));
                if (joinError) setJoinError('');
              }}
              autoCapitalize="characters"
              // The keyboard covers the button.
              returnKeyType="send"
              onSubmitEditing={handleJoin}
              autoCorrect={false}
              autoFocus
            />
            <FormError message={joinError} />
            <DecideBar style={styles.formBar}>
              <DecideButton label={t('common.cancel')} filled={false} onPress={closeJoin} />
              <DecideButton label={t('household.join')} grow={2} busy={busy} onPress={handleJoin} />
            </DecideBar>
          </View>
        ) : asked.some((r) => r.status === 'waiting') ? null : (
          <Pressable onPress={() => setShowJoin(true)} accessibilityRole="button" accessibilityLabel={t('household.enterCode')} style={styles.haveCode}>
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
                {heir ? <Text style={[styles.formBody, { color: theme.text }]}>{t('household.leaveOwner', { name: heir.name })}</Text> : null}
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
              <Pressable onPress={() => setShowLeave(true)} accessibilityRole="button" accessibilityLabel={t('household.leave')} style={({ pressed }) => [styles.leave, pressed && { opacity: 0.6 }]}>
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
      <MemberSheet member={member} household={household} onClose={() => setMember(null)} onChanged={peopleChanged} />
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
    codeInput: { fontFamily: font.monoMedium, fontSize: 20, letterSpacing: 3, textAlign: 'center' },
    inputError: { borderColor: theme.danger },

    haveCode: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
    haveCodeText: { ...type.secondary, fontSize: 13.5, color: theme.textSecondary, textAlign: 'center' },

    leaveZone: { borderTopWidth: 1, paddingTop: space.xs },
    leave: { minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
    leaveLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    leaveText: { fontFamily: font.bodySemiBold, fontSize: 14 },
    leaveSub: { fontFamily: font.body, fontSize: 12 },
  });
}
