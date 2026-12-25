import { View, Text, StyleSheet } from 'react-native';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { usePersonColor } from '../../context/PersonColorsContext';
import { askedAt } from '../../utils/household';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import TextButton from '../buttons/TextButton';
import { Initial } from '../money/parts';
import { button, font, type } from '../../theme/scale';

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1.5, padding: 14, marginBottom: 14 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...type.bodyStrong, fontSize: 16, lineHeight: 21 },
  email: { fontFamily: font.body, fontSize: 14, lineHeight: 19 },
  when: { fontFamily: font.body, fontSize: 12.5, lineHeight: 17 },
  text: { ...type.secondary, fontSize: 13, lineHeight: 19, marginTop: 8, marginBottom: 10 },
  bar: { alignItems: 'center' },
});

// Somebody at the door. Anybody can type any name, so the email stands under
// it at the same size, and what is being given away is said before the button.
export default function RequestCard({ request, busy, onApprove, onDecline }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const personColor = usePersonColor();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.primary }]}>
      <View style={styles.who}>
        <Initial name={request.name} color={personColor(request.name)} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.name, { color: theme.text }]}>{t('household.wantsIn', { name: request.name })}</Text>
          <Text style={[styles.email, { color: theme.text }]} selectable>
            {request.email}
          </Text>
          <Text style={[styles.when, { color: theme.textSecondary }]}>{askedAt(request.createdAt, t, language)}</Text>
        </View>
      </View>
      <Text style={[styles.text, { color: theme.textSecondary }]}>{t('household.wantsInBody')}</Text>
      <DecideBar style={styles.bar}>
        <TextButton
          label={t('household.decline')}
          danger
          disabled={busy}
          onPress={onDecline}
          accessibilityLabel={`${t('household.decline')}: ${request.name}`}
          style={{ minHeight: button.decide.height }}
        />
        <DecideButton label={t('household.approve')} icon="check" busy={busy} onPress={onApprove} accessibilityLabel={`${t('household.approve')}: ${request.name}`} />
      </DecideBar>
    </View>
  );
}
