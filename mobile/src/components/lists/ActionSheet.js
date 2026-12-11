import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { Glyph } from '../category/CategoryTile';
import { font, space, HIT } from '../../theme/scale';
import Sheet from './Sheet';

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.md, paddingTop: 4 },
  title: { fontFamily: font.display, fontSize: 19, marginBottom: 10, marginLeft: 4 },
  card: { borderRadius: 16, overflow: 'hidden' },
  row: { minHeight: HIT + 4, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16 },
  label: { flex: 1, fontFamily: font.bodyMedium, fontSize: 15 },
  detail: { fontFamily: font.body, fontSize: 13 },
});

// A short menu from the bottom: a list's ⋯, a section's long press.
// Each action is a row with a drawing, a label and, where it helps, what it
// will touch ("6 stavki"). The destructive ones are red and come last.

export default function ActionSheet({ visible, title, actions, onPick, onClose }) {
  const { theme } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <View style={styles.body}>
          {!!title && (
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {title}
            </Text>
          )}
          <View style={[styles.card, { backgroundColor: theme.surface }]}>
            {actions.map((action, i) => {
              const color = action.destructive ? theme.danger : theme.text;
              return (
                <Pressable
                  key={action.key}
                  onPress={() => {
                    close();
                    onPick(action.key);
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                    pressed && { backgroundColor: theme.isDark ? '#1E2A25' : '#F0EEE7' },
                  ]}
                  accessibilityRole="button"
                >
                  {!!action.icon && <Glyph name={action.icon} size={20} color={action.destructive ? theme.danger : theme.textSecondary} />}
                  <Text style={[styles.label, { color }]} numberOfLines={1}>
                    {action.label}
                  </Text>
                  {!!action.detail && (
                    <Text style={[styles.detail, { color: theme.textSecondary }]} numberOfLines={1}>
                      {action.detail}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Sheet>
  );
}
