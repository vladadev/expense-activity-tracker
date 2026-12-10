import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Polygon, Line } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { font, space } from '../../theme/scale';

// The expense form drawn as the slip a till hands you: torn off along the top,
// a printed heading, dashed rules, and a perforation with a notch bitten out
// of each side where the slip would tear.
//
// The tear and the dashes are drawn rather than bordered: Android draws a
// dashed border only when all four sides have one, and a dashed top edge on
// its own comes out solid.

const TOOTH = 11;
const DEPTH = 7;

const styles = StyleSheet.create({
  wrap: { marginBottom: space.md + 4 },
  paper: {
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 0,
    paddingTop: 6,
    paddingBottom: space.sm + 2,
  },
  title: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1.6, textAlign: 'center' },
  stamp: { fontFamily: font.mono, fontSize: 11, letterSpacing: 0.4, textAlign: 'center', marginTop: 2, opacity: 0.8 },
  headRule: { marginHorizontal: space.md, marginTop: space.sm + 4, marginBottom: space.md - 2 },
  caption: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1.2 },
});

export function paperColor(theme) {
  return theme.isDark ? theme.surface : '#FFFDF8';
}

function TornEdge({ width, color }) {
  const points = [`0,${DEPTH + 1}`];
  let x = 0;
  let up = true;
  while (x < width) {
    x = Math.min(width, x + TOOTH / 2);
    points.push(`${x},${up ? 1 : DEPTH + 1}`);
    up = !up;
  }
  points.push(`${width},${DEPTH + 2}`, `0,${DEPTH + 2}`);
  return (
    <Svg width={width} height={DEPTH + 2} style={{ marginBottom: -1 }}>
      <Polygon points={points.join(' ')} fill={color} />
    </Svg>
  );
}

export function Dashes({ color, style, dash = '5,4' }) {
  const { theme } = useTheme();
  return (
    <View style={[{ height: 2 }, style]}>
      <Svg width="100%" height={2}>
        <Line x1="0" y1="1" x2="100%" y2="1" stroke={color || theme.border} strokeWidth={1.5} strokeDasharray={dash} />
      </Svg>
    </View>
  );
}

// Where the slip would tear: the page colour bitten out of both sides.
export function Perforation() {
  const { theme } = useTheme();
  const notch = { position: 'absolute', top: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: theme.background };
  return (
    <View style={{ height: 22, justifyContent: 'center' }}>
      <View style={[notch, { left: -11 }]} />
      <View style={[notch, { right: -11 }]} />
      <Dashes style={{ marginHorizontal: 20 }} />
    </View>
  );
}

// A printed caption: small, spaced capitals in the receipt's own face.
export function ReceiptCaption({ children, style }) {
  const { theme } = useTheme();
  return <Text style={[styles.caption, { color: theme.textSecondary }, style]}>{children}</Text>;
}

export default function Receipt({ title, stamp, children }) {
  const { theme } = useTheme();
  const [width, setWidth] = useState(0);
  const paper = paperColor(theme);
  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width > 0 && <TornEdge width={width} color={paper} />}
      <View style={[styles.paper, { backgroundColor: paper, borderColor: theme.isDark ? theme.border : 'rgba(20,32,28,0.06)' }]}>
        <Text style={[styles.title, { color: theme.textSecondary }]}>{String(title).toUpperCase()}</Text>
        {!!stamp && <Text style={[styles.stamp, { color: theme.textSecondary }]}>{stamp}</Text>}
        <Dashes style={styles.headRule} />
        {children}
      </View>
    </View>
  );
}
