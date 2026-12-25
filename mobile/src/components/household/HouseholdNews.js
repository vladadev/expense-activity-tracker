import { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useHouseholds } from '../../context/HouseholdContext';
import { useOfflineQueue } from '../../context/OfflineQueueContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { navigationRef } from '../../navigation/navigationRef';
import { useToast } from '../Toast';
import Sheet from '../lists/Sheet';
import DecideButton, { DecideBar } from '../buttons/DecideButton';
import { Glyph } from '../category/CategoryTile';
import { Group, Row } from '../settings/parts';
import { ToneTile } from '../unsent/parts';
import { tint } from '../money/parts';
import { amber } from './OwnerTag';
import { font } from '../../theme/scale';

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 6 },
  tile: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 12 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28, textAlign: 'center' },
  text: { fontFamily: font.body, fontSize: 14.5, lineHeight: 21, textAlign: 'center', marginTop: 7, marginBottom: 16 },
});

// Two things that happen to a person and not by them: being taken out of a
// household, and being let into one. HouseholdContext finds out; this says it,
// over whichever screen is open.
export default function HouseholdNews() {
  const { theme } = useTheme();
  const { t } = useSettings();
  const toast = useToast();
  const { lost, clearLost, approved, clearApproved, switchTo } = useHouseholds();
  const { pending, refused, unconfirmed } = useOfflineQueue();

  // Whatever is open belongs to the household that is gone, a half-filled
  // form included.
  useEffect(() => {
    if (lost && navigationRef.isReady()) navigationRef.resetRoot({ index: 0, routes: [{ name: 'Tabs' }] });
  }, [lost]);

  useEffect(() => {
    if (!approved) return;
    const { id, name } = approved;
    toast.added(t('household.approved', { name }), () => {
      switchTo(id);
      navigationRef.navigate('Tabs', { screen: 'Home' });
    });
    clearApproved();
  }, [approved, clearApproved, switchTo, t, toast]);

  if (!lost) return null;
  const unsent = [...pending, ...refused, ...unconfirmed].filter((e) => String(e.household) === lost.id).length;
  const color = amber(theme);

  return (
    <Sheet visible onClose={clearLost}>
      {(close) => (
        <View style={styles.body}>
          <View style={[styles.tile, { backgroundColor: tint(color, 0.16) }]}>
            <Glyph name="home" size={24} color={color} />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>{lost.name ? t('household.lost', { name: lost.name }) : t('household.lostUnnamed')}</Text>
          {lost.to ? <Text style={[styles.text, { color: theme.textSecondary }]}>{t('household.lostBody', { name: lost.to.name })}</Text> : null}
          {unsent > 0 ? (
            <Group>
              <Row
                lead={<ToneTile icon="cloudOff" tone="refused" />}
                title={t('household.lostUnsent', { count: unsent, name: lost.name || t('unsent.otherHousehold') })}
                sub={t('household.lostUnsentHere')}
              />
            </Group>
          ) : null}
          <DecideBar>
            <DecideButton label={t('household.ok')} onPress={close} />
          </DecideBar>
        </View>
      )}
    </Sheet>
  );
}
