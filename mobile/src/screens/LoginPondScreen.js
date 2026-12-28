import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, Animated, BackHandler, Keyboard } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import FieldLine from '../components/FieldLine';
import FormError from '../components/FormError';
import PasswordLine from '../components/PasswordLine';
import ResendLink, { CODE_GAP_MS } from '../components/ResendLink';
import DecideButton from '../components/buttons/DecideButton';
import { PondPad } from '../components/EmptyState';
import { tint } from '../components/money/parts';
import { font, type, HIT } from '../theme/scale';
import { isEmail, cleanInviteCode, groupInviteCode, INVITE_LENGTH, cleanResetCode, isBadCode, signInFailure, signUpNotice } from '../utils/authForm';
import { passwordProblem, passwordRefused } from '../utils/passwordRule';
import { leaveNotice } from '../utils/pendingNotice';
import { refusedText } from '../utils/refused';

// The front door of the design build (docs/REDESIGN.md, "The login screen",
// direction C): first what the app is for, then the form as a sheet over it.
// Sign-in, sign-up (with a partner's invite code) and a forgotten password
// are three faces of one sheet, so the welcome stays put behind them. The last
// two each have a second step, for the code that was mailed.

const PROMISES = [
  { icon: 'wallet-outline', title: 'welcome.p1', sub: 'welcome.p1sub' },
  { icon: 'calendar-outline', title: 'welcome.p2', sub: 'welcome.p2sub' },
  { icon: 'list-outline', title: 'welcome.p3', sub: 'welcome.p3sub' },
];

function Field({ icon, label, error, below, secure, inputRef, styles, theme, right, ...input }) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View
        style={[
          styles.field,
          // By night the sheet is the raised surface, so a field sinks into it.
          { backgroundColor: theme.isDark ? theme.background : theme.surface, borderColor: theme.border },
          focused && { borderColor: theme.primary, borderWidth: 1.5 },
          !!error && { borderColor: theme.danger, borderWidth: 1.5 },
        ]}
      >
        <Ionicons name={icon} size={19} color={theme.textSecondary} />
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: theme.text }]}
          placeholderTextColor={theme.textSecondary}
          secureTextEntry={secure && !shown}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...input}
        />
        {right}
        {secure && (
          <Pressable onPress={() => setShown((s) => !s)} hitSlop={12} style={styles.eye} accessibilityRole="button">
            <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={theme.textSecondary} />
          </Pressable>
        )}
      </View>
      <View style={styles.under}>{error ? <FieldLine text={error} tone="danger" /> : below}</View>
    </View>
  );
}

// "We sent a code to …", with the address standing out: a mistyped one is why
// a code does not come.
function SentTo({ email, styles, theme }) {
  const { t } = useSettings();
  const [before, after] = t('auth.codeSentTo', { email: '\n' }).split('\n');
  return (
    <Text style={[styles.body, { color: theme.textSecondary }]}>
      {before}
      <Text style={{ color: theme.text, fontFamily: font.bodySemiBold }}>{email}</Text>
      {after}
    </Text>
  );
}

function TextLink({ children, onPress, styles, theme, align = 'center' }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={[styles.linkHit, { alignSelf: align === 'center' ? 'center' : 'flex-end' }]}>
      <Text style={[styles.link, { color: theme.primary }]}>{children}</Text>
    </Pressable>
  );
}

