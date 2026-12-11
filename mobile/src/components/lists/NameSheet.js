import { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { font, HIT } from '../../theme/scale';
import Sheet from './Sheet';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20 },
  title: { fontFamily: font.display, fontSize: 19, marginBottom: 12 },
  input: { height: 52, borderRadius: 14, paddingHorizontal: 14, fontFamily: font.bodyMedium, fontSize: 16, marginBottom: 14 },
  done: { height: HIT + 4, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: font.bodySemiBold, fontSize: 15.5, color: '#FFFFFF' },
});

// One name to type: a list renamed, a section made or renamed.

export default function NameSheet({ visible, title, initial = '', placeholder, action, onSave, onClose }) {
  const { theme } = useTheme();
  const [name, setName] = useState(initial);

  useEffect(() => {
    if (visible) setName(initial);
    // Only on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const clean = name.trim();
  const ok = clean.length > 0 && clean !== initial.trim();

  function save(close) {
    if (!ok) return;
    onSave(clean);
    close();
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <View style={styles.body}>
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            selectTextOnFocus
            maxLength={40}
            placeholder={placeholder}
            placeholderTextColor={theme.textSecondary}
            returnKeyType="done"
            onSubmitEditing={() => save(close)}
            style={[styles.input, { backgroundColor: theme.isDark ? theme.background : '#FFFFFF', color: theme.text }]}
            accessibilityLabel={title}
          />
          <Pressable
            onPress={() => save(close)}
            disabled={!ok}
            style={[styles.done, { backgroundColor: ok ? theme.primary : theme.isDark ? '#2A3A34' : '#BFD3CC' }]}
            accessibilityRole="button"
          >
            <Text style={styles.doneText}>{action}</Text>
          </Pressable>
        </View>
      )}
    </Sheet>
  );
}
