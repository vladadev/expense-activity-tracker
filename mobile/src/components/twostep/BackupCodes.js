import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { codesText } from '../../utils/twoStep';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import { Glyph } from '../category/CategoryTile';
import { amber } from '../household/OwnerTag';
import { tint } from '../money/parts';
import { Dashes, paperColor } from '../receipt/Receipt';
import SaveFileSheet from './SaveFileSheet';
import { page } from './page';
import { font, HIT } from '../../theme/scale';

const styles = StyleSheet.create({
  ticket: { borderRadius: 18, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 16, marginBottom: 14 },
  day: { shadowColor: '#14201C', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  mono: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3 },
  codes: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  code: { width: '50%', fontFamily: font.monoMedium, fontSize: 15, lineHeight: 30, letterSpacing: 0.6, textAlign: 'center' },
  warning: { flexDirection: 'row', gap: 10, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11, marginTop: 12, marginBottom: 14 },
  warningText: { flex: 1, fontFamily: font.body, fontSize: 13.5, lineHeight: 19 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: HIT, paddingHorizontal: 4, marginBottom: 8 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tickText: { flex: 1, fontFamily: font.body, fontSize: 15 },
});

// The ten codes, on the only screen they are ever on. `fresh` when they took
// the place of older ones. Until they are said to be safe, going back asks.
export default function BackupCodes({ codes, fresh, navigation, onDone }) {
  const { theme } = useTheme();
  const { t, language } = useSettings();
  const { user } = useAuth();
  const [safe, setSafe] = useState(false);
  const [saving, setSaving] = useState(false);
  const text = codesText({ codes, email: user?.email || '', t, language });
  const warn = amber(theme);
  const grey = { color: theme.textSecondary };

  usePreventRemove(!safe, ({ data }) => {
    Alert.alert(t('twoStep.leaveTitle'), t('twoStep.leaveBody'), [
      { text: t('twoStep.leaveStay'), style: 'cancel' },
      { text: t('twoStep.leaveGo'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  return (
    <ScrollView contentContainerStyle={page.content}>
      <Text style={[page.lead, { color: theme.text }]}>{t(fresh ? 'twoStep.codesLeadNew' : 'twoStep.codesLead')}</Text>
      <View style={[styles.ticket, { backgroundColor: paperColor(theme) }, theme.isDark ? { borderWidth: 1, borderColor: theme.border } : styles.day]}>
        <View style={styles.head}>
          <Text style={[styles.mono, grey]}>{t('twoStep.ticket')}</Text>
          <Text style={[styles.mono, grey]}>POND KEEP</Text>
        </View>
        <Dashes />
        <View style={styles.codes}>
          {codes.map((code) => (
            <Text key={code} style={[styles.code, { color: theme.text }]}>
              {code}
            </Text>
          ))}
        </View>
      </View>
      <DecideBar>
        <DecideButton label={t('twoStep.saveFile')} icon="download" onPress={() => setSaving(true)} />
        <DecideButton label={t('twoStep.sendSelf')} icon="share" filled={false} onPress={() => Share.share({ message: text }).catch(() => {})} />
      </DecideBar>
      <View style={[styles.warning, { backgroundColor: theme.isDark ? tint(warn, 0.14) : '#FDF0D5' }]}>
        <Glyph name="alert" size={18} color={warn} />
        <Text style={[styles.warningText, { color: warn }]}>{t('twoStep.fileWarning')}</Text>
      </View>
      <Pressable
        onPress={() => setSafe((v) => !v)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: safe }}
        accessibilityLabel={t('twoStep.haveThem')}
        style={styles.tick}
      >
        <View style={[styles.box, safe ? { backgroundColor: theme.primary, borderColor: theme.primary } : { borderColor: theme.textSecondary }]}>
          {safe ? <Glyph name="check" size={16} color={theme.isDark ? '#06201A' : '#FFFFFF'} strokeWidth={2.6} /> : null}
        </View>
        <Text style={[styles.tickText, { color: theme.text }]}>{t('twoStep.haveThem')}</Text>
      </Pressable>
      <DecideBar>
        <DecideButton label={t('twoStep.done')} disabled={!safe} onPress={onDone} />
      </DecideBar>
      <SaveFileSheet visible={saving} text={text} onClose={() => setSaving(false)} />
    </ScrollView>
  );
}
