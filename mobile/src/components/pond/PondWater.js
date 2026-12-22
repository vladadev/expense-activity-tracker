import { useMemo, useRef } from 'react';
import { View, Animated, StyleSheet } from 'react-native';
import Svg, { Path, Rect, Circle, Ellipse, Defs, LinearGradient, RadialGradient, Stop, G } from 'react-native-svg';
import { sineRange } from '../intro/pondIntroScene';

// The realistic layers of the pond behind Home, drawn the way the opening is:
// every dot, streak and crest is a plain View (an SVG on Android is a bitmap,
// and a bitmap per dot would cost far more), grouped so a handful of native
// clocks move all of them. Nothing here runs JavaScript per frame.

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  clip: { overflow: 'hidden' },
});

let seq = 0;
function useId(prefix) {
  return useRef(`${prefix}${(seq += 1)}`).current;
}

// Stars, in three groups that each breathe on their own count. `night` is the
// theme's native 0..1 value: by day there are none.
export function Stars({ items, width, height, clock, night }) {
  const show = night.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] });
  return (
    <Animated.View pointerEvents="none" style={[styles.abs, { width, height, opacity: show }]}>
      {[0, 1, 2].map((g) => (
        <Animated.View
          key={g}
          style={[styles.abs, { width, height, opacity: clock.interpolate(sineRange(g / 3, 0.3, 0.7)) }]}
        >
          {items.filter((it) => it.group === g).map((it) => (
            <View
              key={`${it.x}-${it.y}`}
              style={{
                position: 'absolute',
                left: it.x - it.r,
                top: it.y - it.r,
                width: it.r * 2,
                height: it.r * 2,
                borderRadius: it.r,
                backgroundColor: '#E8F1EC',
                opacity: it.o,
              }}
            />
          ))}
        </Animated.View>
      ))}
    </Animated.View>
  );
}

// A soft-edged ellipse: a radial gradient that fades to nothing at its rim.
// The phone has no blur filter for SVG, and this is how a cloud or a bank of
// mist gets an edge that is not a line.
export function SoftBlob({ w, h, color, opacity }) {
  const id = useId('pw-blob');
  return (
    <Svg width={w} height={h}>
      <Defs>
        <RadialGradient {...{ id }} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="0.6" stopColor={color} stopOpacity={opacity * 0.55} />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

// Clouds drift across, slowly, and back. Heaped puffs by day; by night thin
// streaks that only just catch the moon.
export function Clouds({ width, top, clock, color, opacity, night }) {
  const puffs = night
    ? [
        { x: 0.22, y: 0.0, w: 220, h: 10 },
        { x: 0.6, y: 0.25, w: 150, h: 8 },
      ]
    : [
        { x: 0.06, y: 0.0, w: 110, h: 34 },
        { x: 0.12, y: -0.12, w: 60, h: 34 },
        { x: 0.7, y: 0.35, w: 96, h: 28 },
        { x: 0.74, y: 0.24, w: 52, h: 28 },
        { x: 0.4, y: 0.6, w: 70, h: 18 },
      ];
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.abs, { width, top, transform: [{ translateX: clock.interpolate(sineRange(0.1, 22)) }] }]}
    >
      {puffs.map((p) => (
        <View key={`${p.x}-${p.y}`} style={{ position: 'absolute', left: width * p.x, top: p.y * 100 }}>
          <SoftBlob w={p.w} h={p.h} color={color} opacity={opacity} />
        </View>
      ))}
    </Animated.View>
  );
}

// The world upside down in the water, cut into thin bands that slide against
// each other: the phone cannot ripple a picture, but it can move twelve
// strips of one, and on water that reads the same. `paint` draws the mirrored
// shore in the scene's own coordinates.
export function Reflection({ width, waterY, depth, clock, strips, opacity, paint }) {
  return strips.map((st) => (
    <View
      key={st.top}
      pointerEvents="none"
      style={[styles.abs, styles.clip, { top: st.top, height: st.height + 0.5, width }]}
    >
      <Animated.View style={{ transform: [{ translateX: clock.interpolate(sineRange(st.phase, st.amp)) }] }}>
        <Svg
          width={width + 12}
          height={st.height + 0.5}
          viewBox={`-6 ${st.top} ${width + 12} ${st.height + 0.5}`}
          style={{ marginLeft: -6 }}
        >
          <G
            transform={`translate(0 ${2 * waterY}) scale(1 -1)`}
            opacity={opacity * (1 - (0.6 * (st.top - waterY)) / depth)}
          >
            {paint}
          </G>
        </Svg>
      </Animated.View>
    </View>
  ));
}

// Short bright streaks in a column under the light, or thin crests lying on
// the water: the same three-group trick for both.
export function Streaks({ items, width, height, clock, color, sway, twinkle }) {
  return [0, 1, 2].map((g) => (
    <Animated.View
      key={g}
      pointerEvents="none"
      style={[
        styles.abs,
        {
          width,
          height,
          opacity: twinkle ? clock.interpolate(sineRange(g / 3 + 0.15, 0.4, 0.6)) : 1,
          transform: [{ translateX: clock.interpolate(sineRange(g / 3, sway + g * (twinkle ? 0 : 3))) }],
        },
      ]}
    >
      {items.filter((it) => it.group === g).map((it) => (
        <View
          key={`${it.x}-${it.y}`}
          style={{
            position: 'absolute',
            left: it.x,
            top: it.y,
            width: it.w,
            height: it.h,
            borderRadius: it.h,
            backgroundColor: color,
            opacity: it.o,
          }}
        />
      ))}
    </Animated.View>
  ));
}

