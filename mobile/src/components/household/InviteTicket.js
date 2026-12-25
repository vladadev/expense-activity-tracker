import { View, Text, StyleSheet } from 'react-native';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { groupInviteCode } from '../../utils/authForm';
import AddButton from '../buttons/AddButton';
import TextButton from '../buttons/TextButton';
import { Perforation, paperColor } from '../receipt/Receipt';
import { font, space, type } from '../../theme/scale';

const styles = StyleSheet.create({
  ticket: { borderRadius: 18, overflow: 'hidden', marginBottom: 12 },
  day: { shadowColor: '#14201C', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.md, paddingTop: 14 },
  mono: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3, flexShrink: 1 },
  code: { fontFamily: font.monoMedium, fontSize: 30, letterSpacing: 3, textAlign: 'center', marginTop: 12, marginBottom: 4 },
  title: { ...type.bodyStrong, paddingHorizontal: space.md, marginTop: 12 },
  text: { ...type.secondary, fontSize: 13, lineHeight: 19, paddingHorizontal: space.md, marginBottom: 6 },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingTop: 4, paddingBottom: 14 },
});

// The invitation, printed. Three faces: none yet; the code itself, on the
// phone that made it while the app stays open; and "there is one", everywhere
// else. `state` comes from inviteState().
export default function InviteTicket({ name, state, busy, onMake, onShare, onCancel }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const grey = { color: theme.textSecondary };
  return (
    <View style={[styles.ticket, { backgroundColor: paperColor(theme) }, theme.isDark ? { borderWidth: 1, borderColor: theme.border } : styles.day]}>
      <View style={styles.head}>
        <Text style={[styles.mono, grey]} numberOfLines={1}>
          {t('household.ticket', { name: name.toUpperCase() })}
        </Text>
        {state.kind === 'none' ? null : <Text style={[styles.mono, grey, { flexShrink: 0 }]}>{t('household.validFor', { hours: state.hours })}</Text>}
      </View>

      {state.kind === 'code' ? (
        <>
          <Text style={[styles.code, { color: theme.text }]} selectable numberOfLines={1} adjustsFontSizeToFit>
            {groupInviteCode(state.code)}
          </Text>
          <Text style={[styles.text, grey, { textAlign: 'center' }]}>{t('household.ticketHint')}</Text>
        </>
      ) : null}
      {state.kind === 'hidden' ? (
        <>
          <Text style={[styles.title, { color: theme.text }]}>{t('household.codeOut')}</Text>
          <Text style={[styles.text, grey]}>{t('household.codeOutBody')}</Text>
        </>
      ) : null}
      {state.kind === 'none' ? <Text style={[styles.text, grey, { marginTop: space.sm }]}>{t('household.ticketEmpty')}</Text> : null}

      <Perforation />
      <View style={styles.foot}>
        {state.kind === 'none' ? null : <TextButton label={t('household.cancelCode')} disabled={busy} onPress={onCancel} />}
        {state.kind === 'code' ? <AddButton label={t('household.share')} icon="share" filled onPress={onShare} /> : null}
        {state.kind === 'hidden' ? <AddButton label={t('household.newCode')} icon="key" disabled={busy} onPress={onMake} /> : null}
        {state.kind === 'none' ? <AddButton label={t('household.generateCode')} icon="key" filled disabled={busy} onPress={onMake} /> : null}
      </View>
    </View>
  );
}