export default function LoginPondScreen() {
  const { login, startSignUp, finishSignUp, resetPassword, ended } = useAuth();
  const { t, language } = useSettings();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(), []);

  // null | 'login' | 'register' | 'forgot'
  const [sheet, setSheet] = useState(null);
  // Whether a code was mailed, and the sheet is waiting for it.
  const [awaitingCode, setAwaitingCode] = useState(false);
  const [codeSentAt, setCodeSentAt] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const inviteRef = useRef(null);
  const codeRef = useRef(null);
  const newPasswordRef = useRef(null);

  const rise = useRef(new Animated.Value(0)).current;

  function open(next, { withInvite = false } = {}) {
    setErrors({});
    if (next === 'register') setInviteOpen(withInvite || inviteOpen);
    setAwaitingCode(false);
    setSheet(next);
  }

  function close() {
    if (busy) return;
    setErrors({});
    setSheet(null);
  }

  // One step at a time, for the arrow and for the phone's own back button.
  function back() {
    if (!awaitingCode) return close();
    if (busy) return;
    setErrors({});
    setAwaitingCode(false);
  }
  function otherEmail() {
    back();
    setTimeout(() => emailRef.current?.focus(), 50);
  }
  const goBack = useRef(back);
  goBack.current = back;

  // Asked again within the minute, the server sends nothing and the code from
  // before is still good. So the minute runs from the one that was really sent.
  const sentAt = useRef({});
  function codeSent(about) {
    const key = `${about}:${email.trim().toLowerCase()}`;
    const now = Date.now();
    if (!(now - sentAt.current[key] < CODE_GAP_MS)) sentAt.current[key] = now;
    setCodeSentAt(sentAt.current[key]);
    setErrors({});
    setCode('');
    setAwaitingCode(true);
    setTimeout(() => codeRef.current?.focus(), 200);
  }

  useEffect(() => {
    if (!sheet) {
      rise.setValue(0);
      return undefined;
    }
    Animated.timing(rise, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    // The phone's back button is for the sheet rather than the app.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack.current();
      return true;
    });
    return () => sub.remove();
  }, [sheet]);

  // Signed out from elsewhere: open sign-in with the address filled in, and
  // say why rather than leave them guessing.
  useEffect(() => {
    if (!ended) return;
    if (ended.email) setEmail(ended.email);
    setSheet('login');
    setErrors({ form: t(ended.reason === 'password-changed' ? 'auth.passwordChangedElsewhere' : 'auth.signedOutHere') });
  }, [ended]);

  useEffect(() => {
    if (sheet === 'register' && inviteOpen && !invite) setTimeout(() => inviteRef.current?.focus(), 260);
  }, [sheet]);

  const clear = (field) => {
    if (errors[field] || errors.form) setErrors((p) => ({ ...p, [field]: undefined, form: undefined }));
  };

  // For the calls that end in the app being open: the keyboard would stay up
  // over it.
  function sending() {
    Keyboard.dismiss();
    setBusy(true);
  }

  async function submitLogin() {
    const next = {};
    if (!isEmail(email)) next.email = t('auth.emailRequired');
    if (!password) next.password = t('login.missingInfoMessage');
    setErrors(next);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    sending();
    try {
      await login(email.trim(), password);
    } catch (err) {
      setErrors({ form: signInFailure(err, t) });
      setBusy(false);
    }
  }

  // The details, which stay on this phone until the code is in as well.
  const details = () => ({ name: name.trim(), email: email.trim(), password, lang: language });

  // The password is the one thing the server can still turn down that was fine
  // here: only it knows which ones have leaked.
  function backToPassword(err) {
    const against = passwordRefused(err, t);
    if (!against) return false;
    setAwaitingCode(false);
    setErrors({ password: against });
    setTimeout(() => passwordRef.current?.focus(), 50);
    return true;
  }

  async function submitRegister() {
    const next = {};
    const problem = passwordProblem(password);
    if (!name.trim()) next.name = t('auth.nameRequired');
    if (!isEmail(email)) next.email = t('auth.emailRequired');
    if (problem) next.password = t(problem.key, problem.params);
    if (inviteOpen && invite && invite.length < INVITE_LENGTH) next.invite = t('auth.inviteTooShort');
    setErrors(next);
    if (next.invite) return inviteRef.current?.focus();
    if (next.name) return nameRef.current?.focus();
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    askForSignUpCode();
  }

  async function askForSignUpCode() {
    setBusy(true);
    try {
      await startSignUp(details());
      codeSent('sign-up');
    } catch (err) {
      if (!backToPassword(err)) setErrors({ form: notSent(err) });
    } finally {
      setBusy(false);
    }
  }

  // Why no code is on its way, in words.
  function notSent(err) {
    if (err.response?.status === 503) return t('auth.mailNotSetUp');
    return refusedText(err, t) || err.response?.data?.error || t('auth.sendFailed');
  }

  function wrongCode() {
    setErrors({ code: t('auth.badCode') });
    codeRef.current?.focus();
  }

  // Sent by the sixth digit, or by the button when that did not go through.
  const finishing = useRef(false);
  async function submitSignUpCode(typed) {
    if (finishing.current) return;
    if (typed.length !== 6) {
      setErrors({ code: t('auth.codeNeeded') });
      return codeRef.current?.focus();
    }
    finishing.current = true;
    sending();
    try {
      const inviteCode = inviteOpen && invite.length === INVITE_LENGTH ? invite : null;
      const notice = signUpNotice(await finishSignUp({ ...details(), code: typed, inviteCode }), t);
      if (notice) leaveNotice(...notice);
    } catch (err) {
      setBusy(false);
      if (isBadCode(err)) wrongCode();
      else if (!backToPassword(err)) {
        setErrors({ form: err.response?.status === 409 ? t('auth.emailTaken') : refusedText(err, t) || err.response?.data?.error || t('auth.registerFailed') });
      }
    } finally {
      finishing.current = false;
    }
  }

  async function sendCode() {
    if (!isEmail(email)) {
      setErrors({ email: t('auth.emailRequired') });
      return emailRef.current?.focus();
    }
    setBusy(true);
    try {
      await client.post('/auth/forgot-password', { email: email.trim(), lang: language });
      codeSent('reset');
    } catch (err) {
      setErrors({ form: notSent(err) });
    } finally {
      setBusy(false);
    }
  }

  async function submitReset() {
    const next = {};
    const problem = passwordProblem(newPassword);
    if (code.length !== 6) next.code = t('auth.codeNeeded');
    if (problem) next.newPassword = t(problem.key, problem.params);
    setErrors(next);
    if (next.code) return codeRef.current?.focus();
    if (next.newPassword) return newPasswordRef.current?.focus();
    sending();
    try {
      await resetPassword(email.trim(), code, newPassword);
    } catch (err) {
      const against = passwordRefused(err, t);
      if (isBadCode(err)) wrongCode();
      else if (against) setErrors({ newPassword: against });
      else setErrors({ form: refusedText(err, t) || err.response?.data?.error || t('login.failedMessage') });
      setBusy(false);
    }
  }

  const signingUp = sheet === 'register';
  // Which of the forms the sheet is showing.
  const face = !awaitingCode ? sheet : signingUp ? 'confirm' : 'reset';
  const title = {
    login: t('auth.tabLogin'),
    register: t('auth.tabRegister'),
    confirm: t('auth.confirmTitle'),
    forgot: t('auth.forgotTitle'),
    reset: t('auth.forgotTitle'),
  }[face];

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.welcome} keyboardShouldPersistTaps="handled">
          {/* On its lily pad, waving: the first thing anyone sees. */}
          <PondPad pose="wave" height={150} frogSize={124} radius={22} />
          <Text style={[styles.heroTitle, { color: theme.text }]}>{t('welcome.title')}</Text>
          <Text style={[styles.lead, { color: theme.textSecondary }]}>{t('welcome.lead')}</Text>
          <View style={{ marginTop: 22 }}>
            {PROMISES.map((p) => (
              <View key={p.title} style={styles.promise}>
                <View style={[styles.promiseIcon, { backgroundColor: tint(theme.primary, theme.isDark ? 0.16 : 0.12) }]}>
                  <Ionicons name={p.icon} size={20} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.promiseTitle, { color: theme.text }]}>{t(p.title)}</Text>
                  <Text style={[styles.promiseSub, { color: theme.textSecondary }]}>{t(p.sub)}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexGrow: 1, minHeight: 24 }} />
          <View style={styles.row}>
            <DecideButton label={t('welcome.create')} onPress={() => open('register')} />
          </View>
          <View style={[styles.row, { marginTop: 10 }]}>
            <DecideButton label={t('welcome.haveAccount')} filled={false} onPress={() => open('login')} />
          </View>
          <Pressable onPress={() => open('register', { withInvite: true })} hitSlop={8} style={[styles.linkHit, { alignSelf: 'center', marginTop: 10 }]}>
            <Text style={[styles.linkLead, { color: theme.textSecondary }]}>
              {t('welcome.invitePrompt')} <Text style={{ color: theme.primary, fontFamily: font.bodySemiBold }}>{t('welcome.inviteAction')}</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      {sheet && (
        <>
          <Pressable style={[styles.backdrop, theme.isDark && { backgroundColor: 'rgba(0,0,0,0.6)' }]} onPress={close} accessibilityLabel={t('auth.back')} />
          <Animated.View
            style={[
              styles.sheet,
              {
                top: insets.top + 56,
                backgroundColor: theme.isDark ? theme.surface : theme.background,
                transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }],
                opacity: rise,
              },
            ]}
          >
            <View style={[styles.grabber, { backgroundColor: theme.border }]} />
            <ScrollView
              contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 24 }]}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.sheetHead}>
                <Pressable
                  onPress={back}
                  hitSlop={8}
                  style={styles.backBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t('auth.back')}
                >
                  <Ionicons name="chevron-back" size={24} color={theme.text} />
                </Pressable>
                <Text style={[styles.sheetTitle, { color: theme.text }]}>{title}</Text>
              </View>

              {face === 'register' &&
                (inviteOpen ? (
                  <View style={[styles.invite, { backgroundColor: tint(theme.primary, theme.isDark ? 0.14 : 0.08), borderColor: tint(theme.primary, 0.45) }]}>
                    <Field
                      icon="ticket-outline"
                      label={t('auth.inviteLabel')}
                      inputRef={inviteRef}
                      styles={styles}
                      theme={theme}
                      error={errors.invite}
                      value={groupInviteCode(invite)}
                      placeholder={t('household.codePlaceholder')}
                      autoCapitalize="characters"
                      onChangeText={(v) => {
                        setInvite(cleanInviteCode(v));
                        clear('invite');
                      }}
                      returnKeyType="next"
                      onSubmitEditing={() => nameRef.current?.focus()}
                      right={
                        <Pressable onPress={() => { setInviteOpen(false); setInvite(''); clear('invite'); }} hitSlop={8}>
                          <Text style={[styles.remove, { color: theme.textSecondary }]}>{t('auth.inviteRemove')}</Text>
                        </Pressable>
                      }
                    />
                    <Text style={[styles.hint, { color: theme.textSecondary }]}>{t('auth.inviteHint')}</Text>
                  </View>
                ) : (
                  <Pressable onPress={() => { setInviteOpen(true); setTimeout(() => inviteRef.current?.focus(), 50); }} style={[styles.inviteAdd, { borderColor: tint(theme.primary, 0.45) }]}>
                    <Ionicons name="ticket-outline" size={19} color={theme.primary} />
                    <Text style={[styles.inviteAddText, { color: theme.primary }]}>{t('auth.inviteAdd')}</Text>
                  </Pressable>
                ))}

              {face === 'register' && (
                <Field
                  icon="person-outline"
                  label={t('auth.name')}
                  inputRef={nameRef}
                  styles={styles}
                  theme={theme}
                  error={errors.name}
                  value={name}
                  maxLength={60}
                  placeholder={t('auth.namePlaceholder')}
                  autoCapitalize="words"
                  onChangeText={(v) => { setName(v); clear('name'); }}
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                />
              )}

              {!awaitingCode && (
                <>
                  {face === 'forgot' && <Text style={[styles.body, { color: theme.textSecondary }]}>{t('auth.forgotBody')}</Text>}
                  <Field
                    icon="mail-outline"
                    label={t('login.email')}
                    inputRef={emailRef}
                    styles={styles}
                    theme={theme}
                    error={errors.email}
                    value={email}
                    placeholder={t('auth.emailPlaceholder')}
                    keyboardType="email-address"
                    autoFocus={sheet === 'login' || sheet === 'forgot'}
                    onChangeText={(v) => { setEmail(v); clear('email'); }}
                    returnKeyType={sheet === 'forgot' ? 'send' : 'next'}
                    onSubmitEditing={sheet === 'forgot' ? sendCode : () => passwordRef.current?.focus()}
                  />
                </>
              )}

              {(face === 'login' || face === 'register') && (
                <Field
                  icon="lock-closed-outline"
                  label={t('login.password')}
                  inputRef={passwordRef}
                  styles={styles}
                  theme={theme}
                  secure
                  error={errors.password}
                  value={password}
                  below={signingUp ? <PasswordLine password={password} /> : null}
                  placeholder={signingUp ? undefined : '••••••••'}
                  onChangeText={(v) => { setPassword(v); clear('password'); }}
                  returnKeyType="done"
                  onSubmitEditing={sheet === 'login' ? submitLogin : submitRegister}
                />
              )}

              {sheet === 'login' && (
                <TextLink onPress={() => open('forgot')} styles={styles} theme={theme} align="right">
                  {t('auth.forgot')}
                </TextLink>
              )}

              {awaitingCode && (
                <>
                  <SentTo email={email.trim()} styles={styles} theme={theme} />
                  <Field
                    icon="keypad-outline"
                    label={t('auth.codeLabel')}
                    inputRef={codeRef}
                    styles={styles}
                    theme={theme}
                    error={errors.code}
                    value={code}
                    placeholder="000000"
                    // No maxLength: it would cut a pasted code before the spaces are taken out.
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="sms-otp"
                    style={[styles.input, styles.codeInput, { color: theme.text }]}
                    onChangeText={(v) => {
                      const c = cleanResetCode(v);
                      setCode(c);
                      clear('code');
                      if (c.length !== 6 || c === code) return;
                      if (signingUp) submitSignUpCode(c);
                      else newPasswordRef.current?.focus();
                    }}
                  />
                </>
              )}

              {face === 'reset' && (
                <Field
                  icon="lock-closed-outline"
                  label={t('auth.newPassword')}
                  inputRef={newPasswordRef}
                  styles={styles}
                  theme={theme}
                  secure
                  error={errors.newPassword}
                  value={newPassword}
                  below={<PasswordLine password={newPassword} />}
                  onChangeText={(v) => { setNewPassword(v); clear('newPassword'); }}
                  returnKeyType="done"
                  onSubmitEditing={submitReset}
                />
              )}

              <FormError message={errors.form} style={{ marginTop: 4 }} />

              <View style={[styles.row, { marginTop: 14 }]}>
                {face === 'login' && (
                  <DecideButton busy={busy} onPress={submitLogin} label={busy ? t('login.loading') : t('login.button')} />
                )}
                {face === 'register' && (
                  <DecideButton busy={busy} onPress={submitRegister} label={busy ? t('auth.sending') : t('auth.continue')} />
                )}
                {face === 'confirm' && (
                  <DecideButton
                    busy={busy}
                    onPress={() => submitSignUpCode(code)}
                    label={busy ? t('auth.creating') : inviteOpen && invite ? t('auth.createAndEnter') : t('auth.createAccount')}
                  />
                )}
                {face === 'forgot' && (
                  <DecideButton busy={busy} onPress={sendCode} label={busy ? t('auth.sending') : t('auth.sendCode')} />
                )}
                {face === 'reset' && (
                  <DecideButton busy={busy} onPress={submitReset} label={busy ? t('auth.saving') : t('auth.saveAndEnter')} />
                )}
              </View>

              {sheet === 'login' && (
                <Pressable onPress={() => open('register')} hitSlop={8} style={[styles.linkHit, { alignSelf: 'center', marginTop: 10 }]}>
                  <Text style={[styles.linkLead, { color: theme.textSecondary }]}>
                    {t('auth.noAccount')} <Text style={{ color: theme.primary, fontFamily: font.bodySemiBold }}>{t('auth.tabRegister')}</Text>
                  </Text>
                </Pressable>
              )}
              {awaitingCode && (
                <View style={styles.twoLinks}>
                  <ResendLink sentAt={codeSentAt} disabled={busy} onPress={signingUp ? askForSignUpCode : sendCode} />
                  <TextLink onPress={otherEmail} styles={styles} theme={theme}>{t('auth.otherEmail')}</TextLink>
                </View>
              )}
              {face === 'confirm' && (
                <View style={[styles.note, { backgroundColor: tint(theme.primary, theme.isDark ? 0.14 : 0.08) }]}>
                  <Text style={[styles.noteText, { color: theme.text }]}>{t('auth.codeNote')}</Text>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </>
      )}
    </View>
  );
}