// Fireflies by the reeds, only at night.
export function Fireflies({ spots, clock, night }) {
  const show = night.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] });
  return (
    <Animated.View pointerEvents="none" style={[styles.abs, { opacity: show }]}>
      {spots.map((s, i) => {
        const ph = (i * 0.29) % 1;
        return (
          <Animated.View
            key={`${s.x}-${s.y}`}
            style={{
              position: 'absolute',
              left: s.x - 5,
              top: s.y - 5,
              width: 10,
              height: 10,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: clock.interpolate(sineRange(ph, 0.45, 0.45)),
              transform: [
                { translateX: clock.interpolate(sineRange(ph + 0.25, 7 + (i % 3) * 3)) },
                { translateY: clock.interpolate(sineRange(ph, 5)) },
              ],
            }}
          >
            <View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#F4E9A2', opacity: 0.25 }} />
            <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#FBF3C4' }} />
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

// The water itself: lighter at the far shore where it holds the sky, darker
// towards the viewer.
export function WaterBody({ width, height, top, colours }) {
  const id = useId('pw-water');
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient {...{ id }} x1="0" y1={top} x2="0" y2={height} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colours.waterTop} />
          <Stop offset="0.4" stopColor={colours.waterMid} />
          <Stop offset="1" stopColor={colours.waterLow} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y={top} width={width} height={height - top} fill={`url(#${id})`} />
    </Svg>
  );
}

// Where the reeds enter the water it gets deeper and darker, so their feet
// sink into it instead of standing on top of it.
export function NearWater({ width, height, top, colour }) {
  const id = useId('pw-near');
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient {...{ id }} x1="0" y1={top} x2="0" y2={height} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colour} stopOpacity="0" />
          <Stop offset="0.12" stopColor={colour} stopOpacity="0.75" />
          <Stop offset="1" stopColor={colour} stopOpacity="0.85" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y={top} width={width} height={height - top} fill={`url(#${id})`} />
    </Svg>
  );
}

// A lily leaf the way the opening draws it: radial veins with forks, darker
// spots, beads of water, a dark wet rim and a fine light edge. Drawn round and
// squashed into the pad's box, which is the perspective of looking across the
// water at it.
export function LeafArt({ leaf, w, h, colours }) {
  const id = useId('pw-leaf');
  const R = leaf.r;
  return (
    <Svg width={w} height={h} viewBox={`${-R - 4} ${-R - 4} ${2 * R + 8} ${2 * R + 8}`} preserveAspectRatio="none">
      <Defs>
        <RadialGradient {...{ id: `${id}-f` }} cx="0.42" cy="0.36" r="0.72">
          <Stop offset="0" stopColor={colours.leafHi} />
          <Stop offset="0.45" stopColor={colours.leafMid} />
          <Stop offset="0.85" stopColor={colours.leafLow} />
          <Stop offset="1" stopColor={colours.leafEdge} />
        </RadialGradient>
        <RadialGradient {...{ id: `${id}-s` }} cx="0.66" cy="0.3" r="0.34">
          <Stop offset="0" stopColor={colours.sheen} stopOpacity="0.32" />
          <Stop offset="1" stopColor={colours.sheen} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Path d={leaf.d} fill={colours.leafEdge} transform="translate(0 3)" />
      <Path d={leaf.d} fill={`url(#${id}-f)`} />
      {leaf.spots.map((p) => <Circle key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} r={p.r} fill={colours.leafLow} opacity="0.35" />)}
      {leaf.forks.map((d) => <Path key={d} d={d} stroke={colours.vein} strokeOpacity="0.22" strokeWidth="0.9" fill="none" />)}
      {leaf.main.map((v) => (
        <Path key={v.d} d={v.d} stroke={colours.vein} strokeOpacity="0.4" strokeWidth={v.w * (R / 76)} fill="none" strokeLinecap="round" />
      ))}
      <Circle cx="0" cy="0" r={3 * (R / 76) + 1} fill={colours.vein} opacity="0.55" />
      <Path d={leaf.d} fill={`url(#${id}-s)`} />
      <Path d={leaf.d} fill="none" stroke={colours.leafEdge} strokeWidth="3.4" strokeOpacity="0.8" />
      <Path d={leaf.d} fill="none" stroke={colours.padRim} strokeWidth="1.2" strokeOpacity="0.55" />
      {leaf.beads.map((b) => (
        <G key={`${b.x}-${b.y}`}>
          <Circle cx={b.x} cy={b.y} r={b.r * (R / 76) + 0.6} fill={colours.vein} opacity="0.35" />
          <Circle cx={b.x - b.r * 0.3} cy={b.y - b.r * 0.3} r={b.r * 0.35 * (R / 76) + 0.3} fill="#FFFFFF" opacity="0.85" />
        </G>
      ))}
    </Svg>
  );
}

// One leaf's geometry, made once.
export function useLeaf(makePath, makeVeins, r, notch, seed) {
  return useMemo(() => ({ r, d: makePath(r, notch, seed, 90), ...makeVeins(r, notch, seed) }), [makePath, makeVeins, r, notch, seed]);
}
