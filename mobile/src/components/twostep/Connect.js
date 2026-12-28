import { useRef, useState } from 'react';
import { Keyboard, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import client from '../../api/client';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { cleanResetCode } from '../../utils/authForm';
import { groupKey } from '../../utils/twoStep';
import { DigitsField, TextLink } from '../auth/parts';
import DecideButton from '../buttons/DecideButton';
import { Glyph } from '../category/CategoryTile';
import FieldLine from '../FieldLine';
import FormError from '../FormError';
import { tint } from '../money/parts';
import { page } from './page';
import { whyNot } from './refused';
import { font, HIT } from '../../theme/scale';

const STORE = 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2';

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12, marginBottom: 20 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontFamily: font.display, fontSize: 15 },
  body: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.bodySemiBold, fontSize: 15, lineHeight: 22, marginTop: 3, marginBottom: 8 },
  row: { flexDirection: 'row' },
  noApp: { marginHorizontal: 4 },
  key: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, paddingLeft: 14, paddingVertical: 8, marginTop: 10 },
  keyHint: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17, marginBottom: 2 },
  keyText: { fontFamily: font.monoMedium, fontSize: 14.5, lineHeight: 21, letterSpacing: 0.5 },
  share: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
});

function Step({ number, title, children }) {
  const { theme } = useTheme();
  return (
    <View style={styles.step}>
      <View style={[styles.number, { backgroundColor: tint(theme.primary, theme.isDark ? 0.2 : 0.12) }]}>
        <Text style={[styles.numberText, { color: theme.primary }]}>{number}</Text>
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

// The key goes into the app for codes, and the first code it shows turns the
// second step on. A QR code would be no use: it is on the phone it would have
// to be scanned with. `onUnsure` looks whether it is on after all, and says
// true when it is: an answer can be lost after the server has turned it on.
export default function Connect({ setup, onCodes, onUnsure }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [noApp, setNoApp] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const sending = useRef(false);
  const grey = { color: theme.textSecondary };

  const openApp = () => Linking.openURL(setup.link).then(() => setNoApp(false), () => setNoApp(true));

  async function turnOn(typed) {
    if (sending.current) return;
    if (typed.length !== 6) {
      setErrors({ code: t('auth.codeNeeded') });
      inputRef.current?.focus();
      return;
    }
    sending.current = true;
    Keyboard.dismiss();
    setErrors({});
    setBusy(true);
    try {
      const res = await client.post('/auth/two-step/confirm', { code: typed });
      onCodes(res.data.codes);
      return;
    } catch (err) {
      const why = whyNot(err, t, { badCode: t('twoStep.badCode'), field: 'code' });
      if ((!err.response || why.code) && (await onUnsure())) return;
      setErrors(why);
      if (why.code) inputRef.current?.focus();
    } finally {
      sending.current = false;
    }
    setBusy(false);
  }

  return (
    <ScrollView contentContainerStyle={page.content} keyboardShouldPersistTaps="handled">
      <Step number="1" title={t('twoStep.connect1')}>
        <View style={styles.row}>
          <DecideButton label={t('twoStep.openApp')} icon="external" filled={false} onPress={openApp} />
        </View>
        {noApp ? (
          <View style={styles.noApp}>
            <FieldLine text={t('twoStep.noApp')} tone="danger" />
            <TextLink onPress={() => Linking.openURL(STORE).catch(() => {})}>{t('twoStep.getApp')}</TextLink>
          </View>
        ) : null}
        <View style={[styles.key, { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border }]}>
          <View style={styles.body}>
            <Text style={[styles.keyHint, grey]}>{t('twoStep.keyHint')}</Text>
            <Text selectable style={[styles.keyText, { color: theme.text }]}>
              {groupKey(setup.secret)}
            </Text>
          </View>
          <Pressable
            onPress={() => Share.share({ message: setup.secret }).catch(() => {})}
            accessibilityRole="button"
            accessibilityLabel={t('twoStep.shareKey')}
            style={({ pressed }) => [styles.share, pressed && { opacity: 0.5 }]}
          >
            <Glyph name="share" size={20} color={theme.primary} />
          </Pressable>
        </View>
      </Step>
      <Step number="2" title={t('twoStep.connect2')}>
        <DigitsField
          accessibilityLabel={t('twoStep.connect2')}
          inputRef={inputRef}
          value={code}
          error={errors.code}
          onChangeText={(v) => {
            const typed = cleanResetCode(v);
            const whole = typed.length === 6 && typed !== code;
            setCode(typed);
            setErrors({});
            if (whole) turnOn(typed);
          }}
        />
        <FormError message={errors.form} />
        <View style={styles.row}>
          <DecideButton label={t(busy ? 'twoStep.turningOn' : 'twoStep.turnOn')} busy={busy} onPress={() => turnOn(code)} />
        </View>
        <Text style={[page.small, grey]}>{t('twoStep.notYet')}</Text>
      </Step>
    </ScrollView>
  );
}
