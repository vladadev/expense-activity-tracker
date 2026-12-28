import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import client from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { cleanInviteCode, cleanResetCode, isBadCode, isStartAgain } from '../../utils/authForm';
import { refusal, slowDown } from '../../utils/household';
import { passwordRefused } from '../../utils/passwordRule';
import { BACKUP_LENGTH, fileName, groupBackupCode, offWhen } from '../../utils/twoStep';
import DecideButton from '../buttons/DecideButton';
import FormError from '../FormError';
import Points from '../Points';
import ResendLink from '../ResendLink';
import { DigitsField, Field, MARK, TextLink, WithBold } from './parts';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginTop: 2 },
  links: { alignItems: 'center', marginTop: 6 },
  points: { marginBottom: 8 },
});

// After a right password, when the account has a second step: the code from the
// app, or one of the ten, or neither. Four faces of the sign-in sheet, which
// keeps the header and the way back:
//
//   app      the six digits
//   backup   one of the ten codes
//   lost     a mailed code, which turns the second step off in three days
//   ending   when that will be
//
// `half` is { ticket, password?, email }: what the first step let through. The
// new password is there when the way in was a forgotten one; the server sets it
// only now. `onRestart(why)` goes back to the beginning with a reason.
export default function SecondStep({ half, face, onFace, busy, setBusy, onRestart }) {
  const { secondStep } = useAuth();
  const { t, language } = useSettings();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [problem, setProblem] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const [offAt, setOffAt] = useState(null);
  const inputRef = useRef(null);
  const sending = useRef(false);
  const reset = !!half.password;

  // Each face asks for another code.
  useEffect(() => {
    setCode('');
    setError('');
    setProblem('');
    if (face !== 'ending') setTimeout(() => inputRef.current?.focus(), 200);
  }, [face]);

  function change(value) {
    setCode(value);
    setError('');
    setProblem('');
  }

  // One attempt at a time, also when the last digit and the button both ask.
  // `wrong` is what a code that is not right is called on this face.
  async function attempt(send, wrong) {
    if (sending.current) return;
    sending.current = true;
    Keyboard.dismiss();
    setError('');
    setProblem('');
    setBusy(true);
    try {
      await send();
    } catch (err) {
      const wait = slowDown(err);
      if (isStartAgain(err)) onRestart(t(reset ? 'twoStep.startAgainReset' : 'twoStep.startAgain'));
      else if (err.response?.data?.code === 'NOT_ON') onRestart(t('twoStep.offAlready'));
      else if (wrong && (wait || isBadCode(err))) {
        setError(wait ? t(wait.key, wait.params) : wrong);
        inputRef.current?.focus();
      } else if (err.response?.status === 503) setProblem(t('auth.mailNotSetUp'));
      else {
        const { key, params } = refusal(err);
        setProblem(passwordRefused(err, t) || t(err.response && key === 'toast.saveFailed' ? 'login.failedMessage' : key, params));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const enter = (typed, wrong) => attempt(() => secondStep({ ticket: half.ticket, code: typed, password: half.password }), wrong);

  function enterDigits(typed) {
    if (typed.length !== 6) return setError(t('auth.codeNeeded'));
    return enter(typed, t('twoStep.badCode'));
  }

  function enterBackup() {
    if (code.length !== BACKUP_LENGTH) return setError(t('twoStep.backupNeeded'));
    return enter(code, t('twoStep.badBackup'));
  }

  const mailCode = () =>
    attempt(async () => {
      await client.post('/auth/second-step/lost', { ticket: half.ticket });
      setSentAt(Date.now());
      setCode('');
      onFace('lost');
    });

  function confirmLost() {
    if (code.length !== 6) return setError(t('auth.codeNeeded'));
    return attempt(async () => {
      const res = await client.post('/auth/second-step/lost/confirm', { ticket: half.ticket, code });
      setOffAt(res.data.offAt);
      onFace('ending', t('twoStep.ending', { when: offWhen(res.data.offAt, t, language, { hour: true }) }));
    }, t('auth.badCode'));
  }

  const button = (label, onPress) => (
    <View style={styles.row}>
      <DecideButton label={label} busy={busy} onPress={onPress} />
    </View>
  );
  const digits = (props) => <DigitsField inputRef={inputRef} value={code} error={error} {...props} />;

  if (face === 'app') {
    return (
      <>
        <WithBold text={t('twoStep.secondLead', { name: MARK })} bold="Pond Keep" />
        {digits({
          label: t('twoStep.appCode'),
          onChangeText: (v) => {
            const typed = cleanResetCode(v);
            const whole = typed.length === 6 && typed !== code;
            change(typed);
            if (whole) enterDigits(typed);
          },
        })}
        <FormError message={problem} />
        {button(t('twoStep.enter'), () => enterDigits(code))}
        <View style={styles.links}>
          <TextLink disabled={busy} onPress={() => onFace('backup')}>{t('twoStep.noPhone')}</TextLink>
        </View>
      </>
    );
  }

  if (face === 'backup') {
    return (
      <>
        <WithBold text={t('twoStep.backupLead', { name: MARK })} bold={fileName('', t)} />
        <Field
          icon="key-outline"
          code="letters"
          label={t('twoStep.backup')}
          inputRef={inputRef}
          value={groupBackupCode(code)}
          error={error}
          placeholder="XXXXX-XXXXX"
          autoCapitalize="characters"
          onChangeText={(v) => change(cleanInviteCode(v))}
          returnKeyType="done"
          onSubmitEditing={enterBackup}
        />
        <FormError message={problem} />
        {button(t('twoStep.enter'), enterBackup)}
        <View style={styles.links}>
          <TextLink disabled={busy} onPress={mailCode}>{t('twoStep.noCodes')}</TextLink>
        </View>
      </>
    );
  }

  if (face === 'lost') {
    return (
      <>
        <WithBold text={t('twoStep.lostLead', { days: MARK })} bold={t('twoStep.threeDays')} />
        <View style={styles.points}>
          <Points lines={[t('twoStep.lost1', { email: half.email }), t('twoStep.lost2'), t(reset ? 'twoStep.lost3reset' : 'twoStep.lost3')]} />
        </View>
        {digits({ label: t('auth.codeLabel'), onChangeText: (v) => change(cleanResetCode(v)) })}
        <FormError message={problem} />
        {button(t('twoStep.lostButton'), confirmLost)}
        <View style={styles.links}>
          <ResendLink sentAt={sentAt} disabled={busy} onPress={mailCode} />
        </View>
      </>
    );
  }

  return (
    <>
      <View style={styles.points}>
        <Points lines={offAt ? [t(reset ? 'twoStep.ending1reset' : 'twoStep.ending1'), t('twoStep.ending2'), t('twoStep.ending3')] : []} />
      </View>
      {button(t('twoStep.toSignIn'), () => onRestart())}
    </>
  );
}
