import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { qrPath } from '../../utils/qr';
import { TextLink } from '../auth/parts';
import { font } from '../../theme/scale';

// Four squares of white all round, without which a camera does not find it.
const EDGE = 4;
const SIDE = 212;

const styles = StyleSheet.create({
  ask: { marginTop: 14, marginBottom: 2 },
  text: { fontFamily: font.body, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  card: { alignItems: 'center', borderRadius: 14, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, marginTop: 10 },
  // White in both themes: light squares on a dark ground are read by few cameras.
  paper: { backgroundColor: '#FFFFFF', borderRadius: 10, overflow: 'hidden', marginBottom: 12 },
});

function Drawn({ link }) {
  const { size, path } = useMemo(() => qrPath(link), [link]);
  const box = size + 2 * EDGE;
  return (
    <Svg width={SIDE} height={SIDE} viewBox={`${-EDGE} ${-EDGE} ${box} ${box}`}>
      <Path d={path} fill="#14201C" />
    </Svg>
  );
}

// For whoever has the app for codes on another phone. The same phone cannot
// scan its own screen, so this waits to be asked for.
export default function ScanCode({ link }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const [shown, setShown] = useState(false);
  const grey = { color: theme.textSecondary };

  if (!shown) {
    return (
      <View style={styles.ask}>
        <Text style={[styles.text, grey]}>{t('twoStep.otherPhone')}</Text>
        <TextLink onPress={() => setShown(true)}>{t('twoStep.showQr')}</TextLink>
      </View>
    );
  }
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderWidth: theme.isDark ? 1 : 0, borderColor: theme.border }]}>
      <View accessible accessibilityRole="image" accessibilityLabel={t('twoStep.qr')} style={styles.paper}>
        <Drawn link={link} />
      </View>
      <Text style={[styles.text, grey]}>{t('twoStep.scanIt')}</Text>
      <TextLink onPress={() => setShown(false)}>{t('twoStep.hideQr')}</TextLink>
    </View>
  );
}
