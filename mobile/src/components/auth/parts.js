import { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import FieldLine from '../FieldLine';
import { font, type, HIT } from '../../theme/scale';

// What the screens about the account are built from: signing in, and turning
// the second step on.

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: { fontFamily: font.bodySemiBold, fontSize: 12.5, marginBottom: 6, marginLeft: 4 },
  under: { marginHorizontal: 4 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, borderRadius: 14, borderWidth: 1, paddingLeft: 14, paddingRight: 6 },
  input: { flex: 1, height: 52, fontFamily: font.body, fontSize: 15, paddingVertical: 0 },
  digits: { fontFamily: font.monoMedium, fontSize: 20, letterSpacing: 6 },
  letters: { fontFamily: font.monoMedium, fontSize: 18, letterSpacing: 2 },
  eye: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { ...type.body, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  linkHit: { minHeight: HIT, justifyContent: 'center', paddingHorizontal: 6 },
  link: { fontFamily: font.bodySemiBold, fontSize: 14 },
});

// `code` is 'digits' or 'letters', for what is copied character by character.
export function Field({ icon, label, error, below, secure, code, inputRef, right, style, ...input }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text> : null}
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
          style={[styles.input, code && styles[code], { color: theme.text }]}
          placeholderTextColor={theme.textSecondary}
          secureTextEntry={secure && !shown}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...input}
        />
        {right}
        {secure && (
          <Pressable
            onPress={() => setShown((s) => !s)}
            hitSlop={12}
            style={styles.eye}
            accessibilityRole="button"
            accessibilityLabel={t(shown ? 'password.hideOne' : 'password.showOne')}
          >
            <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={theme.textSecondary} />
          </Pressable>
        )}
      </View>
      <View style={styles.under}>{error ? <FieldLine text={error} tone="danger" /> : below}</View>
    </View>
  );
}

// Six digits. No maxLength: it would cut a pasted code before the spaces are
// taken out.
export function DigitsField(props) {
  return <Field icon="keypad-outline" code="digits" placeholder="000000" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" {...props} />;
}

// Stands in a sentence for the part to be written in bold, as in
// t('auth.codeSentTo', { email: MARK }).
export const MARK = '\n';

export function WithBold({ text, bold, style }) {
  const { theme } = useTheme();
  const [before, after] = text.split(MARK);
  return (
    <Text style={[styles.body, { color: theme.textSecondary }, style]}>
      {before}
      <Text style={{ color: theme.text, fontFamily: font.bodySemiBold }}>{bold}</Text>
      {after}
    </Text>
  );
}

export function TextLink({ children, onPress, disabled, align = 'center' }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      style={[styles.linkHit, { alignSelf: align === 'center' ? 'center' : 'flex-end' }]}
    >
      <Text style={[styles.link, { color: theme.primary }]}>{children}</Text>
    </Pressable>
  );
}
