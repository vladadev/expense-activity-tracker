import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import FormError from '../FormError';
import { space, radius, type, tabular, HIT, font } from '../../theme/scale';
import { amountDisplay, cleanAmount } from '../../utils/amountInput';

// The figure the screen exists for, at the size it deserves.
//
// Adding an expense is one number and some choices about it, and the number
// used to sit in the same 16pt box as the note field underneath — the same
// weight given to the thing you came to type and the thing you probably will
// not. It is the one amount on the screen, so it is drawn like the one amount
// on the screen, and the currency stands beside it rather than taking a row
// and a set of pills of its own.
//
// What you see is drawn, not typed into. The figure, the decimals still to
// come and the currency are one piece of text, so they share one baseline:
// as a TextInput beside a Text they could not — Android gives an input no
// baseline, so the empty field's "0" sat at the top of the row, above the
// currency, out of line with everything else. The keyboard goes to an input
// kept out of sight under the figure; tapping the figure brings it back.
//
// It reads like a till: "1.569" then a faded ",00", so the amount always looks
// like money, and typing a comma or a point moves into the decimals.

const CARET_BLINK_MS = 530;

export default function AmountField({
  label,
  value,
  onChangeText,
  error,
  currency,
  currencies,
  onPickCurrency,
  // Inside something that is already the card — the receipt — the field
  // draws no card of its own, and its label is printed rather than written.
  plain = false,
  labelStyle,
  // What the field sits on, for the caret between blinks; the card by default.
  surface,
  // Inside a sheet that slides up, autoFocus fires before the sheet's window
  // can take the keyboard, and Android quietly drops it. Focus after this
  // many milliseconds instead.
  focusDelay = 0,
}) {
  const { theme } = useTheme();
  const { language } = useSettings();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const input = useRef(null);
  const [focused, setFocused] = useState(false);
  const [caretOn, setCaretOn] = useState(true);

  const { typed, ghost } = amountDisplay(value, language);
  const raw = cleanAmount(value);

  // Blinks only while it is the field being typed into.
  useEffect(() => {
    if (!focused) return undefined;
    setCaretOn(true);
    const id = setInterval(() => setCaretOn((on) => !on), CARET_BLINK_MS);
    return () => clearInterval(id);
  }, [focused, raw]);

  useEffect(() => {
    if (!focusDelay) return undefined;
    const id = setTimeout(() => input.current?.focus(), focusDelay);
    return () => clearTimeout(id);
  }, [focusDelay]);

  // Smaller as it grows, so a long amount stays on one line beside its
  // currency instead of wrapping under it.
  const length = typed.length + ghost.length;
  const size = length <= 8 ? 40 : length <= 11 ? 32 : 26;

  function focus() {
    const field = input.current;
    if (!field) return;
    // An input that still has focus after the keyboard was put away with the
    // back button does not bring it back on focus(); blur first.
    if (field.isFocused()) {
      field.blur();
      setTimeout(() => field.focus(), 60);
    } else {
      field.focus();
    }
  }

  return (
    <View style={plain ? styles.plainWrap : styles.wrap}>
      <View style={plain ? styles.plainCard : styles.card}>
        <Text style={[styles.label, labelStyle]}>{label}</Text>

        <Pressable
          onPress={focus}
          style={styles.figureRow}
          accessibilityRole="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={[styles.figure, { fontSize: size, lineHeight: size + 6 }]} numberOfLines={1}>
            <Text style={styles.typed}>{typed}</Text>
            {/* Only while typing; otherwise the figure and its decimals close
                up. Between blinks it takes the card's own colour, not
                'transparent': inside a Text, Android reads a transparent
                colour as no colour at all and the caret took the figure's. */}
            {focused && <Text style={[styles.caret, { color: caretOn ? theme.primary : surface || theme.surface }]}>|</Text>}
            <Text style={styles.ghost}>{ghost}</Text>
            <Text style={styles.currency}>{`  ${currency}`}</Text>
          </Text>
        </Pressable>

        <TextInput
          ref={input}
          style={styles.hiddenInput}
          value={raw}
          onChangeText={(text) => onChangeText(cleanAmount(text))}
          // Always at the end: the field is never edited in the middle, and an
          // amount opened for editing must take new digits after the old ones.
          selection={{ start: raw.length, end: raw.length }}
          keyboardType="decimal-pad"
          // The one field on the screen you certainly came to fill.
          autoFocus={!focusDelay}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          caretHidden
          contextMenuHidden
          accessibilityLabel={`${label}, ${currency}`}
        />

        <View style={[styles.rule, { backgroundColor: error ? theme.danger : focused ? theme.primary : theme.border }]} />

        {/* The other currencies, only when there are others. A row of pills
            offering one choice is a row that asks a question with no answer. */}
        {currencies && currencies.length > 1 && (
          <View style={styles.currencyRow}>
            {currencies.map((c) => {
              const on = c === currency;
              return (
                <Pressable
                  key={c}
                  onPress={() => onPickCurrency?.(c)}
                  style={[styles.currencyPill, on && styles.currencyPillOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.currencyPillText, on && styles.currencyPillTextOn]}>{c}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <FormError message={error} />
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { marginBottom: space.md + 2 },
    plainWrap: { paddingHorizontal: space.md, paddingBottom: space.md },
    plainCard: { alignItems: 'center' },
    card: {
      paddingVertical: space.lg,
      paddingHorizontal: space.md + 4,
      borderRadius: radius.card + 4,
      backgroundColor: theme.surface,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      alignItems: 'center',
    },
    label: { ...type.label, color: theme.textSecondary, marginBottom: space.sm + 2 },
    // Tall enough to tap without aiming, and the figure centred in it.
    figureRow: { alignSelf: 'stretch', minHeight: 56, alignItems: 'center', justifyContent: 'center' },
    figure: { ...type.hero, ...tabular, textAlign: 'center', color: theme.text, includeFontPadding: false },
    typed: { color: theme.text },
    // The text face's regular weight: a hairline, not the display face's bar.
    caret: { fontFamily: font.body },
    ghost: { color: theme.isDark ? 'rgba(255,255,255,0.22)' : 'rgba(20,32,28,0.22)' },
    currency: { fontFamily: font.display, fontSize: 19, color: theme.textSecondary },
    // Out of sight but focusable: Android will not open the keyboard for an
    // input that is not laid out at all.
    hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0, left: 0, top: 0 },
    rule: { height: 2, borderRadius: 1, width: 220, marginTop: space.sm + 2 },
    currencyRow: { flexDirection: 'row', gap: space.sm - 2, marginTop: space.md },
    currencyPill: {
      minHeight: HIT - 12,
      justifyContent: 'center',
      paddingHorizontal: space.sm + 4,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: theme.border,
    },
    currencyPillOn: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
    currencyPillText: { ...type.secondary, color: theme.textSecondary },
    currencyPillTextOn: { color: theme.primary, fontWeight: '700' },
  });
}
