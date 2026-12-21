import { useMemo, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated } from 'react-native';
import Svg, { Rect, Ellipse, Defs, RadialGradient, LinearGradient, Stop } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import PoseFrog, { PeekFrog } from './pond/PoseFrog';
import { fullGeometry, peekGeometry } from './pond/frogPoses';
import { Glyph } from './category/CategoryTile';
import useFrogClock from './pond/useFrogClock';
import { ringPhase } from './pondMotion';
import { space, font, type } from '../theme/scale';

// An empty place that teaches: a title that says the state, one sentence that
// says what goes here, and — only if it is not already on the screen — the one
// thing that fills it. Only for "read, and really empty": a failed read is
// LoadFailed, never this.
//
// Three sizes, one family:
//  full     a screen with nothing on it yet. The frog on its lily pad, in the
//           lit water of the pond on Home.
//  compact  the rest of the screen is there, this part is empty. The frog
//           looks over the card's top edge, at the right, over the action.
//  row      a card that already has a heading: one line and a link, the frog
//           looking over it smaller.
//
// One frog per screen. A second empty part on the same screen passes
// frog={false}.

let padSeq = 0;

const PEEK_W = { compact: 100, row: 74 };

// The water moves too, the way it does around the pad on Home: three rings
// leave the pad one after another and fade, and the pad rides the surface with
// the frog on it. One clock for the rings and one for the bob, both on the
// native driver and both stopped with the frog's (blur, background, motion off).
const RING_MS = 5200;
const BOB_MS = 4300;

function PadRing({ clock, offset, w, h, top, colour }) {
  const life = clock.interpolate(ringPhase(offset));
  return (
    <Animated.View
      testID="pad-ring"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top,
        left: 0,
        right: 0,
        alignItems: 'center',
        opacity: life.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.5, 0] }),
        transform: [{ scale: life.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1.55] }) }],
      }}
    >
      <Svg width={w} height={h}>
        <Ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 1} ry={h / 2 - 1} fill="none" stroke={colour} strokeWidth={1.3} />
      </Svg>
    </Animated.View>
  );
}

export function PondPad({ height = 118, frogSize = 109, pose = 'sit', still = false, radius = 16 }) {
  const { theme } = useTheme();
  const id = useRef(`pad${(padSeq += 1)}`).current;
  const rings = useFrogClock(RING_MS, { still });
  const bobT = useFrogClock(BOB_MS, { still });
  const f = frogSize / 1.24;
  const pw = f * 1.18;
  const ph = f * 0.2;
  const padY = height - f * 0.1 - ph / 2;
  const g = fullGeometry(frogSize);
  const top = padY - 2 - g.Y(188);
  const water = theme.isDark ? '61,190,155' : '47,163,131';
  const ringW = pw * 1.25;
  const ringH = ph * 1.9;
  const bob = bobT.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -1.4, 0, 1.1, 0] });
  return (
    // The water is cut to its rounded corners; the frog is not, so its z's
    // and confetti can rise past the top of the water.
    <View style={{ height }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
        <Svg width="100%" height={height}>
          <Defs>
            <RadialGradient id={`${id}w`} cx="50%" cy="100%" rx="62%" ry="95%" fx="50%" fy="100%">
              <Stop offset="0" stopColor={`rgb(${water})`} stopOpacity={theme.isDark ? 0.26 : 0.2} />
              <Stop offset="0.55" stopColor={`rgb(${water})`} stopOpacity={0.07} />
              <Stop offset="0.8" stopColor={`rgb(${water})`} stopOpacity={0.02} />
              <Stop offset="1" stopColor={`rgb(${water})`} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={height} fill={`url(#${id}w)`} />
          {/* The shadow the pad casts stays put while the pad rides above it. */}
          <Ellipse cx="50%" cy={padY + 3} rx={pw / 2 + 2} ry={ph / 2 + 1} fill="#000000" fillOpacity={theme.isDark ? 0.22 : 0.1} />
        </Svg>
        {[0, 1 / 3, 2 / 3].map((o) => (
          <PadRing key={o} clock={rings} offset={o} w={ringW} h={ringH} top={padY - ringH / 2} colour={`rgb(${water})`} />
        ))}
      </View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateY: bob }] }]}>
        <Svg width="100%" height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.isDark ? '#3E8A62' : '#5FAF84'} />
              <Stop offset="1" stopColor={theme.isDark ? '#24553D' : '#3B8462'} />
            </LinearGradient>
          </Defs>
          <Ellipse cx="50%" cy={padY} rx={pw / 2} ry={ph / 2} fill={`url(#${id}p)`} />
          <Ellipse cx="50%" cy={padY - 1} rx={pw / 2 - 3} ry={ph / 2 - 2} fill="none" stroke="#FFFFFF" strokeOpacity={0.12} />
        </Svg>
        <View style={{ position: 'absolute', left: 0, right: 0, top, alignItems: 'center' }}>
          <PoseFrog pose={pose} size={frogSize} still={still} />
        </View>
      </Animated.View>
    </View>
  );
}

