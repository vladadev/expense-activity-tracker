import React, { useEffect, useMemo, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Path, Rect, Circle, Ellipse, Defs, LinearGradient, RadialGradient, Stop, G, ClipPath } from 'react-native-svg';
import { mixHex } from '../../theme/mix';
import { leafPath, leafVeins, sineRange } from '../intro/pondIntroScene';
import ART from './homePondArt';
import { homePondLayout } from './pondWaterScene';
import { Stars, SoftBlob, Reflection, Streaks, Fireflies, LeafArt, useLeaf } from './PondWater';
import useFrogClock from './useFrogClock';
import { useTheme, useNightness } from '../../context/ThemeContext';

// The pond behind the top of Home.
//
// It is the canvas board ("Pocetna - realisticno"), drawn from the board's own
// shapes — homePondArt.js is generated from the board's generator — and
// scaled to the phone. The version before this drew its own approximation of
// the board and was visibly a different pond: a tall band of pines in front
// of small mountains, reeds of another shape, a pad under the frog that the
// frog covered. Matching by eye drifts; drawing the same numbers does not.
//
// The frog is not part of this. HomeScreen puts it on the perch, which comes
// from the same layout so it cannot drift off the pad.

// Day and night as the board draws them. Every key exists in both, because the
// scene is always somewhere between them.
const DAY = {
  skyTop: '#2F6E9C',
  skyMid: '#6FA6C6',
  skyLow: '#CFE2E4',
  waterTop: '#5E93A6',
  waterMid: '#2F6672',
  waterLow: '#163F44',
  mtnFar: '#7E9FB0',
  mtnFarLit: '#A9C2CC',
  mtnMid: '#5D7E86',
  snow: '#F4F8FA',
  pine: '#1E3B2E',
  reed: '#1C2E22',
  reedHead: '#4A3422',
  glint: '#FFF6D6',
  crest: '#E8F6F7',
  mist: '#FFFFFF',
  ring: '#F2FBFF',
  waterline: '#E3F1F2',
};

const NIGHT = {
  skyTop: '#01090A',
  skyMid: '#072822',
  skyLow: '#174D42',
  waterTop: '#123F36',
  waterMid: '#0A2B25',
  waterLow: '#03100D',
  mtnFar: '#123B35',
  mtnFarLit: '#1E5248',
  mtnMid: '#0A2723',
  snow: '#9FB9B2',
  pine: '#03110E',
  reed: '#020907',
  reedHead: '#03100D',
  glint: '#F2EED8',
  crest: '#BFE3D6',
  mist: '#9FC2B6',
  ring: '#CFEDE2',
  waterline: '#2E6B5C',
};

// The board's leaves are the opening's leaves, the same by day and by night.
const LEAF = {
  leafHi: '#63B482',
  leafMid: '#3F8D5D',
  leafLow: '#2A6A46',
  leafEdge: '#1B4D33',
  vein: '#B9EBCB',
  padRim: '#9EDDB6',
  sheen: '#F2FFF8',
};
const LEAF_DARK = { ...LEAF, leafHi: '#4E9A6B', leafMid: '#33774E', leafLow: '#235A3D', leafEdge: '#163F2B' };

function palette(p) {
  if (p <= 0) return DAY;
  if (p >= 1) return NIGHT;
  const out = {};
  for (const key of Object.keys(DAY)) out[key] = mixHex(DAY[key], NIGHT[key], p);
  return out;
}

// The few numbers the board sets differently for day and night.
const between = (day, night, p) => day + (night - day) * p;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, top: 0 },
});

const { w: BW, h: BH, horizon: HZ } = ART.view;
const BOARD = `0 0 ${BW} ${BH}`;

// A ring leaving the perch, as on the board: from half the pad's size to more
// than twice it over six seconds, three of them two seconds apart. Drawn at
// its largest and scaled down, so the line stays thin rather than being
// stretched into a smear.
const RING_MS = 6000;
const RING_GAP = 2000;
const RING_MAX = 2.3;

function PerchRing({ delay, colour, rx, ry }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(t, { toValue: 1, duration: RING_MS, easing: Easing.bezier(0.15, 0.6, 0.35, 1), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [t, delay]);
  const w = rx * 2 * RING_MAX + 4;
  const h = ry * 2 * RING_MAX + 4;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: -w / 2,
        top: -h / 2,
        opacity: t.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.8, 0] }),
        transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.55 / RING_MAX, 1] }) }],
      }}
    >
      <Svg width={w} height={h}>
        <Ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 2} ry={h / 2 - 2} stroke={colour} strokeWidth={1.4} fill="none" />
      </Svg>
    </Animated.View>
  );
}

