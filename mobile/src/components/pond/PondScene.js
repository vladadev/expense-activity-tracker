import React, { useEffect, useMemo, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Path, Rect, Circle, Ellipse, Defs, LinearGradient, RadialGradient, Stop, G, ClipPath } from 'react-native-svg';
import {
  SCENE,
  treeLine,
  reedStem,
  reedBlade,
  reedHead,
  REEDS_LEFT,
  REEDS_RIGHT,
  LEAF_VIEWBOX,
} from './geometry';
import { mixHex } from '../../theme/mix';
import { leafPath, leafVeins, reflectionStrips, sineRange } from '../intro/pondIntroScene';
import { skyStars, gladeStreaks, waterCrests, fireflySpots, ridge, snowCaps } from './pondWaterScene';
import { Stars, Clouds, SoftBlob, Reflection, Streaks, Fireflies, WaterBody, NearWater, LeafArt, useLeaf } from './PondWater';
import useFrogClock from './useFrogClock';
import { useTheme, useNightness } from '../../context/ThemeContext';

// The pond behind the top of a screen.
//
// Sky, a light source, three layers of water at different speeds, a few lily
// pads, and the light broken across the surface. It fades out before the first
// figure on the screen below it: the scene is behind the app, never behind a
// number.
//
// The reflection is the part worth getting right. Light on water has no edges
// and no shape — an early version drew it as a soft-edged wedge and it read as
// a yellow rectangle. It is a column of separate glints, each narrower than
// the last, sliding and fading on counts that never line up.

// Three pads, three leaves. `shape` picks which of the three bodies in
// geometry.js it is; `tint` shades its fill, because on a real pond no two are
// the same green either. `lift` is how far it rises on the swell — the one
// nearest the front rides highest, which is also the only depth cue water has.
const PADS = [
  { x: 0.16, y: 0.63, w: 54, delay: 0, opacity: 0.86, notch: -150, seed: 9, lift: 4.5, tilt: 1.6 },
  // The perch. Its place comes from SCENE so the frog's reserved slot cannot
  // drift away from the pad it is supposed to be sitting on.
  {
    x: SCENE.perchX,
    y: SCENE.perchY,
    w: SCENE.perchW,
    delay: 1400,
    opacity: 1,
    notch: -112,
    seed: 3,
    lift: 3.5,
    tilt: 1.1,
  },
  { x: 0.38, y: 0.76, w: 68, delay: 600, opacity: 1, notch: -60, seed: 5, lift: 6.5, tilt: 2.2 },
];

// Day and night as the opening draws them: a blue sky over snow by day, the
// green-black night of the intro after dark. Every key exists in both, because
// the scene is always somewhere between them.
const DAY = {
  skyTop: '#2F6E9C',
  skyMid: '#6FA6C6',
  skyLow: '#CFE2E4',
  halo: '#FFF3C8',
  glint: '#FFF6D6',
  waterTop: '#6E9EAE',
  waterMid: '#2F6672',
  waterLow: '#163F44',
  crest: '#E8F6F7',
  cloud: '#FFFFFF',
  mist: '#FFFFFF',
  leafHi: '#7FCB9E',
  leafMid: '#3F9A6C',
  leafLow: '#1F6B47',
  leafEdge: '#0C3A27',
  vein: '#C8EDD5',
  padRim: '#9AD8B2',
  sheen: '#FFFFFF',
  mtnFar: '#7E9FB0',
  mtnFarLit: '#A9C2CC',
  mtnMid: '#5D7E86',
  mtnMidLit: '#7896A0',
  snow: '#F4F8FA',
  // The far shore by day is hazed blue-green by the air in between, as it is
  // on a real lake — and that keeps the line of text over it readable.
  ridgeFar: '#456661',
  ridgeNear: '#1C2E22',
  ripple: '#F2FBFF',
  padShadow: '#08262A',
};

const NIGHT = {
  skyTop: '#01090A',
  skyMid: '#072822',
  skyLow: '#174D42',
  halo: '#E9E6CF',
  glint: '#F2EED8',
  waterTop: '#123F36',
  waterMid: '#0A2B25',
  waterLow: '#03100D',
  crest: '#BFE3D6',
  cloud: '#B8CDC4',
  mist: '#9FC2B6',
  leafHi: '#5FA77C',
  leafMid: '#2F7A54',
  leafLow: '#18513A',
  leafEdge: '#082A1C',
  vein: '#A9D9BC',
  padRim: '#6FB08C',
  sheen: '#E9E6CF',
  mtnFar: '#123B35',
  mtnFarLit: '#1E5248',
  mtnMid: '#0A2723',
  mtnMidLit: '#123A33',
  snow: '#9FB9B2',
  ridgeFar: '#03110E',
  ridgeNear: '#020907',
  ripple: '#CFEDE2',
  padShadow: '#010806',
};