function Peek({ pose, width, right, still }) {
  const g = peekGeometry(width);
  return <PeekFrog pose={pose} width={width} still={still} style={{ position: 'absolute', right, top: -g.headTop }} />;
}

export default function EmptyState({
  size,
  compact = false,
  pose = 'sit',
  title,
  text,
  children,
  action,
  link,
  onPress,
  frog = true,
  still = false,
  style,
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const kind = size || (compact ? 'compact' : 'full');

  if (kind === 'full') {
    return (
      <View style={[styles.full, style]}>
        <PondPad pose={pose} still={still || !frog} />
        {title ? <Text style={styles.fullTitle}>{title}</Text> : null}
        {text ? <Text style={styles.fullText}>{text}</Text> : null}
        {children ? <View style={styles.actions}>{children}</View> : null}
      </View>
    );
  }

  const width = PEEK_W[kind];
  const above = frog ? peekGeometry(width).above : 0;

  if (kind === 'row') {
    return (
      <View style={[{ paddingTop: above }, style]}>
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}
        >
          <Text style={styles.rowText} numberOfLines={2}>
            {text}
          </Text>
          {link ? (
            <View style={styles.link}>
              <Text style={styles.linkText}>{link}</Text>
              <Glyph name="chev" size={15} color={theme.primary} strokeWidth={2.4} />
            </View>
          ) : null}
        </Pressable>
        {frog ? <Peek pose={pose} width={width} right={22} still={still} /> : null}
      </View>
    );
  }

  return (
    <View style={[{ paddingTop: above }, style]}>
      <View style={styles.compact}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {title ? <Text style={styles.compactTitle}>{String(title).replace(/\.$/, '')}</Text> : null}
          {text ? <Text style={styles.compactText}>{text}</Text> : null}
        </View>
        {action ? <View style={{ flexShrink: 0 }}>{action}</View> : null}
      </View>
      {frog ? <Peek pose={pose} width={width} right={action ? 22 : 18} still={still} /> : null}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    full: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 22,
      padding: 10,
      paddingBottom: 18,
      alignItems: 'stretch',
    },
    fullTitle: { fontFamily: font.display, fontSize: 18, lineHeight: 24, color: theme.text, textAlign: 'center', marginTop: 12 },
    fullText: {
      ...type.body,
      fontSize: 14,
      lineHeight: 20,
      color: theme.textSecondary,
      textAlign: 'center',
      marginTop: space.xs,
      maxWidth: 300,
      alignSelf: 'center',
    },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm + 2, marginTop: 14 },
    compact: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 64,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 18,
      paddingVertical: 13,
      paddingLeft: space.md,
      paddingRight: 14,
    },
    compactTitle: { ...type.section, color: theme.text },
    compactText: { ...type.secondary, color: theme.textSecondary, marginTop: 2 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 50,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: space.md,
      paddingLeft: space.md,
      paddingRight: 14,
      paddingVertical: space.sm,
    },
    rowText: { ...type.secondary, fontSize: 14, lineHeight: 19, color: theme.textSecondary, flex: 1 },
    link: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    linkText: { fontFamily: font.bodySemiBold, fontSize: 14, color: theme.primary },
  });
}

// A smaller button for inside a compact card, so the frog's hands on the edge
// do not crowd it.
export const COMPACT_ACTION = { height: 36, borderRadius: 18 };