// A leaf riding the swell: a slow rise and a slight turn.
function FloatingPad({ pad, lift, tilt, delay, colours }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(t, { toValue: 1, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [t, delay]);

  const leaf = useLeaf(leafPath, leafVeins, 70, pad.notch, pad.seed);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: pad.cx - pad.w / 2,
        top: pad.cy - pad.h / 2,
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -lift] }) },
          { rotate: t.interpolate({ inputRange: [0, 1], outputRange: [`-${tilt}deg`, `${tilt * 1.15}deg`] }) },
        ],
      }}
    >
      <LeafArt leaf={leaf} w={pad.w} h={pad.h} colours={colours} />
    </Animated.View>
  );
}

// A leaf's shadow on the water under it: a dark ellipse with no edge.
function PadShadow({ cx, cy, rx, ry, opacity }) {
  const w = rx * 2 + 6;
  const h = ry * 2 + 6;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: cx - w / 2, top: cy - h / 2 }}>
      <SoftBlob w={w} h={h} color="#000000" opacity={opacity} />
    </View>
  );
}

// One side's reeds, leaning on the wind about their own feet: a slow lean and
// a quicker flutter on periods that never line up, so it never reads as a
// pendulum.
function useSway(period, delay) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(value, { toValue: 1, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [value, period, delay]);
  return value;
}

function ReedClump({ reeds, footX, width, height, colour, headColour, period, delay = 0 }) {
  const lean = useSway(period, delay);
  const gust = useSway(Math.round(period * 0.19), delay + 700);
  const origin = { transformOrigin: [footX, height] };
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        ...origin,
        transform: [{ rotate: lean.interpolate({ inputRange: [0, 1], outputRange: ['-1.8deg', '1.5deg'] }) }],
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          ...StyleSheet.absoluteFillObject,
          ...origin,
          transform: [{ rotate: gust.interpolate({ inputRange: [0, 1], outputRange: ['-0.6deg', '0.7deg'] }) }],
        }}
      >
        <Svg width={width} height={height} viewBox={BOARD} preserveAspectRatio="none">
          {reeds.map((reed) => (
            <G key={reed.d}>
              <Path d={reed.d} fill={colour} />
              {reed.head && (
                <Rect x={reed.head[0]} y={reed.head[1]} width={reed.head[2]} height={reed.head[3]} rx={2.6} fill={headColour} />
              )}
            </G>
          ))}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

// Clouds as the board has them: heaped puffs by day, two thin streaks that
// catch the moon by night. Each is a soft blob, since the phone has no blur.
const DAY_CLOUDS = [
  [70, 54, 1.0],
  [330, 92, 0.8],
  [190, 118, 0.6],
].flatMap(([x, y, s]) => [
  { cx: x, cy: y, rx: 46 * s, ry: 15 * s, color: '#FFFFFF', o: 0.9 },
  { cx: x - 16 * s, cy: y - 9 * s, rx: 22 * s, ry: 14 * s, color: '#FFFFFF', o: 0.9 },
  { cx: x + 14 * s, cy: y - 12 * s, rx: 26 * s, ry: 17 * s, color: '#FFFFFF', o: 0.9 },
  { cx: x + 4 * s, cy: y + 6 * s, rx: 48 * s, ry: 7 * s, color: '#C9D9E4', o: 0.63 },
]);
const NIGHT_CLOUDS = [
  { cx: 190, cy: 74, rx: 110, ry: 5, color: '#B8CDC4', o: 0.16 },
  { cx: 300, cy: 86, rx: 70, ry: 4, color: '#C9D8CF', o: 0.22 },
];

function CloudSet({ puffs, L, blur, style }) {
  return (
    <Animated.View pointerEvents="none" style={[styles.layer, style]}>
      {puffs.map((p) => {
        const w = (p.rx + blur) * 2 * L.sx;
        const h = (p.ry + blur) * 2 * L.sy;
        return (
          <View key={`${p.cx}-${p.cy}-${p.rx}`} style={{ position: 'absolute', left: p.cx * L.sx - w / 2, top: p.cy * L.sy - h / 2 }}>
            <SoftBlob w={w} h={h} color={p.color} opacity={p.o} />
          </View>
        );
      })}
    </Animated.View>
  );
}

