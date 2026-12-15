import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { tint } from '../money/parts';
import { font, type, tabular } from '../../theme/scale';

// The pieces settings and the household are built from: a labelled card of
// rows, a row that either changes something in place or opens a screen (the
// chevron says which), and a small segmented control for the in-place kind.

const styles = StyleSheet.create({
  label: { ...type.label, paddingHorizontal: 4, marginBottom: 7 },
  card: { borderRadius: 18, overflow: 'hidden', marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 14, paddingVertical: 8 },
  tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.body },
  sub: { fontFamily: font.body, fontSize: 12, lineHeight: 16, marginTop: 1 },
  value: { fontFamily: font.body, fontSize: 14, ...tabular },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 12, gap: 2 },
  segItem: { height: 32, paddingHorizontal: 10, borderRadius: 9, flexDirection: 'row', alignItems: 'center', gap: 5 },
  segText: { fontFamily: font.body, fontSize: 13 },
  segTextOn: { fontFamily: font.bodySemiBold },
});

export function Group({ label, right, children, style }) {
  const { theme } = useTheme();
  return (
    <View style={style}>
      {label ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
          {right}
        </View>
      ) : null}
      <View style={[styles.card, { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border }]}>
        {React.Children.toArray(children)
          .filter(Boolean)
          .map((child, i) => React.cloneElement(child, { divided: i > 0 }))}
      </View>
    </View>
  );
}

// `lead` replaces the icon tile (an avatar, a radio). `right` sits before the
// value; `chevron` says the row opens a screen.
export function Row({ icon, lead, title, sub, value, right, chevron = false, danger = false, onPress, onLongPress, divided, accessibilityLabel, accessibilityState }) {
  const { theme } = useTheme();
  const color = danger ? theme.danger : theme.primary;
  const body = (
    <>
      {lead ||
        (icon ? (
          <View style={[styles.tile, { backgroundColor: tint(color, theme.isDark ? 0.2 : 0.12) }]}>
            <Ionicons name={icon} size={18} color={color} />
          </View>
        ) : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, { color: danger ? theme.danger : theme.text }, danger && { fontFamily: font.bodySemiBold }]} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={[styles.sub, { color: theme.textSecondary }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {value != null ? (
        <Text style={[styles.value, { color: theme.textSecondary }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {chevron ? <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} /> : null}
    </>
  );
  const rowStyle = [styles.row, divided && { borderTopWidth: 1, borderTopColor: theme.isDark ? theme.border : theme.background }];
  if (!onPress && !onLongPress) return <View style={rowStyle}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [rowStyle, pressed && { backgroundColor: tint(theme.primary, theme.isDark ? 0.1 : 0.06) }]}
    >
      {body}
    </Pressable>
  );
}

// options: [{ key, label, icon? }]. Changes in place, so no chevron beside it.
export function MiniSegment({ options, value, onChange }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.seg, { backgroundColor: theme.isDark ? '#1A2420' : '#EEEAE0' }]}>
      {options.map((o) => {
        const on = o.key === value;
        const fg = on ? theme.primary : theme.textSecondary;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.segItem,
              on &&
                (theme.isDark
                  ? { backgroundColor: tint(theme.primary, 0.2), borderWidth: 1, borderColor: tint(theme.primary, 0.6) }
                  : { backgroundColor: '#FFFFFF', shadowColor: '#14201C', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 }),
            ]}
          >
            {o.icon ? <Ionicons name={o.icon} size={14} color={fg} /> : null}
            <Text style={[styles.segText, { color: on ? theme.primary : theme.text }, on && styles.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