// Not a choice between two sets any more: every colour in the pond is somewhere
// between them, at whatever hour the app currently thinks it is.
function palette(p) {
  if (p <= 0) return DAY;
  if (p >= 1) return NIGHT;
  const out = {};
  for (const key of Object.keys(DAY)) out[key] = mixHex(DAY[key], NIGHT[key], p);
  return out;
}

const styles = StyleSheet.create({
  // overflow matters now that the light travels: without it the sun carries on
  // across the cards below the scene on its way out.
  wrap: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, top: 0 },
});

// The box each light source is drawn in, big enough to hold its halo. Both get
// the same one so they can be swapped without the geometry changing.
const ORB_BOX = 200;
const ORB_C = ORB_BOX / 2;

// What the pad does to the water it sits on: a shadow that stays put, and two
// rings spreading out from under it.
//
// The rings are the point. A leaf that bobs on water nobody can see is a leaf
// bobbing in mid-air — the movement has nothing to be movement against. These
// are what say there is a surface there, and they are deliberately slower than
// the bob and out of step with it, so the two never beat together.
// One ring, leaving the pad and fading out. Lifted wholesale from the leaf in
// the tab bar, down to the counts, because they are the same pond and anything
// that behaves differently reads as a different kind of water.
const RIPPLE_MS = 5200;
const RIPPLE_STAGGER = 1700;

function PadRipple({ delay, colour, w, h }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(t, { toValue: 1, duration: RIPPLE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [t, delay]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        opacity: t.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.45, 0] }),
        transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1.5] }) }],
      }}
    >
      <Svg width={w} height={h}>
        <Ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 1} ry={h / 2 - 1} stroke={colour} strokeWidth={1.3} fill="none" />
      </Svg>
    </Animated.View>
  );
}

// What the pad does to the water it sits on: a shadow that stays put, and
// THREE rings leaving on staggered counts.
//
// Three, and staggered, is the whole thing. Two rings expanding together read
// as a halo around the leaf; one leaving every 1.7 seconds reads as a surface
// being disturbed, which is what it is. The leaf in the tab bar has done it
// this way since it was drawn, and this is the same pond.
function PadWater({ left, top, w, h, delay, colours }) {
  const box = w * 1.8;
  const boxH = box * 0.42;
  const place = {
    position: 'absolute',
    left: left + w / 2 - box / 2,
    top: top + h / 2 - boxH / 2,
    width: box,
    height: boxH,
    alignItems: 'center',
    justifyContent: 'center',
  };

  return (
    <>
      <Svg
        width={w * 1.1}
        height={h * 1.1}
        style={{ position: 'absolute', left: left - w * 0.05, top: top - h * 0.05 + h * 0.2 }}
        pointerEvents="none"
      >
        <Ellipse
          cx={w * 0.55}
          cy={h * 0.55}
          rx={w * 0.5}
          ry={h * 0.46}
          fill={colours.padShadow}
          opacity={0.32}
        />
      </Svg>
      <View style={place} pointerEvents="none">
        {[0, RIPPLE_STAGGER, RIPPLE_STAGGER * 2].map((offset) => (
          <PadRipple key={offset} delay={delay + offset} colour={colours.ripple} w={box} h={boxH} />
        ))}
      </View>
    </>
  );
}

// A clump of reeds, leaning on the wind.
//
// The whole clump turns together, about where it stands rather than about the
// middle of the screen — `transformOrigin` is given the clump's own feet, so
// the tips travel and the bases do not, which is the only way a plant bends.
// The two clumps are on periods that do not divide into each other, so the
// pond never looks like it is breathing.
// A slow lean with a quick flutter riding on top of it.
//
// One rotation on its own is a metronome, whatever its size — the eye finds
// the period in about two passes and then the reeds are a pendulum. Wind is
// not one motion: it is a long push that the plant leans into, and a fast
// jitter on top that never quite repeats with it. Two rotations whose periods
// do not divide into each other give that for almost nothing, because the
// combined angle only comes back to where it started after both have.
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

