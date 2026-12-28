import { StyleSheet } from 'react-native';
import { font, space } from '../../theme/scale';

// What the faces of the two-step screen have in common.
export const page = StyleSheet.create({
  content: { paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: space.xl },
  lead: { fontFamily: font.body, fontSize: 15, lineHeight: 22, marginHorizontal: 4, marginBottom: 14 },
  small: { fontFamily: font.body, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 12, marginHorizontal: 8 },
});
