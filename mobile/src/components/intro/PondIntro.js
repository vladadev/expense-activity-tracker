import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  W, H, HZ, MOON, DROP, TOTAL, T, EXIT_MS, RINGS, FIREFLIES,
  between, keyed, sineRange, fallCurve, arcCurve,
  stars, glade, crests, shorePath, hillsPath, leafPath, leafVeins, splashDrops, reeds, reflectionStrips,
} from './pondIntroScene';

// The opening: a still night pond, a drop, rings, a lily pad that surfaces
// and opens, then the name and its reflection.
//
// Everything that moves is a transform or an opacity on an Animated.View, on
// the native driver: after the first render no JavaScript runs per frame. Two
// clocks drive it — one that runs once for the story, and two loops for the
// water that never stops (stars, the moon's path, crests, reeds, fireflies,
// the wobble of the reflection).
//
// Dots and streaks are plain Views, not SVG: react-native-svg on Android keeps
// a bitmap per drawing, and a hundred tiny bitmaps would cost far more memory
// than a hundred Views. SVG is kept for what needs curves and gradients.
//
// Colours are fixed: this plays before the theme is known, and it is night.

// A working name: it may change again before the store, so it lives in one place.
export const APP_NAME = 'Pond Keep';

export const INTRO_BG = '#07382F'; // the colour of Android's still screen before it

const styles = StyleSheet.create({
  root: { backgroundColor: INTRO_BG, overflow: 'hidden' },
  stage: { position: 'absolute', width: W, height: H },
  abs: { position: 'absolute', left: 0, top: 0 },
  clip: { overflow: 'hidden' },
  drop: { position: 'absolute', left: DROP.x - 3, top: DROP.y - 9, width: 6, height: 9 },
  dropBody: { position: 'absolute', left: 0, top: 0, width: 6, height: 9, borderRadius: 3, borderTopLeftRadius: 3.5, borderTopRightRadius: 3.5, backgroundColor: '#CFEDE2', opacity: 0.9 },
  dropShine: { position: 'absolute', left: 1.4, top: 2, width: 1.6, height: 3, borderRadius: 1, backgroundColor: '#FFFFFF' },
  dropMirror: { position: 'absolute', left: 5, top: -9, width: 6, height: 9, borderRadius: 3, backgroundColor: '#CFEDE2' },
  jet: { position: 'absolute', left: DROP.x - 2, top: DROP.y - 36, width: 4, height: 36, borderRadius: 2, backgroundColor: '#D6F3E8' },
  bead: { position: 'absolute', left: DROP.x - 2.4, top: DROP.y - 4, width: 4.8, height: 5.4, borderRadius: 2.6, backgroundColor: '#E2F6EE' },
  splashDrop: { position: 'absolute', backgroundColor: '#D6F3E8' },
  fly: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(244,233,162,0.18)', alignItems: 'center', justifyContent: 'center' },
  flyCore: { width: 3.2, height: 3.2, borderRadius: 1.6, backgroundColor: '#F4E9A2' },
  name: { position: 'absolute', left: 0, top: 318 - 30, width: W, alignItems: 'center' },
  nameText: { fontSize: 32, color: '#EEF4F0', letterSpacing: 0.3 },
  nameFallback: { fontWeight: '600' },
});

const N = (v) => ({ useNativeDriver: true, ...v });
const deg = (r) => ({ inputRange: r.inputRange, outputRange: r.outputRange.map((v) => `${v}deg`) });