function ReedClump({ reeds, width, height, colour, period, delay = 0 }) {
  const lean = useSway(period, delay);
  // Roughly a fifth of the long period, offset, and never a whole fraction of
  // it.
  const gust = useSway(Math.round(period * 0.19), delay + 700);

  const base = height * (SCENE.reedBase + SCENE.drop);
  const middle = (reeds.reduce((sum, reed) => sum + reed.x, 0) / reeds.length) * width;
  const origin = { transformOrigin: [middle, base] };

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        ...origin,
        transform: [{ rotate: lean.interpolate({ inputRange: [0, 1], outputRange: ['-5.4deg', '5.8deg'] }) }],
      }}
    >
    <Animated.View
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        ...origin,
        transform: [{ rotate: gust.interpolate({ inputRange: [0, 1], outputRange: ['-1.6deg', '1.9deg'] }) }],
      }}
    >
      <Svg width={width} height={height}>
        {reeds.map((reed) => {
          const x = width * reed.x;
          const h = height * reed.h;
          const head = reed.head ? reedHead(x, base, h, reed.lean) : null;
          return (
            <G key={`${reed.x}`}>
              {reed.blade !== 0 && <Path d={reedBlade(x, base, h * 0.82, reed.blade)} fill={colour} opacity={0.85} />}
              <Path
                d={reedStem(x, base, h, reed.lean)}
                stroke={colour}
                strokeWidth={reed.head ? 2.2 : 1.6}
                strokeLinecap="round"
                fill="none"
              />
              {head && <Ellipse cx={head.cx} cy={head.cy} rx={head.rx} ry={head.ry} fill={colour} />}
            </G>
          );
        })}
      </Svg>
    </Animated.View>
    </Animated.View>
  );
}

function FloatingPad({ left, top, w, h, pad, colours }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(pad.delay),
        Animated.timing(t, { toValue: 1, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 4200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [t, pad.delay]);

  const leaf = useLeaf(leafPath, leafVeins, 70, pad.notch, pad.seed);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top,
        opacity: pad.opacity,
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -pad.lift] }) },
          {
            rotate: t.interpolate({
              inputRange: [0, 1],
              outputRange: [`-${pad.tilt}deg`, `${pad.tilt * 1.15}deg`],
            }),
          },
        ],
      }}
    >
      <LeafArt leaf={leaf} w={w} h={h} colours={colours} />
    </Animated.View>
  );
}

let sceneSeq = 0;

