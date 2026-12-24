import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useHouseholds } from '../../context/HouseholdContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import Sheet from '../lists/Sheet';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import { Group, Row } from '../settings/parts';
import { EntryLine, ToneTile } from './parts';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28 },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, marginTop: 7, marginBottom: 16 },
  card: { borderRadius: 18, overflow: 'hidden', marginBottom: 14 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 11, height: 11, borderRadius: 6 },
});

// An entry left by a version that did not note the household. The app does not
// guess; the open household is offered, being the likeliest.
export default function AssignSheet({ entry, onSend, onDiscard, onClose }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { households, activeId } = useHouseholds();
  const [picked, setPicked] = useState(null);
  const chosen = picked || (activeId ? String(activeId) : null);
  const several = households.length > 1;
  const card = { backgroundColor: theme.isDark ? theme.background : theme.surface };

  return (
    <Sheet visible={!!entry} onClose={onClose}>
      {(close) => (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body}>
          <Text style={[styles.title, { color: theme.text }]}>{t('unsent.assignTitle')}</Text>
          <Text style={[styles.text, { color: theme.textSecondary }]}>{t('unsent.assignBody')}</Text>
          <View style={[styles.card, card]}>
            <EntryLine entry={entry} tone="ask" />
          </View>
          {several && (
            <Group>
              {households.map((h) => {
                const on = String(h.id) === chosen;
                return (
                  <Row
                    key={h.id}
                    lead={<ToneTile icon="home" tone="wait" />}
                    title={h.name}
                    sub={h.memberCount ? t('unsent.members', { count: h.memberCount }) : null}
                    right={
                      <View style={[styles.radio, { borderColor: on ? theme.primary : theme.textSecondary }]}>
                        {on ? <View style={[styles.dot, { backgroundColor: theme.primary }]} /> : null}
                      </View>
                    }
                    onPress={() => setPicked(String(h.id))}
                    accessibilityLabel={h.name}
                    accessibilityState={{ selected: on }}
                  />
                );
              })}
            </Group>
          )}
          <DecideBar>
            <DecideButton label={t('unsent.discard')} tone="danger" filled={false} onPress={() => onDiscard(entry, close)} />
            <DecideButton
              label={t(several ? 'unsent.sendHere' : 'unsent.send')}
              grow={2}
              disabled={!chosen}
              onPress={() => {
                onSend(entry.id, chosen);
                close();
              }}
            />
          </DecideBar>
        </ScrollView>
      )}
    </Sheet>
  );
}