export default function PondIntro({ onFinish, fontFamily }) {
  const { width: sw, height: sh } = useWindowDimensions();
  const s = Math.max(sw / W, sh / H);

  const story = useRef(new Animated.Value(0)).current;
  const slow = useRef(new Animated.Value(0)).current;
  const fast = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    let alive = true;
    const timers = [];
    const anims = [];
    const later = (ms, f) => timers.push(setTimeout(() => alive && f(), ms));

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        if (reduce) {
          // No motion: the finished scene, a moment to read the name, then the app.
          story.setValue(1);
          later(900, () => finish.current?.());
          return;
        }
        anims.push(Animated.timing(story, N({ toValue: 1, duration: TOTAL, easing: Easing.linear })));
        anims.push(Animated.loop(Animated.timing(slow, N({ toValue: 1, duration: 6400, easing: Easing.linear }))));
        anims.push(Animated.loop(Animated.timing(fast, N({ toValue: 1, duration: 2600, easing: Easing.linear }))));
        anims.forEach((a) => a.start());
        later(T.handOver, () => Animated.timing(fade, N({ toValue: 0, duration: EXIT_MS, easing: Easing.out(Easing.quad) })).start());
        later(T.handOver + EXIT_MS, () => finish.current?.());
      });

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
      anims.forEach((a) => a.stop());
    };
  }, [story, slow, fast, fade]);

  const scene = useMemo(() => ({
    stars: stars(), glade: glade(), crests: crests(), shore: shorePath(), hills: hillsPath(),
    leafA: { d: leafPath(76, -104, 3), ...leafVeins(76, -104, 3) },
    leafB: { d: leafPath(44, -150, 9), ...leafVeins(44, -150, 9) },
    drops: splashDrops(), reedsL: reeds('L'), reedsR: reeds('R'),
    strips: reflectionStrips(HZ, 560, 18), nameStrips: reflectionStrips(556, 604, 8),
  }), []);

  const sceneIn = story.interpolate(between(0, T.fadeIn, [0, 1]));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]} pointerEvents="none">
      <Animated.View
        style={[styles.stage, { left: (sw - W) / 2, top: (sh - H) / 2, opacity: sceneIn, transform: [{ scale: s }] }]}
      >
        <Sky />
        <Twinkle items={scene.stars} clock={fast} kind="star" />
        <Drift clock={slow} amp={14} phase={0.1} style={{ top: 160, left: 40 }}>
          <Haze w={300} h={60} color="#B8CDC4" o={0.09} />
        </Drift>
        <Drift clock={slow} amp={10} phase={0.6} style={{ top: 236, left: -40 }}>
          <Haze w={260} h={40} color="#8FA89E" o={0.06} />
        </Drift>
        <Water />
        <Reflection strips={scene.strips} clock={fast} shore={scene.shore} hills={scene.hills} />
        <Land shore={scene.shore} hills={scene.hills} />
        <Drift clock={slow} amp={22} phase={0.35} style={{ top: HZ - 26, left: -60 }}>
          <Haze w={510} h={52} color="#9FC2B6" o={0.1} />
        </Drift>
        <Glade items={scene.glade} clock={fast} />
        <Crests items={scene.crests} clock={slow} />
        <NameReflection strips={scene.nameStrips} clock={fast} story={story} fontFamily={fontFamily} />
        <Rings story={story} />
        <Leaf story={story} slow={slow} leaf={scene.leafB} cx={292} cy={582} r={44} sy={0.34} start={T.leaf2Start + 260} tilt={-30} uid="b" />
        <Leaf story={story} slow={slow} leaf={scene.leafA} cx={DROP.x} cy={DROP.y} r={76} sy={0.35} start={T.leafStart} tilt={-44} uid="a" />
        <Drop story={story} />
        <Splash story={story} drops={scene.drops} />
        <Reeds items={scene.reedsL} clock={slow} phase={0} />
        <Reeds items={scene.reedsR} clock={slow} phase={0.45} />
        <Fireflies clock={slow} />
        <Name story={story} fontFamily={fontFamily} />
      </Animated.View>
    </Animated.View>
  );
}

function Sky() {
  return (
    <Svg width={W} height={HZ} style={styles.abs}>
      <Defs>
        <LinearGradient id="pi-sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#01090A" />
          <Stop offset="0.55" stopColor="#072822" />
          <Stop offset="1" stopColor="#15493F" />
        </LinearGradient>
        <RadialGradient id="pi-halo" cx={MOON.x} cy={MOON.y} r="120" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#E9E6CF" stopOpacity="0.22" />
          <Stop offset="0.35" stopColor="#C9D8C6" stopOpacity="0.08" />
          <Stop offset="1" stopColor="#C9D8C6" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="pi-moon" cx="0.4" cy="0.38" r="0.7">
          <Stop offset="0" stopColor="#FBF8EA" />
          <Stop offset="0.7" stopColor="#E7E1C6" />
          <Stop offset="1" stopColor="#CFC7A6" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={HZ} fill="url(#pi-sky)" />
      <Circle cx={MOON.x} cy={MOON.y} r="120" fill="url(#pi-halo)" />
      <Circle cx={MOON.x} cy={MOON.y} r={MOON.r} fill="url(#pi-moon)" />
      <Circle cx={MOON.x - 7} cy={MOON.y - 5} r="4.2" fill="#D4CCAC" opacity="0.6" />
      <Circle cx={MOON.x + 6} cy={MOON.y + 6} r="3" fill="#D4CCAC" opacity="0.55" />
      <Circle cx={MOON.x - 2} cy={MOON.y + 9} r="1.8" fill="#D4CCAC" opacity="0.5" />
      <Circle cx={MOON.x + 9} cy={MOON.y - 7} r="1.5" fill="#D4CCAC" opacity="0.45" />
    </Svg>
  );
}