function createStyles() {
  return StyleSheet.create({
    root: { flex: 1 },
    welcome: { flexGrow: 1, paddingHorizontal: 26, paddingTop: 40, paddingBottom: 18 },
    heroTitle: { fontFamily: font.display, fontSize: 29, lineHeight: 34, textAlign: 'center', marginTop: 20 },
    lead: { ...type.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 8 },
    promise: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 9 },
    promiseIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    promiseTitle: { ...type.bodyStrong },
    promiseSub: { ...type.secondary },
    row: { flexDirection: 'row' },
    linkHit: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: 6 },
    linkLead: { ...type.body, fontSize: 14 },
    link: { fontFamily: font.bodySemiBold, fontSize: 14 },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(10,18,15,0.45)' },
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      overflow: 'hidden',
    },
    grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10 },
    sheetBody: { paddingHorizontal: 22, paddingTop: 6 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12, marginLeft: -10 },
    backBtn: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
    sheetTitle: { ...type.title, fontSize: 21 },
    label: { fontFamily: font.bodySemiBold, fontSize: 12.5, marginBottom: 6, marginLeft: 4 },
    under: { marginHorizontal: 4 },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      height: 54,
      borderRadius: 14,
      borderWidth: 1,
      paddingLeft: 14,
      paddingRight: 6,
    },
    input: { flex: 1, height: 52, fontFamily: font.body, fontSize: 15, paddingVertical: 0 },
    codeInput: { fontFamily: font.monoMedium, fontSize: 20, letterSpacing: 6 },
    eye: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    body: { ...type.body, fontSize: 14, lineHeight: 20, marginBottom: 12 },
    invite: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 16, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, marginBottom: 14 },
    hint: { ...type.secondary, marginTop: -4, marginLeft: 4 },
    remove: { fontFamily: font.bodySemiBold, fontSize: 13, paddingHorizontal: 8 },
    inviteAdd: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: HIT,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderRadius: 14,
      paddingHorizontal: 14,
      marginBottom: 14,
    },
    inviteAddText: { fontFamily: font.bodySemiBold, fontSize: 14 },
    note: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginTop: 14 },
    noteText: { ...type.secondary, fontSize: 13, lineHeight: 19 },
    twoLinks: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 18, marginTop: 6 },
  });
}