// The sun or the moon, with its halo. Both are drawn in one box size so the
// crossing can swap them without anything else moving.
function Orb({ kind, r, uid }) {
  const night = kind === 'moon';
  const haloR = (night ? 95 : 110) * (r / (night ? 16 : 15));
  const box = haloR * 2 + 4;
  const c = box / 2;
  const id = `${uid}-${kind}`;
  return (
    <Svg width={box} height={box}>
      <Defs>
        <RadialGradient {...{ id: `${id}-halo` }} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={night ? '#E9E6CF' : '#FFF3C8'} stopOpacity={night ? 0.22 : 0.55} />
          <Stop offset="0.35" stopColor={night ? '#E9E6CF' : '#FFF3C8'} stopOpacity={night ? 0.07 : 0.18} />
          <Stop offset="1" stopColor={night ? '#E9E6CF' : '#FFF3C8'} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient {...{ id: `${id}-body` }} cx="0.4" cy="0.38" r="0.7">
          <Stop offset="0" stopColor={night ? '#FBF8EA' : '#FFFDF2'} />
          <Stop offset="0.7" stopColor={night ? '#E7E1C6' : '#FFF1B8'} />
          <Stop offset="1" stopColor={night ? '#CFC7A6' : '#FFE08A'} />
        </RadialGradient>
        {night && (
          <ClipPath {...{ id: `${id}-clip` }}>
            <Circle cx={c} cy={c} r={r} />
          </ClipPath>
        )}
      </Defs>
      <Circle cx={c} cy={c} r={haloR} fill={`url(#${id}-halo)`} />
      <Circle cx={c} cy={c} r={r} fill={`url(#${id}-body)`} />
      {night && (
        <G clipPath={`url(#${id}-clip)`}>
          {[
            [-5, -4, 3.4, 0.6],
            [5, 5, 2.4, 0.55],
            [-1, 7, 1.5, 0.5],
            [7, -5, 1.2, 0.45],
          ].map(([dx, dy, rr, op]) => {
            const s = r / 16;
            return <Circle key={`${dx}${dy}`} cx={c + dx * s} cy={c + dy * s} r={rr * s} fill="#D4CCAC" opacity={op} />;
          })}
        </G>
      )}
    </Svg>
  );
}

let sceneSeq = 0;