function Water() {
  return (
    <Svg width={W} height={H - HZ} style={[styles.abs, { top: HZ }]}>
      <Defs>
        <LinearGradient id="pi-water" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#123F36" />
          <Stop offset="0.35" stopColor="#0A2B25" />
          <Stop offset="1" stopColor="#020C0A" />
        </LinearGradient>
        <RadialGradient id="pi-moonwater" cx={MOON.x} cy={2 * HZ - MOON.y - HZ} rx="34" ry="11" r="34" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#F1EEDC" stopOpacity="0.4" />
          <Stop offset="1" stopColor="#F1EEDC" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={W} height={H - HZ} fill="url(#pi-water)" />
      <Ellipse cx={MOON.x} cy={2 * HZ - MOON.y - HZ} rx="34" ry="11" fill="url(#pi-moonwater)" />
    </Svg>
  );
}

function Land({ shore, hills }) {
  return (
    <Svg width={W} height={70} viewBox={`0 ${HZ - 60} ${W} 70`} style={[styles.abs, { top: HZ - 60 }]}>
      <Path d={hills} fill="#0A2A24" opacity="0.9" />
      <Path d={shore} fill="#03110E" />
      <Rect x="0" y={HZ - 1} width={W} height="1.2" fill="#2E6B5C" opacity="0.5" />
    </Svg>
  );
}

// The land mirrored into the water, cut into thin strips that sway apart.
function Reflection({ strips, clock, shore, hills }) {
  return strips.map((st, i) => (
    <View key={i} style={[styles.abs, styles.clip, { top: st.top, height: st.height + 0.5, width: W }]}>
      <Animated.View style={{ transform: [{ translateX: clock.interpolate(sineRange(st.phase, st.amp)) }] }}>
        <Svg width={W + 12} height={st.height + 0.5} viewBox={`-6 ${st.top} ${W + 12} ${st.height + 0.5}`} style={{ marginLeft: -6 }}>
          <G transform={`translate(0 ${2 * HZ}) scale(1 -1)`} opacity={0.75 - (i / strips.length) * 0.5}>
            <Path d={hills} fill="#082520" />
            <Path d={shore} fill="#020B09" />
          </G>
        </Svg>
      </Animated.View>
    </View>
  ));
}

function Twinkle({ items, clock }) {
  return [0, 1, 2].map((g) => (
    <Animated.View
      key={g}
      style={[styles.abs, { width: W, height: HZ, opacity: clock.interpolate(sineRange(g / 3, 0.3, 0.7)) }]}
    >
      {items.filter((it) => it.group === g).map((it, i) => (
        <View
          key={i}
          style={{
            position: 'absolute', left: it.x - it.r, top: it.y - it.r, width: it.r * 2, height: it.r * 2,
            borderRadius: it.r, backgroundColor: '#E8F1EC', opacity: it.o,
          }}
        />
      ))}
    </Animated.View>
  ));
}

function Glade({ items, clock }) {
  return [0, 1, 2].map((g) => (
    <Animated.View
      key={g}
      style={[styles.abs, {
        width: W, height: H,
        opacity: clock.interpolate(sineRange(g / 3 + 0.15, 0.4, 0.6)),
        transform: [{ translateX: clock.interpolate(sineRange(g / 3, 2.2)) }],
      }]}
    >
      {items.filter((it) => it.group === g).map((it, i) => (
        <View
          key={i}
          style={{
            position: 'absolute', left: it.x, top: it.y, width: it.w, height: it.h,
            borderRadius: it.h, backgroundColor: '#F2EED8', opacity: it.o,
          }}
        />
      ))}
    </Animated.View>
  ));
}