export default function PondScene({ width, height, fadeTo, children }) {
  // The hour of day comes from the theme rather than a prop, so the scene is
  // never a frame behind the screen it sits on, and so a crossing started from
  // anywhere reaches it.
  const { nightT } = useTheme();
  const nightness = useNightness();
  const c = useMemo(() => palette(nightness), [nightness]);
  // Gradient ids are global in react-native-svg on Android, not scoped to the
  // component, so two scenes rendered at once would steal each other's fills.
  const uid = useRef(`pond${(sceneSeq += 1)}`).current;
  // Two clocks move everything that drifts, twinkles or ripples. They stop
  // when Home is not on screen, when the app is in the background, and when
  // the phone asks for less motion.
  const slow = useFrogClock(6400);
  const fast = useFrogClock(2600);

  // The light sits high and to the right, and everything else in the scene
  // answers to it: the glints fall below it, the pads carry their sheen on the
  // same side.
  // Every feature of the scene is placed through this, so the whole pond
  // moves together and the sky keeps the top of the phone to itself.
  const dy = (f) => height * (f + SCENE.drop);

  // High and towards the middle, in the one gap along the top that nothing
  // else wants: the household chip ends before it and the bell and the gear
  // begin after it, and the greeting starts below it. It used to sit at 0.78 —
  // directly behind those icons, and a full moon behind an icon is an icon
  // nobody can read.
  const orbX = width * 0.58;
  const orbY = dy(0.14);

  // The crossing. The sun does not fade where it stands and the moon does not
  // appear in its place — one leaves and the other arrives, from the other
  // side, and for a moment in the middle neither of them is really there.
  //
  // Position is interpolated off the native value, so this runs at the
  // screen's own rate however busy the JS side is repainting the palette.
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
  // The reflection belongs to whatever is above it, so it dims while nothing
  // is: a column of glints sitting bright under an empty sky is the one thing
  // that would give the crossing away.
  const reflection = {
    opacity: nightT.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.18, 1] }),
  };

  // The water line, and how deep the upside-down shore reaches into the water.
  const waterY = dy(SCENE.bankBase);
  // Two ranges, the far one higher and paler, each a ridge of summits that run
  // into one another, with snow on the ones that stand high enough.
  const ranges = useMemo(() => {
    const base = height * (SCENE.mountainBase + SCENE.drop);
    return [
      { key: 'far', rise: height * SCENE.mountainRiseFar, seed: 31, opacity: 0.92 },
      { key: 'mid', rise: height * SCENE.mountainRiseMid * 0.8, seed: 47, opacity: 1 },
    ].map((r) => {
      const shape = ridge(width, base + (r.key === 'mid' ? 4 : 0), r.rise, r.seed);
      return { ...r, base, d: shape.d, snow: r.key === 'far' ? snowCaps(shape.points, base - r.rise * 0.62) : [] };
    });
  }, [width, height]);
  const trees = useMemo(() => treeLine(width, height * (SCENE.bankBase + SCENE.drop), height * SCENE.bankRise), [width, height]);
  const depth = Math.min(height - waterY, height * (SCENE.mountainRiseFar + 0.08));
  const field = useMemo(() => {
    const wy = height * (SCENE.bankBase + SCENE.drop);
    const oy = height * (0.14 + SCENE.drop);
    return {
      stars: skyStars(width, height * (SCENE.mountainBase + SCENE.drop), { x: width * 0.58, y: oy, r: 40 }, 7),
      glade: gladeStreaks(width * 0.58, wy, Math.min(height - 6, wy + height * 0.34)),
      crests: waterCrests(width, wy, height - 4),
      flies: fireflySpots(width, height * (SCENE.reedBase + SCENE.drop)),
      strips: reflectionStrips(wy, wy + Math.min(height - wy, height * (SCENE.mountainRiseFar + 0.08)), 12),
    };
  }, [width, height]);
  // The far shore upside down, painted inside every reflection strip.
  const mirrored = (
    <>
      {ranges.map((r) => (
        <G key={r.key}>
          <Path d={r.d} fill={r.key === 'far' ? c.mtnFar : c.mtnMid} />
          {r.snow.map((cap) => <Path key={cap.x} d={cap.d} fill={c.snow} opacity={0.6} />)}
        </G>
      ))}
      <Path d={trees} fill={c.ridgeFar} />
    </>
  );
  const day = nightness < 0.5;

  return (
    <View style={[styles.wrap, { width, height }]} pointerEvents="box-none">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient {...{ id: `${uid}-pondSky` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyTop} />
            <Stop offset="0.45" stopColor={c.skyMid} />
            <Stop offset="1" stopColor={c.skyLow} />
          </LinearGradient>
        </Defs>

        <Rect x="0" y="0" width={width} height={height} fill={`url(#${uid}-pondSky)`} />
      </Svg>

      <Stars items={field.stars} width={width} height={height} clock={fast} night={nightT} />
      <Clouds
        width={width}
        top={dy(0.02)}
        clock={slow}
        color={c.cloud}
        opacity={day ? 0.85 : 0.16}
        night={!day}
      />

      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient {...{ id: `${uid}-pondHaze2` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyLow} stopOpacity="0" />
            <Stop offset="1" stopColor={c.skyLow} stopOpacity="0.85" />
          </LinearGradient>
          {ranges.map((range) => (
            <LinearGradient
              key={range.key}
              {...{ id: `${uid}-mtn-${range.key}` }}
              x1="0"
              y1={range.base - range.rise}
              x2="0"
              y2={range.base}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={range.key === 'far' ? c.mtnFarLit : c.mtnMidLit} />
              <Stop offset="1" stopColor={range.key === 'far' ? c.mtnFar : c.mtnMid} />
            </LinearGradient>
          ))}
        </Defs>

        {/* Each mountain is shaded on its own: a dark body, a lit half
            meeting it along the ridgeline, snow on the high ones and a couple
            of gullies creasing the lit side. One flat silhouette has no faces
            for light to fall on, which is why the last attempt came back as
            triangles thrown one over another. */}
        {ranges.map((range) => (
          <G key={range.key} opacity={range.opacity}>
            <Path d={range.d} fill={`url(#${uid}-mtn-${range.key})`} />
            {range.snow.map((cap) => (
              <Path key={cap.x} d={cap.d} fill={c.snow} opacity={0.88} />
            ))}
          </G>
        ))}

        {/* Haze at the feet, so the ranges dissolve into distance instead of
            being cut off by whatever is in front of them. */}
        <Rect
          x="0"
          y={dy(SCENE.mountainBase - SCENE.mountainRiseFar * 0.5)}
          width={width}
          height={height * SCENE.mountainRiseFar * 0.5}
          fill={`url(#${uid}-pondHaze2)`}
        />

        {/* The treeline on the far shore. It replaces a smoothed silhouette
            that read as an unknown curved line — a soft wave between mountains
            and water is not obviously anything, and a row of uneven conifer
            tops is read as trees at once. */}
        <Path d={trees} fill={c.ridgeFar} />
      </Svg>

      {/* The sun, on its way out. Each light keeps its own colour through the
          crossing — only the sky and the water are in between. */}
      <Animated.View
        style={[styles.layer, { left: orbX - ORB_C, top: orbY - ORB_C }, sunStyle]}
        pointerEvents="none"
      >
        <Svg width={ORB_BOX} height={ORB_BOX}>
          <Defs>
            <RadialGradient {...{ id: `${uid}-sunHalo` }} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={DAY.halo} stopOpacity="0.8" />
              <Stop offset="0.45" stopColor={DAY.halo} stopOpacity="0.26" />
              <Stop offset="1" stopColor={DAY.halo} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient {...{ id: `${uid}-sun` }} cx="0.5" cy="0.42" r="0.78">
              <Stop offset="0" stopColor="#FFF0CE" />
              <Stop offset="1" stopColor="#F2B33D" />
            </RadialGradient>
          </Defs>
          <Circle cx={ORB_C} cy={ORB_C} r={75.6} fill={`url(#${uid}-sunHalo)`} />
          <Circle cx={ORB_C} cy={ORB_C} r={21} fill={`url(#${uid}-sun)`} />
        </Svg>
      </Animated.View>

      {/* The moon, rising on the other side into the place the sun left. */}
      <Animated.View
        style={[styles.layer, { left: orbX - ORB_C, top: orbY - ORB_C }, moonStyle]}
        pointerEvents="none"
      >
        <Svg width={ORB_BOX} height={ORB_BOX}>
          <Defs>
            <RadialGradient {...{ id: `${uid}-moonHalo` }} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={NIGHT.halo} stopOpacity="0.5" />
              <Stop offset="0.45" stopColor={NIGHT.halo} stopOpacity="0.14" />
              <Stop offset="1" stopColor={NIGHT.halo} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient {...{ id: `${uid}-moon` }} cx="0.38" cy="0.34" r="0.78">
              <Stop offset="0" stopColor="#FFFDF6" />
              <Stop offset="1" stopColor="#C2BAA9" />
            </RadialGradient>
            <RadialGradient {...{ id: `${uid}-moonTerm` }} cx="0.26" cy="0.3" r="0.95">
              <Stop offset="0.55" stopColor="#0A2028" stopOpacity="0" />
              <Stop offset="1" stopColor="#0A2028" stopOpacity="0.42" />
            </RadialGradient>
            <ClipPath {...{ id: `${uid}-moonClip` }}>
              <Circle cx={ORB_C} cy={ORB_C} r={26} />
            </ClipPath>
          </Defs>
          <Circle cx={ORB_C} cy={ORB_C} r={93.6} fill={`url(#${uid}-moonHalo)`} />
          <Circle cx={ORB_C} cy={ORB_C} r={26} fill={`url(#${uid}-moon)`} />
          <G clipPath={`url(#${uid}-moonClip)`}>
            <Circle cx={ORB_C - 8} cy={ORB_C - 10} r={7} fill="#C8BFAE" opacity={0.55} />
            <Circle cx={ORB_C - 8} cy={ORB_C - 10} r={4.6} fill="#D9D1C1" opacity={0.6} />
            <Circle cx={ORB_C + 9} cy={ORB_C + 10} r={5.4} fill="#C8BFAE" opacity={0.5} />
            <Circle cx={ORB_C + 3} cy={ORB_C - 15} r={3} fill="#CCC3B2" opacity={0.5} />
            <Circle cx={ORB_C - 14} cy={ORB_C + 8} r={3.6} fill="#CCC3B2" opacity={0.45} />
            <Rect x={ORB_C - 26} y={ORB_C - 26} width={52} height={52} fill={`url(#${uid}-moonTerm)`} />
          </G>
        </Svg>
      </Animated.View>

      {/* The water, and the world in it: the shore and the ranges upside down
          in strips that slide, the light's path breaking up under the sun or
          the moon, crests drifting, and mist lying on the far edge. */}
      <WaterBody width={width} height={height} top={waterY} colours={c} />
      <Reflection
        width={width}
        waterY={waterY}
        depth={depth}
        clock={slow}
        strips={field.strips}
        opacity={day ? 0.6 : 0.75}
        paint={mirrored}
      />
      <Animated.View style={[styles.layer, { width, height }, reflection]} pointerEvents="none">
        <View style={{ position: 'absolute', left: orbX - 26, top: waterY + 2 }}>
          <SoftBlob w={52} h={14} color={c.glint} opacity={0.4} />
        </View>
        <Streaks items={field.glade} width={width} height={height} clock={fast} color={c.glint} sway={2.2} twinkle />
      </Animated.View>
      <Streaks items={field.crests} width={width} height={height} clock={slow} color={c.crest} sway={9} />
      <Animated.View
        pointerEvents="none"
        style={[styles.layer, { left: -width * 0.25, top: waterY - 12, transform: [{ translateX: slow.interpolate(sineRange(0.4, 24)) }] }]}
      >
        <SoftBlob w={width * 1.5} h={26} color={c.mist} opacity={day ? 0.3 : 0.16} />
      </Animated.View>

      {/* Reeds stand in the water: what is in front of them darkens towards
          the viewer, so their feet sink into it. A plant whose base you can
          see sitting on the surface is a plant lying on the water.
          Each clump leans as one, about its own feet, on its own count — wind
          moves a clump, not a plant. */}
      <ReedClump reeds={REEDS_LEFT} width={width} height={height} colour={c.ridgeNear} period={11000} />
      <ReedClump reeds={REEDS_RIGHT} width={width} height={height} colour={c.ridgeNear} period={14500} delay={2600} />
      <NearWater width={width} height={height} top={dy(SCENE.reedBase) - 8} colour={c.waterLow} />
      <Fireflies spots={field.flies} clock={slow} night={nightT} />

      {PADS.map((p) => {
        const w = p.w;
        const h = (w * LEAF_VIEWBOX.height) / LEAF_VIEWBOX.width;
        const left = width * p.x - w / 2;
        const top = dy(p.y) - h / 2;
        return (
          <React.Fragment key={`${p.x}-${p.y}`}>
            {/* The water first, so the leaf sits on it rather than under it. */}
            <PadWater left={left} top={top} w={w} h={h} delay={p.delay + 900} colours={c} />
            <FloatingPad left={left} top={top} w={w} h={h} pad={p} colours={c} />
          </React.Fragment>
        );
      })}

      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient {...{ id: `${uid}-pondTop` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#021A16" stopOpacity="0.52" />
            <Stop offset="0.55" stopColor="#021A16" stopOpacity="0.26" />
            <Stop offset="1" stopColor="#021A16" stopOpacity="0" />
          </LinearGradient>
          <RadialGradient {...{ id: `${uid}-pondHalo` }} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#021A16" stopOpacity="0.7" />
            <Stop offset="0.55" stopColor="#021A16" stopOpacity="0.45" />
            <Stop offset="1" stopColor="#021A16" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient {...{ id: `${uid}-pondFade` }} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fadeTo} stopOpacity="0" />
            <Stop offset="0.6" stopColor={fadeTo} stopOpacity="0.72" />
            <Stop offset="0.88" stopColor={fadeTo} stopOpacity="0.98" />
            <Stop offset="1" stopColor={fadeTo} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y={dy(0.5)} width={width} height={height * 0.5} fill={`url(#${uid}-pondFade)`} />
        {/* A shade across the top, under the header and the greeting that the
            screen draws over this. Light ink on a scene is only as readable as
            the brightest thing that can pass behind it, and the moon can pass
            behind anything — so rather than keeping every bright thing out of
            the corners for ever, the top half-stop of the sky is dimmed and
            the text is safe wherever the light goes. */}
        <Rect x="0" y="0" width={width} height={dy(0.42)} fill={`url(#${uid}-pondTop)`} />
        {/* And a soft shadow behind the greeting itself, which now reaches
            down over the far shore: by day the line under it sits on dark
            pines and pale sky at once, and white text over both is readable
            on neither without it. */}
        <Ellipse cx={width * 0.28} cy={height * 0.44} rx={width * 0.5} ry={height * 0.19} fill={`url(#${uid}-pondHalo)`} />
      </Svg>

      {children}
    </View>
  );
}