export default function PondScene({ width, height, fadeTo, children }) {
  const { nightT } = useTheme();
  const nightness = useNightness();
  const c = useMemo(() => palette(nightness), [nightness]);
  // Gradient ids are global in react-native-svg on Android, not scoped to the
  // component, so every id here carries this scene's own prefix.
  const uid = useRef(`pond${(sceneSeq += 1)}`).current;
  // Two clocks move everything that drifts, twinkles or ripples. They stop
  // when Home is not on screen, when the app is in the background, and when
  // the phone asks for less motion.
  const slow = useFrogClock(6400);
  const fast = useFrogClock(2600);

  const L = useMemo(() => homePondLayout(width, height), [width, height]);
  const reflOpacity = between(0.6, 0.75, nightness);

  // The crossing: the sun leaves down and to the right, the moon comes up
  // from the left into its own place, and for a moment neither is there.
  const sunStyle = {
    opacity: nightT.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0.12, 0] }),
    transform: [
      { translateX: nightT.interpolate({ inputRange: [0, 1], outputRange: [0, width * 0.55] }) },
      { translateY: nightT.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.5] }) },
    ],
  };
  const moonStyle = {
    opacity: nightT.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0.12, 1] }),
    transform: [
      { translateX: nightT.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.62, 0] }) },
      { translateY: nightT.interpolate({ inputRange: [0, 1], outputRange: [height * 0.5, 0] }) },
    ],
  };
  // The light on the water belongs to whatever is above it: it dims while
  // nothing is, and it stands under the sun by day and the moon by night.
  const underLight = {
    opacity: nightT.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.18, 1] }),
    transform: [{ translateX: nightT.interpolate({ inputRange: [0, 1], outputRange: [L.gladeShift, 0] }) }],
  };
  const dayOnly = { opacity: nightT.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) };
  const nightOnly = { opacity: nightT.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] }) };
  const drift = (phase) => ({ transform: [{ translateX: slow.interpolate(sineRange(phase, 26 * L.sx)) }] });

  // The far shore upside down, painted inside every reflection strip, in the
  // board's units. The gradients are defined here too: each strip is its own
  // drawing, and the definitions are identical, so sharing an id is harmless.
  const mirrored = (
    <G transform={`scale(${L.sx} ${L.sy})`}>
      <Defs>
        <LinearGradient {...{ id: `${uid}-msky` }} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.skyTop} />
          <Stop offset="0.6" stopColor={c.skyMid} />
          <Stop offset="1" stopColor={c.skyLow} />
        </LinearGradient>
        <LinearGradient {...{ id: `${uid}-mfar` }} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.mtnFarLit} />
          <Stop offset="1" stopColor={c.mtnFar} />
        </LinearGradient>
      </Defs>
      <Rect width={BW} height={HZ} fill={`url(#${uid}-msky)`} opacity={0.45} />
      <Path d={ART.far} fill={`url(#${uid}-mfar)`} opacity={0.7} />
      <Path d={ART.mid} fill={c.mtnMid} opacity={0.8} />
      <Path d={ART.shore} fill={c.pine} />
    </G>
  );

  const perch = L.perch;
  const ready = width > 0 && height > 0;

  return (
    <View style={[styles.wrap, { width, height }]} pointerEvents="box-none">
      {/* The sky. */}
      <Svg width={width} height={height} viewBox={BOARD} preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient {...{ id: `${uid}-sky` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyTop} />
            <Stop offset="0.6" stopColor={c.skyMid} />
            <Stop offset="1" stopColor={c.skyLow} />
          </LinearGradient>
        </Defs>
        <Rect width={BW} height={HZ} fill={`url(#${uid}-sky)`} />
      </Svg>

      <Stars items={L.stars} width={width} height={height} clock={fast} night={nightT} />

      {/* The sun and the moon go behind the mountains, as on the board. */}
      {ready && (
        <>
          <Animated.View pointerEvents="none" style={[styles.layer, { left: L.light.day.x - (110 * L.k + 2), top: L.light.day.y - (110 * L.k + 2) }, sunStyle]}>
            <Orb kind="sun" r={L.light.day.r} uid={uid} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.layer, { left: L.light.night.x - (95 * L.k + 2), top: L.light.night.y - (95 * L.k + 2) }, moonStyle]}>
            <Orb kind="moon" r={L.light.night.r} uid={uid} />
          </Animated.View>
        </>
      )}

      <Animated.View pointerEvents="none" style={[styles.layer, { width, height }, drift(0.1)]}>
        <CloudSet puffs={DAY_CLOUDS} L={L} blur={8} style={dayOnly} />
        <CloudSet puffs={NIGHT_CLOUDS} L={L} blur={4} style={nightOnly} />
      </Animated.View>

      {/* The two ranges, snow on the high summits, haze at their feet and the
          low line of pines on the far shore. */}
      <Svg width={width} height={height} viewBox={BOARD} preserveAspectRatio="none" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient {...{ id: `${uid}-far` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.mtnFarLit} />
            <Stop offset="1" stopColor={c.mtnFar} />
          </LinearGradient>
          <LinearGradient {...{ id: `${uid}-haze` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyLow} stopOpacity="0" />
            <Stop offset="1" stopColor={c.skyLow} stopOpacity={between(0.55, 0.35, nightness)} />
          </LinearGradient>
        </Defs>
        <Path d={ART.far} fill={`url(#${uid}-far)`} />
        <Path d={ART.snow} fill={c.snow} opacity={between(0.85, 0.55, nightness)} />
        <Path d={ART.mid} fill={c.mtnMid} />
        <Rect y={HZ - 60} width={BW} height={60} fill={`url(#${uid}-haze)`} />
        <Path d={ART.shore} fill={c.pine} />
      </Svg>

      {/* The water, and the world upside down in it, in strips that slide. */}
      <Svg width={width} height={height} viewBox={BOARD} preserveAspectRatio="none" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient {...{ id: `${uid}-water` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.waterTop} />
            <Stop offset="0.4" stopColor={c.waterMid} />
            <Stop offset="1" stopColor={c.waterLow} />
          </LinearGradient>
        </Defs>
        <Rect y={HZ} width={BW} height={BH - HZ} fill={`url(#${uid}-water)`} />
      </Svg>
      <Reflection width={width} waterY={L.waterY} depth={height} fade={0} clock={slow} strips={L.strips} opacity={reflOpacity} paint={mirrored} />
      <View pointerEvents="none" style={[styles.layer, { top: L.waterY, width, height: 1.2 * L.sy, backgroundColor: c.waterline, opacity: 0.6 }]} />

      {/* The light's path, and the light itself lying in the water below it. */}
      {ready && (
        <Animated.View pointerEvents="none" style={[styles.layer, { width, height }, underLight]}>
          <View style={{ position: 'absolute', left: L.light.night.x - 26 * L.sx, top: (2 * HZ - ART.light.night[1]) * L.sy - 10 * L.sy }}>
            <SoftBlob w={52 * L.sx} h={20 * L.sy} color={c.glint} opacity={0.35 * reflOpacity} />
          </View>
          <Streaks items={L.glade} width={width} height={height} clock={fast} color={c.glint} sway={2.2} twinkle />
        </Animated.View>
      )}
      <Streaks items={L.crests} width={width} height={height} clock={slow} color={c.crest} sway={9} />
      <Animated.View pointerEvents="none" style={[styles.layer, { left: (195 - 270) * L.sx, top: (HZ - 2 - 17) * L.sy }, drift(0.4)]}>
        <SoftBlob w={540 * L.sx} h={34 * L.sy} color={c.mist} opacity={between(0.22, 0.12, nightness) * 1.4} />
      </Animated.View>

      {/* The lily leaves: two on open water, and the frog's. Each sits on its
          own shadow; the frog's sends rings across the water. */}
      {L.pads.map((pad, i) => (
        <React.Fragment key={pad.seed}>
          <PadShadow cx={pad.cx} cy={pad.cy + 4 * L.sy} rx={pad.rx * 1.05} ry={pad.ry * 1.05} opacity={0.4} />
          <FloatingPad pad={pad} lift={2.6} tilt={1.2} delay={i * 900} colours={pad.dark ? LEAF_DARK : LEAF} />
        </React.Fragment>
      ))}
      {perch && (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', left: perch.cx, top: perch.cy + 2 * L.sy }}>
            {[0, RING_GAP, RING_GAP * 2].map((d) => (
              <PerchRing key={d} delay={d} colour={c.ring} rx={60 * L.sx} ry={19 * L.sy} />
            ))}
          </View>
          <PadShadow cx={perch.cx} cy={perch.cy + 5 * L.sy} rx={62 * L.sx} ry={20 * L.sy} opacity={0.45} />
          <FloatingPad pad={perch} lift={2.4} tilt={0.8} delay={1400} colours={LEAF} />
        </>
      )}

      {/* Reeds at both edges, standing up out of the bottom of the scene. */}
      <ReedClump reeds={ART.reeds.L} footX={20 * L.sx} width={width} height={height} colour={c.reed} headColour={c.reedHead} period={6200} />
      <ReedClump reeds={ART.reeds.R} footX={374 * L.sx} width={width} height={height} colour={c.reed} headColour={c.reedHead} period={7400} delay={2600} />
      <Fireflies spots={L.flies} clock={slow} night={nightT} />

      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient {...{ id: `${uid}-fade` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fadeTo} stopOpacity="0" />
            <Stop offset="1" stopColor={fadeTo} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient {...{ id: `${uid}-top` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#021A16" stopOpacity="0.4" />
            <Stop offset="1" stopColor="#021A16" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient {...{ id: `${uid}-halo` }} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#021A16" stopOpacity="0.55" />
            <Stop offset="0.55" stopColor="#021A16" stopOpacity="0.32" />
            <Stop offset="1" stopColor="#021A16" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect y={(BH - 70) * L.sy} width={width} height={70 * L.sy} fill={`url(#${uid}-fade)`} />
        {/* A light shade under the header, and a softer one behind the
            greeting: the subtitle sits right on the far shore, and white text
            over pale sky and dark pines at once is readable on neither. The
            board leaves these out; the phone needs them by day, and only a
            trace of them by night, when white on the dark sky reads anyway. */}
        <G opacity={between(1, 0.35, nightness)}>
          <Rect width={width} height={height * 0.3} fill={`url(#${uid}-top)`} />
          <Ellipse cx={width * 0.28} cy={height * 0.44} rx={width * 0.5} ry={height * 0.19} fill={`url(#${uid}-halo)`} />
        </G>
      </Svg>

      {children}
    </View>
  );
}