function Crests({ items, clock }) {
  return [0, 1, 2].map((g) => (
    <Animated.View
      key={g}
      style={[styles.abs, { width: W, height: H, transform: [{ translateX: clock.interpolate(sineRange(g / 3, 9 + g * 3)) }] }]}
    >
      {items.filter((it) => it.group === g).map((it, i) => (
        <View
          key={i}
          style={{
            position: 'absolute', left: it.x, top: it.y, width: it.w, height: it.h,
            borderRadius: it.h, backgroundColor: '#BFE3D6', opacity: it.o,
          }}
        />
      ))}
    </Animated.View>
  ));
}

function Drift({ clock, amp, phase, style, children }) {
  return (
    <Animated.View style={[styles.abs, style, { transform: [{ translateX: clock.interpolate(sineRange(phase, amp)) }] }]}>
      {children}
    </Animated.View>
  );
}

let hazeSeq = 0;
function Haze({ w, h, color, o }) {
  const id = useMemo(() => `pi-haze-${(hazeSeq += 1)}`, []);
  return (
    <Svg width={w} height={h}>
      <Defs>
        <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={color} stopOpacity={o} />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

function Drop({ story }) {
  const fall = story.interpolate(fallCurve(-560));
  const shown = story.interpolate(keyed([[T.dropStart - 1, 0], [T.dropStart, 1], [T.impact - 1, 1], [T.impact, 0]]));
  const stretch = story.interpolate(between(T.dropStart, T.impact, [1, 1, 1.1, 1.3, 1.8]));
  const rise = story.interpolate({ ...fallCurve(-560), outputRange: fallCurve(-560).outputRange.map((v) => -v * 0.9) });
  return (
    <>
      <Animated.View style={[styles.drop, { opacity: shown, transform: [{ translateY: fall }, { scaleY: stretch }] }]}>
        <View style={styles.dropBody} />
        <View style={styles.dropShine} />
      </Animated.View>
      <View style={[styles.abs, styles.clip, { top: DROP.y, left: DROP.x - 8, width: 16, height: H - DROP.y }]}>
        <Animated.View
          style={[styles.dropMirror, { opacity: Animated.multiply(shown, 0.35), transform: [{ translateY: rise }, { scaleY: stretch }] }]}
        />
      </View>
    </>
  );
}

function Splash({ story, drops }) {
  const jet = story.interpolate(keyed([[T.impact, 0], [T.impact + 110, 1], [T.impact + 260, 0.85], [T.impact + 420, 0]]));
  const crown = story.interpolate(keyed([[T.impact - 1, 0], [T.impact, 1], [T.splashEnd - 200, 0.9], [T.splashEnd, 0]]));
  const beadY = story.interpolate(arcCurve(-58, 0, T.impact + 160, T.impact + 760));
  const bead = story.interpolate(keyed([[T.impact + 159, 0], [T.impact + 160, 1], [T.impact + 740, 1], [T.impact + 760, 0]]));
  return (
    <>
      <Animated.View style={[styles.jet, { opacity: jet, transform: [{ translateY: 18 }, { scaleY: jet }, { translateY: -18 }] }]} />
      <Animated.View style={[styles.bead, { opacity: bead, transform: [{ translateY: beadY }] }]} />
      {drops.map((d, i) => (
        <Animated.View
          key={i}
          style={[styles.splashDrop, {
            width: d.r * 2, height: d.r * 2.4, borderRadius: d.r,
            left: DROP.x - d.r, top: DROP.y - d.r,
            opacity: crown,
            transform: [
              { translateX: story.interpolate(between(T.impact, T.splashEnd, [0, d.dx * 1.35])) },
              { translateY: story.interpolate(arcCurve(d.dy, 6)) },
            ],
          }]}
        />
      ))}
    </>
  );
}

const RW = 300;
const RH = 100;
function Rings({ story }) {
  return RINGS.map(([from, to, r0], i) => {
    const big = r0 > 40;
    const end = big ? 1.25 : 1;
    const scale = story.interpolate(keyed([[from, r0 / (RW / 2)], [from + (to - from) * 0.5, end * 0.72], [to, end]]));
    const opacity = story.interpolate(keyed([[from - 1, 0], [from, 0.9], [from + (to - from) * 0.6, 0.45], [to, 0]]));
    return (
      <Animated.View
        key={i}
        style={[styles.abs, { left: DROP.x - RW / 2, top: DROP.y - RH / 2 + 2, width: RW, height: RH, opacity, transform: [{ scale }] }]}
      >
        <Svg width={RW} height={RH}>
          <Ellipse cx={RW / 2} cy={RH / 2 + 1.6} rx={RW / 2 - 4} ry={RH * 0.33} fill="none" stroke="#010806" strokeOpacity="0.55" strokeWidth="2.2" />
          <Ellipse cx={RW / 2} cy={RH / 2} rx={RW / 2 - 4} ry={RH * 0.33} fill="none" stroke="#CFEDE2" strokeOpacity="0.5" strokeWidth="1.3" />
        </Svg>
      </Animated.View>
    );
  });
}

function Leaf({ story, slow, leaf, cx, cy, r, sy, start, tilt, uid }) {
  const box = r * 2 + 16;
  const settle = start + 820;
  const shown = story.interpolate(keyed([[start - 1, 0], [start, 0.2], [start + 260, 1]]));
  const scale = story.interpolate(keyed([[start, 0.5], [start + 360, 1.07], [start + 560, 0.97], [settle, 1]]));
  const spin = story.interpolate(deg(keyed([[start, tilt], [start + 300, tilt * 0.3], [start + 560, 4], [settle, 0]])));
  const wet = story.interpolate(keyed([[start, 0.8], [start + 400, 0.45], [settle + 300, 0]]));
  const bob = slow.interpolate(sineRange(uid === 'a' ? 0 : 0.4, 1.3));
  const rock = slow.interpolate(deg(sineRange(uid === 'a' ? 0.2 : 0.6, 1.6)));
  return (
    <Animated.View style={[styles.abs, { left: cx - box / 2, top: cy - box / 2, width: box, height: box, transform: [{ translateY: bob }] }]}>
      <Animated.View style={{ position: 'absolute', left: 0, top: r * sy * 0.5, width: box, height: box, opacity: Animated.multiply(shown, 0.6), transform: [{ scaleY: sy * 1.1 }] }}>
        <Svg width={box} height={box}>
          <Defs>
            <RadialGradient id={`pi-shade-${uid}`} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0.6" stopColor="#000" stopOpacity="0.55" />
              <Stop offset="1" stopColor="#000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={box / 2} cy={box / 2} r={r + 8} fill={`url(#pi-shade-${uid})`} />
        </Svg>
      </Animated.View>
      <View style={{ width: box, height: box, transform: [{ scaleY: sy }] }}>
        <Animated.View style={{ width: box, height: box, opacity: shown, transform: [{ rotate: spin }, { rotate: rock }, { scale }] }}>
          <LeafArt leaf={leaf} r={r} box={box} uid={uid} />
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: wet }]}>
            <Svg width={box} height={box}>
              <Path d={leaf.d} transform={`translate(${box / 2} ${box / 2})`} fill="#04140F" opacity="0.85" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function LeafArt({ leaf, r, box, uid }) {
  return (
    <Svg width={box} height={box}>
      <Defs>
        <RadialGradient id={`pi-leaf-${uid}`} cx="0.42" cy="0.36" r="0.72">
          <Stop offset="0" stopColor="#7FCB9E" />
          <Stop offset="0.45" stopColor="#3F9A6C" />
          <Stop offset="0.85" stopColor="#1F6B47" />
          <Stop offset="1" stopColor="#14543A" />
        </RadialGradient>
        <RadialGradient id={`pi-spec-${uid}`} cx="0.66" cy="0.3" r="0.34">
          <Stop offset="0" stopColor="#F4F1DC" stopOpacity="0.32" />
          <Stop offset="1" stopColor="#F4F1DC" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <G transform={`translate(${box / 2} ${box / 2})`}>
        <Path d={leaf.d} fill="#0F4630" transform="translate(0 2)" />
        <Path d={leaf.d} fill={`url(#pi-leaf-${uid})`} />
        {leaf.spots.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#1E6545" opacity="0.35" />)}
        {leaf.forks.map((d, i) => <Path key={i} d={d} stroke="#B9E6C9" strokeOpacity="0.22" strokeWidth="0.8" fill="none" />)}
        {leaf.main.map((v, i) => <Path key={i} d={v.d} stroke="#C8EDD5" strokeOpacity="0.38" strokeWidth={v.w * (r / 76)} fill="none" strokeLinecap="round" />)}
        <Circle cx="0" cy="0" r={3 * (r / 76) + 1} fill="#D9F2E2" opacity="0.55" />
        <Path d={leaf.d} fill={`url(#pi-spec-${uid})`} />
        <Path d={leaf.d} fill="none" stroke="#0C3A27" strokeWidth={r > 60 ? 3.2 : 2.2} strokeOpacity="0.8" />
        <Path d={leaf.d} fill="none" stroke="#9AD8B2" strokeWidth="0.9" strokeOpacity="0.55" />
        {leaf.beads.map((b, i) => (
          <G key={i}>
            <Circle cx={b.x} cy={b.y} r={b.r * (r / 76) + 0.6} fill="#BFE8D2" opacity="0.35" />
            <Circle cx={b.x - b.r * 0.3} cy={b.y - b.r * 0.3} r={b.r * 0.35 * (r / 76) + 0.3} fill="#FFFFFF" opacity="0.85" />
          </G>
        ))}
      </G>
    </Svg>
  );
}

function Reeds({ items, clock, phase }) {
  const halves = [items.filter((_, i) => i % 2 === 0), items.filter((_, i) => i % 2 === 1)];
  return halves.map((group, g) => (
    <Animated.View
      key={g}
      style={[styles.abs, {
        width: W, height: H, transformOrigin: `50% ${H}px`,
        transform: [{ rotate: clock.interpolate(deg(sineRange(phase + g * 0.3, 0.7))) }],
      }]}
    >
      <Svg width={W} height={H - 540} viewBox={`0 540 ${W} ${H - 540}`} style={[styles.abs, { top: 540 }]}>
        {group.map((rd, i) => (
          <G key={i}>
            <Path d={rd.d} fill="#020907" />
            {rd.head ? <Rect x={rd.head.x} y={rd.head.y - rd.head.h} width="6.4" height={rd.head.h} rx="3.2" fill="#03100C" /> : null}
          </G>
        ))}
      </Svg>
    </Animated.View>
  ));
}

function Fireflies({ clock }) {
  return FIREFLIES.map(([x, y], i) => {
    const ph = (i * 0.29) % 1;
    return (
      <Animated.View
        key={i}
        style={[styles.fly, {
          left: x - 5, top: y - 5,
          opacity: clock.interpolate(sineRange(ph, 0.45, 0.45)),
          transform: [
            { translateX: clock.interpolate(sineRange(ph + 0.25, 8 + (i % 3) * 3)) },
            { translateY: clock.interpolate(sineRange(ph, 6)) },
          ],
        }]}
      >
        <View style={styles.flyCore} />
      </Animated.View>
    );
  });
}

function Name({ story, fontFamily }) {
  const opacity = story.interpolate(keyed([[T.nameStart, 0], [T.nameDone, 1]]));
  const y = story.interpolate(keyed([[T.nameStart, 8], [T.nameDone, 0]]));
  const sc = story.interpolate(keyed([[T.nameStart, 1.06], [T.nameDone, 1]]));
  return (
    <Animated.View style={[styles.name, { opacity, transform: [{ translateY: y }, { scale: sc }] }]}>
      <Text style={[styles.nameText, fontFamily ? { fontFamily } : styles.nameFallback]}>{APP_NAME}</Text>
    </Animated.View>
  );
}

// The name in the water: the same text flipped, faint, cut into strips.
function NameReflection({ strips, clock, story, fontFamily }) {
  const opacity = story.interpolate(keyed([[T.nameStart + 150, 0], [T.nameDone + 150, 0.14]]));
  return (
    <Animated.View style={[styles.abs, { width: W, height: H, opacity }]}>
      {strips.map((st, i) => (
        <View key={i} style={[styles.abs, styles.clip, { top: st.top, height: st.height + 0.5, width: W }]}>
          <Animated.View style={{ transform: [{ translateX: clock.interpolate(sineRange(st.phase, st.amp * 0.55)) }] }}>
            <View style={{ position: 'absolute', top: -st.top, left: 0, width: W, height: H }}>
              <View style={[styles.name, { top: 2 * HZ - 318 - 2, transform: [{ scaleY: -1 }] }]}>
                <Text style={[styles.nameText, fontFamily ? { fontFamily } : styles.nameFallback]}>{APP_NAME}</Text>
              </View>
            </View>
          </Animated.View>
        </View>
      ))}
    </Animated.View>
  );
}
