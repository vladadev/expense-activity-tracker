import { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import Frog from './pond/Frog';
import { space, type } from '../theme/scale';

// An empty screen that teaches: the sitting frog, one sentence saying what
// goes here, and the one thing that fills it. Only for "read, and really
// empty" — a failed read keeps LoadFailed, never this.
export default function EmptyState({ text, children, compact = false, style }) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const size = compact ? 52 : 76;
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact, style]}>
      <View style={[styles.frog, { width: size, height: size, borderRadius: size / 2 }]}>
        <Frog size={size - 4} still style={{ marginTop: size * 0.12 }} />
      </View>
      <Text style={[styles.text, compact && styles.textCompact]}>{text}</Text>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', paddingVertical: space.lg, paddingHorizontal: space.lg, gap: space.sm + 4 },
    wrapCompact: { paddingVertical: space.md, gap: space.sm },
    frog: { overflow: 'hidden', alignItems: 'center', backgroundColor: theme.isDark ? 'rgba(61,190,155,0.14)' : '#E3F1EC' },
    text: { ...type.body, color: theme.textSecondary, textAlign: 'center', maxWidth: 300 },
    textCompact: { ...type.secondary },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.xs },
  });
}
