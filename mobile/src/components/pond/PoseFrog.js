import React, { useMemo, useRef } from 'react';
import { View, Animated, StyleSheet } from 'react-native';
import Svg, { Path, Circle, Ellipse, Rect, G, Defs, RadialGradient, Stop, ClipPath } from 'react-native-svg';
import {
  GROUND,
  HAUNCH_NEAR,
  HAUNCH_FAR,
  TORSO,
  SHADE,
  SHEEN,
  HEAD,
  EYE_BUMPS,
  MUZZLE,
  NOSTRILS,
  ARM_NEAR,
  ARM_FAR,
  BELLY,
  BACK_TOES,
  FRONT_TOES,
  toePads,
  SPOTS_HEAD,
  SPOTS_NEAR,
  SPOTS_FAR,
  palette,
} from './frogShapes';
import {
  FACE,
  MOTION,
  PEEK_LAYERS,
  BLINK,
  EYES,
  MOUTHS,
  CHEEKS,
  CONFETTI,
  closedEye,
  upperLid,
  fullGeometry,
  peekGeometry,
  dense,
} from './frogPoses';
import useFrogClock from './useFrogClock';
import { useTheme } from '../../context/ThemeContext';

// The frog in a pose, with the face that goes with it.
//
// Built in layers, and only the layers that move are Animated views: the
// body, the head, the irises, a lid, an arm, a prop. Everything inside a layer
// is a static drawing that is painted once. All of them are driven by one
// clock (two for a frog that blinks), on the native driver — see
// useFrogClock for when it runs and frogPoses for what each pose does.
//
// `peek` draws only the head and hands, for a frog looking over the top edge of
// a card: the head is cut at the card's edge, the hands rest on it.

let seq = 0;

const ORDER = ['translateX', 'translateY', 'rotate', 'scale', 'scaleX', 'scaleY'];

// One layer's channels as an Animated style. Distances are in the drawing's
// units, so they are scaled to the frog's size here.
function animStyle(t, channels, k, extra) {
  if (!channels) return extra ? { transform: extra } : null;
  const style = {};
  const transform = [];
  for (const name of ORDER) {
    const frames = channels[name];
    if (!frames) continue;
    const { inputRange, outputRange } = dense(frames);
    const out =
      name === 'rotate'
        ? outputRange.map((v) => `${v.toFixed(2)}deg`)
        : name.startsWith('translate')
          ? outputRange.map((v) => v * k)
          : outputRange;
    transform.push({ [name]: t.interpolate({ inputRange, outputRange: out }) });
  }
  if (channels.opacity) style.opacity = t.interpolate(dense(channels.opacity));
  if (extra) transform.push(...extra);
  if (transform.length) style.transform = transform;
  return style;
}

const origin = (g, x, y) => ({ transformOrigin: [g.X(x), g.Y(y)] });

function Toes({ list, fill, c }) {
  return list.map((t) => (
    <Circle key={`${t.cx}-${t.cy}`} cx={t.cx} cy={t.cy} r={t.r} fill={fill} stroke={c.edge} strokeWidth={2} strokeOpacity={0.45} />
  ));
}

function Pads({ list, c }) {
  return toePads(list).map((t) => <Circle key={`${t.cx}-${t.cy}`} cx={t.cx} cy={t.cy} r={t.r} fill={c.pad} opacity={0.5} />);
}

function Spots({ list, c }) {
  return list.map((t) => <Ellipse key={`${t.cx}-${t.cy}`} cx={t.cx} cy={t.cy} rx={t.rx} ry={t.ry} fill={c.spot} opacity={0.45} />);
}

// A z drawn as a line rather than a letter: no font to wait for, the same on
// every phone.
const zPath = (x, y, fs) => {
  const w = fs * 0.55;
  return `M ${x} ${y - w} H ${x + w} L ${x} ${y} H ${x + w}`;
};

// The head, shared by the full frog and the peeking one.
function Head({ pose, g, c, uid, t, blinkT, layers, box }) {
  const face = FACE[pose];
  const open = face.eyes === 'open';
  const m = MOUTHS[face.mouth];
  const svg = { width: g.width, height: g.height, viewBox: g.viewBox };
  const k = g.k;

  const head = useMemo(() => animStyle(t, layers.head, k), [t, layers, k]);
  const iris = useMemo(() => animStyle(t, layers.iris, k), [t, layers, k]);
  const mouth = useMemo(() => animStyle(t, layers.mouth, k), [t, layers, k]);
  const tongue = useMemo(() => animStyle(t, layers.tongue, k), [t, layers, k]);
  const blink = useMemo(() => (face.blink ? blinkT.interpolate(dense(BLINK.frames)) : null), [face.blink, blinkT]);

  const lid = (e) => ({
    position: 'absolute',
    left: g.X(e.cx - e.rx),
    top: g.Y(e.cy - e.ry),
    width: (e.rx * 2) * k,
    height: (e.ry * 2) * k,
    borderRadius: e.rx * k,
    backgroundColor: c.lid,
    borderBottomWidth: Math.max(1, 2.4 * k),
    borderBottomColor: c.ink,
    transformOrigin: 'top',
    transform: [{ scaleY: blink }],
  });

  const animatedMouth = face.mouth === 'laugh' || face.mouth === 'snore';

  return (
    <Animated.View style={[box, origin(g, 98, 110), head]}>
      <Svg {...svg} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${uid}h`} cx="0.32" cy="0.2" r="0.95">
            <Stop offset="0" stopColor={c.bodyTop} />
            <Stop offset="1" stopColor={c.bodyLow} />
          </RadialGradient>
          <ClipPath id={`${uid}ch`}>
            <Path d={HEAD} />
            {EYE_BUMPS.map((b) => (
              <Circle key={b.cx} cx={b.cx} cy={b.cy} r={b.r} />
            ))}
          </ClipPath>
          {face.mouth === 'grin' ? (
            <ClipPath id={`${uid}cm`}>
              <Path d={m.fill} />
            </ClipPath>
          ) : null}
        </Defs>
        {EYE_BUMPS.map((b) => (
          <Circle key={b.cx} cx={b.cx} cy={b.cy} r={b.r} fill={`url(#${uid}h)`} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.5} />
        ))}
        <Path d={HEAD} fill={`url(#${uid}h)`} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.5} />
        <G clipPath={`url(#${uid}ch)`}>
          <Spots list={SPOTS_HEAD} c={c} />
        </G>
        <Ellipse {...MUZZLE} fill={c.muzzle} />
        {face.mouth === 'smile' ? (
          <>
            <Path d={m.line} stroke={c.edge} strokeWidth={3.4} strokeLinecap="round" fill="none" />
            <Path d={m.corners} stroke={c.edge} strokeWidth={2.4} strokeLinecap="round" fill="none" />
          </>
        ) : null}
        {face.mouth === 'grin' ? (
          <>
            <Path d={m.fill} fill={c.mouth} />
            <G clipPath={`url(#${uid}cm)`}>
              <Ellipse {...m.tongue} fill={c.tongue} />
            </G>
            <Path d={m.lip} stroke={c.edge} strokeWidth={3} strokeLinecap="round" fill="none" />
          </>
        ) : null}
        {face.mouth === 'pursed' ? (
          <>
            <Ellipse {...m.o} fill={c.mouth} />
            <Path d={m.shine} stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" opacity={0.5} fill="none" />
            <Path d={m.side} stroke={c.edge} strokeWidth={2.6} strokeLinecap="round" fill="none" />
          </>
        ) : null}
        {face.mouth === 'wavy' ? (
          <Path d={m.line} stroke={c.edge} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ) : null}
        {face.mouth === 'focus' ? <Path d={m.line} stroke={c.edge} strokeWidth={3.2} strokeLinecap="round" fill="none" /> : null}
        {NOSTRILS.map((n) => (
          <Circle key={n.cx} cx={n.cx} cy={n.cy} r={n.r} fill={c.edge} opacity={0.65} />
        ))}
        {open ? [EYES.near, EYES.far].map((e) => <Ellipse key={e.cx} cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} fill={c.eyeWhite} />) : null}
      </Svg>

      {animatedMouth ? (
        <Animated.View style={[box, origin(g, m.origin[0], m.origin[1]), mouth]}>
          <Svg {...svg}>
            {face.mouth === 'laugh' ? (
              <>
                <Defs>
                  <ClipPath id={`${uid}cm`}>
                    <Path d={m.fill} />
                  </ClipPath>
                </Defs>
                <Path d={m.fill} fill={c.mouth} />
                <G clipPath={`url(#${uid}cm)`}>
                  <Ellipse {...m.tongue} fill={c.tongue} />
                </G>
                <Path d={m.lip} stroke={c.edge} strokeWidth={3} strokeLinecap="round" fill="none" />
              </>
            ) : (
              <>
                <Ellipse {...m.outer} fill={c.mouth} />
                <Ellipse {...m.inner} fill={c.tongue} />
              </>
            )}
          </Svg>
        </Animated.View>
      ) : null}

      {face.mouth === 'focus' ? (
        <Animated.View style={[box, tongue]}>
          <Svg {...svg}>
            <Ellipse {...m.tongue} fill={c.tongue} stroke={c.mouth} strokeWidth={1.4} />
          </Svg>
        </Animated.View>
      ) : null}

      {open ? (
        <Animated.View style={[box, iris]}>
          <Svg {...svg}>
            <Defs>
              <RadialGradient id={`${uid}i`} cx="0.4" cy="0.34" r="0.82">
                <Stop offset="0" stopColor={c.iris} />
                <Stop offset="1" stopColor={c.pupil} />
              </RadialGradient>
            </Defs>
            {[EYES.near, EYES.far].map((e) => (
              <G key={e.cx}>
                <Circle cx={e.ix} cy={e.iy} r={e.ir} fill={`url(#${uid}i)`} />
                <Circle cx={e.ix} cy={e.iy} r={e.pr * (face.pupil || 1)} fill={c.pupil} />
                <Circle cx={e.ix - e.ir * 0.34} cy={e.iy - e.ir * 0.42} r={e.ir * 0.3} fill={c.glint} />
                <Circle cx={e.ix + e.ir * 0.4} cy={e.iy + e.ir * 0.34} r={e.ir * 0.15} fill={c.glint} opacity={0.6} />
              </G>
            ))}
          </Svg>
        </Animated.View>
      ) : null}

      {blink ? (
        <>
          <Animated.View style={lid(EYES.near)} />
          <Animated.View style={lid(EYES.far)} />
        </>
      ) : null}

      <Svg {...svg} style={StyleSheet.absoluteFill}>
        {open && face.lids ? (
          <Defs>
            {[EYES.near, EYES.far].map((e, i) => (
              <ClipPath key={e.cx} id={`${uid}l${i}`}>
                <Ellipse cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} />
              </ClipPath>
            ))}
          </Defs>
        ) : null}
        {open
          ? [EYES.near, EYES.far].map((e, i) => {
              const l = face.lids && face.lids[i];
              const u = l ? upperLid(e, l) : null;
              return (
                <G key={e.cx}>
                  {u ? (
                    <G clipPath={`url(#${uid}l${i})`}>
                      <G transform={`rotate(${u.tilt} ${u.ox} ${u.oy})`}>
                        <Rect x={u.x} y={u.top} width={u.width} height={u.height} fill={c.lid} />
                        <Path d={`M ${u.x} ${u.edgeY} L ${u.x1} ${u.edgeY}`} stroke={c.ink} strokeWidth={3.4} strokeLinecap="round" />
                      </G>
                    </G>
                  ) : null}
                  <Ellipse cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} fill="none" stroke={c.rim} strokeWidth={2} />
                </G>
              );
            })
          : [EYES.near, EYES.far].map((e) => {
              const ce = closedEye(e, face.eyes);
              return (
                <G key={e.cx}>
                  <Ellipse cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} fill={c.lid} stroke={c.rim} strokeWidth={2} />
                  <Path d={ce.line} stroke={c.ink} strokeWidth={ce.width} strokeLinecap="round" fill="none" />
                  {ce.lashes ? <Path d={ce.lashes} stroke={c.ink} strokeWidth={2.6} strokeLinecap="round" /> : null}
                </G>
              );
            })}
        {face.cheeks ? CHEEKS.map((ch) => <Ellipse key={ch.cx} {...ch} fill={c.blush} opacity={0.55} />) : null}
      </Svg>
    </Animated.View>
  );
}

// A piece that moves on its own: a full-box layer with its own small drawing.
function Piece({ g, style, children }) {
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: g.width, height: g.height }, style]}>
      <Svg width={g.width} height={g.height} viewBox={g.viewBox}>
        {children}
      </Svg>
    </Animated.View>
  );
}

function ZZ({ g, t, layers, c, spots }) {
  return spots.map(([x, y, fs], i) => (
    <Piece key={i} g={g} style={[origin(g, x + fs * 0.27, y - fs * 0.27), animStyle(t, layers[`zz${i}`], g.k)]}>
      <Path d={zPath(x, y, fs)} stroke={c.zz} strokeWidth={fs * 0.14} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Piece>
  ));
}

function Question({ g, t, layers, c, x, y, s }) {
  return (
    <Piece g={g} style={[origin(g, x + 8 * s, y + 14 * s), animStyle(t, layers.qmark, g.k)]}>
      <Path
        d={`M ${x} ${y + 6 * s} C ${x} ${y - 4 * s}, ${x + 18 * s} ${y - 4 * s}, ${x + 18 * s} ${y + 6 * s} C ${x + 18 * s} ${y + 13 * s}, ${x + 9 * s} ${y + 13 * s}, ${x + 9 * s} ${y + 21 * s}`}
        stroke={c.qmark}
        strokeWidth={5.5 * s}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={x + 9 * s} cy={y + 29 * s} r={3.4 * s} fill={c.qmark} />
    </Piece>
  );
}

function Drop({ g, t, layers, c }) {
  return (
    <Piece g={g} style={animStyle(t, layers.drop, g.k)}>
      <Path d="M 166 30 C 159 44, 163 53, 170 53 C 177 53, 181 44, 166 30 Z" fill={c.drop} stroke={c.dropEdge} strokeWidth={2} />
      <Path d="M 166 41 q -2 4 0 7" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.8} />
    </Piece>
  );
}

function Confetti({ g, t, layers, count, at, r }) {
  return CONFETTI.slice(0, count).map(([, , color, shape], i) => {
    const s = (shape === 'c' ? r * 2 : r * 1.6) * g.k;
    return (
      <Animated.View
        key={i}
        style={[
          {
            position: 'absolute',
            left: g.X(at[0]) - s / 2,
            top: g.Y(at[1]) - s / 2,
            width: s,
            height: s,
            borderRadius: shape === 'c' ? s / 2 : s * 0.2,
            backgroundColor: color,
          },
          animStyle(t, layers[`conf${i}`], g.k, shape === 'c' ? null : [{ rotate: `${i * 23}deg` }]),
        ]}
      />
    );
  });
}

function useFrogParts(pose, still) {
  const { theme } = useTheme();
  const c = useMemo(() => palette(theme.isDark), [theme.isDark]);
  const uid = useRef(`pf${(seq += 1)}`).current;
  const motion = MOTION[pose] || MOTION.sit;
  const t = useFrogClock(motion.period, { iterations: motion.iterations, rest: motion.rest, still });
  const blinkT = useFrogClock(BLINK.period, { still: still || !FACE[pose].blink });
  return { c, uid, motion, t, blinkT };
}

function PoseFrogBase({ pose = 'sit', size = 100, still = false, style }) {
  const { c, uid, motion, t, blinkT } = useFrogParts(pose, still);
  const g = useMemo(() => fullGeometry(size), [size]);
  const L = motion.layers;
  const box = { position: 'absolute', left: 0, top: 0, width: g.width, height: g.height };
  const svg = { width: g.width, height: g.height, viewBox: g.viewBox };

  const body = useMemo(() => animStyle(t, L.body, g.k), [t, L, g.k]);
  const ground = useMemo(() => animStyle(t, L.ground, g.k), [t, L, g.k]);
  const armN = useMemo(() => animStyle(t, L.armN, g.k), [t, L, g.k]);
  const armF = useMemo(() => animStyle(t, L.armF, g.k), [t, L, g.k]);

  // Which arms are lifted, and where they turn from.
  const raiseN = pose === 'wave' ? 148 : pose === 'cheer' ? 152 : 0;
  const raiseF = pose === 'cheer' ? -152 : 0;

  const nearArm = (
    <>
      <Path d={ARM_NEAR} fill={c.limb} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.6} />
      <Toes list={FRONT_TOES.slice(0, 3)} fill={c.limb} c={c} />
      <Pads list={FRONT_TOES.slice(0, 3)} c={c} />
    </>
  );
  const farArm = (
    <>
      <Path d={ARM_FAR} fill={c.haunchFar} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.6} />
      <Toes list={FRONT_TOES.slice(3)} fill={c.haunchFar} c={c} />
      <Pads list={FRONT_TOES.slice(3)} c={c} />
    </>
  );

  return (
    <View style={[{ width: g.width, height: g.height }, style]} pointerEvents="none">
      {pose === 'cheer' ? <Confetti g={g} t={t} layers={L} count={8} at={[98, 40]} r={4.5} /> : null}

      <Animated.View style={[box, origin(g, 100, 185), ground]}>
        <Svg {...svg}>
          <Ellipse {...GROUND} fill={c.ground} opacity={0.28} />
        </Svg>
      </Animated.View>

      <Animated.View style={[box, origin(g, 98, 186), body]}>
        <Svg {...svg} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`${uid}b`} cx="0.34" cy="0.22" r="0.92">
              <Stop offset="0" stopColor={c.bodyTop} />
              <Stop offset="1" stopColor={c.bodyLow} />
            </RadialGradient>
            <RadialGradient id={`${uid}y`} cx="0.44" cy="0.3" r="0.8">
              <Stop offset="0" stopColor={c.bellyTop} />
              <Stop offset="1" stopColor={c.bellyLow} />
            </RadialGradient>
            <ClipPath id={`${uid}cf`}>
              <Path d={HAUNCH_FAR} />
            </ClipPath>
            <ClipPath id={`${uid}cn`}>
              <Path d={HAUNCH_NEAR} />
            </ClipPath>
            <ClipPath id={`${uid}ct`}>
              <Path d={TORSO} />
            </ClipPath>
          </Defs>
          <Path d={HAUNCH_FAR} fill={c.haunchFar} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.5} />
          <G clipPath={`url(#${uid}cf)`}>
            <Spots list={SPOTS_FAR} c={c} />
          </G>
          <Toes list={BACK_TOES.slice(3)} fill={c.haunchFar} c={c} />
          <Path d={HAUNCH_NEAR} fill={c.haunch} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.55} />
          <G clipPath={`url(#${uid}cn)`}>
            <Spots list={SPOTS_NEAR} c={c} />
          </G>
          <Toes list={BACK_TOES.slice(0, 3)} fill={c.haunch} c={c} />
          <Pads list={BACK_TOES} c={c} />
          <Path d={TORSO} fill={`url(#${uid}b)`} stroke={c.edge} strokeWidth={2.6} strokeOpacity={0.55} />
          <G clipPath={`url(#${uid}ct)`}>
            <Path d={SHADE} fill={c.shade} opacity={0.45} />
            <Path d={SHEEN} fill={c.sheen} opacity={0.38} />
          </G>
          <Ellipse {...BELLY} fill={`url(#${uid}y)`} stroke={c.edge} strokeWidth={2} strokeOpacity={0.3} />
          {pose === 'list' ? (
            <G transform="rotate(-6 97 140)">
              <Rect x={66} y={104} width={62} height={76} rx={6} fill={c.paper} stroke={c.edge} strokeWidth={2} />
              <Path d="M 77 121 h 26 M 77 136 h 34 M 77 151 h 22" stroke={c.paperInk} strokeWidth={4.4} strokeLinecap="round" />
              <Rect x={107} y={115} width={12} height={12} rx={3} fill="none" stroke={c.check} strokeWidth={2.6} />
            </G>
          ) : null}
          {raiseF ? null : farArm}
          {raiseN ? null : nearArm}
        </Svg>

        {raiseF ? (
          <Animated.View style={[box, origin(g, 150, 118), armF]}>
            <Svg {...svg}>
              <G transform={`rotate(${raiseF} 150 118)`}>{farArm}</G>
            </Svg>
          </Animated.View>
        ) : null}
        {raiseN ? (
          <Animated.View style={[box, origin(g, 50, 116), armN]}>
            <Svg {...svg}>
              <G transform={`rotate(${raiseN} 50 116)`}>{nearArm}</G>
            </Svg>
          </Animated.View>
        ) : null}

        {pose === 'list' ? (
          <Piece g={g} style={[origin(g, 111, 118), animStyle(t, L.check, g.k)]}>
            <G transform="rotate(-6 97 140)">
              <Path d="M 108 121 l 4 4 l 9 -11" stroke={c.check} strokeWidth={3.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </G>
          </Piece>
        ) : null}

        <Head pose={pose} g={g} c={c} uid={uid} t={t} blinkT={blinkT} layers={L} box={box} />

        {pose === 'wave' ? (
          <Piece g={g} style={animStyle(t, L.lines, g.k)}>
            <Path d="M -10 36 Q -16 50, -10 64" stroke={c.wave} strokeWidth={4} strokeLinecap="round" fill="none" />
            <Path d="M -4 26 Q -14 50, -4 74" stroke={c.wave} strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.5} />
          </Piece>
        ) : null}
        {pose === 'search' ? (
          <Piece g={g} style={[origin(g, 62, 165), animStyle(t, L.lens, g.k)]}>
            <Path d="M 70 150 L 52 180" stroke={c.edge} strokeWidth={11} strokeLinecap="round" />
            <Circle cx={82} cy={126} r={25} fill={c.lensGlass} stroke={c.lensRim} strokeWidth={7.5} />
            <Path d="M 68 117 Q 74 108, 85 107" stroke="#FFFFFF" strokeWidth={4.2} strokeLinecap="round" fill="none" opacity={0.85} />
          </Piece>
        ) : null}
        {pose === 'sleep' ? (
          <ZZ
            g={g}
            t={t}
            layers={L}
            c={c}
            spots={[
              [150, 10, 30],
              [172, -8, 24],
              [190, -22, 18],
            ]}
          />
        ) : null}
        {pose === 'oops' ? (
          <>
            <Question g={g} t={t} layers={L} c={c} x={-12} y={-6} s={1.25} />
            <Drop g={g} t={t} layers={L} c={c} />
          </>
        ) : null}
      </Animated.View>
    </View>
  );
}

// Toes resting on the card's edge.
const HANDS = {
  near: [
    [34, 108, 10],
    [50, 112, 10.5],
    [66, 110, 10],
  ],
  far: [
    [130, 110, 10],
    [146, 112, 10.5],
    [162, 108, 10],
  ],
  wave: [
    [14, 66, 8],
    [8, 54, 8.5],
    [16, 44, 8],
  ],
  cheerN: [
    [14, 40, 8],
    [6, 28, 8.5],
    [18, 18, 8],
  ],
  cheerF: [
    [178, 40, 8],
    [186, 28, 8.5],
    [174, 18, 8],
  ],
  lens: [
    [178, 108, 9],
    [190, 114, 9],
    [186, 100, 8.5],
  ],
};

function Hand({ list, c }) {
  return list.map(([x, y, r]) => (
    <G key={`${x}-${y}`}>
      <Circle cx={x} cy={y} r={r} fill={c.limb} stroke={c.edge} strokeWidth={2} />
      <Circle cx={x - r * 0.18} cy={y - r * 0.34} r={r * 0.46} fill={c.pad} opacity={0.7} />
    </G>
  ));
}

// The frog looking over a card. Place it so its top is `headTop` above where
// its head should start — or simply use peekGeometry(width).above as the room
// to leave over the card, and put it at top: -headTop of that room.
function PeekFrogBase({ pose = 'sit', width = 80, still = false, style }) {
  const { c, uid, motion, t, blinkT } = useFrogParts(pose, still);
  const g = useMemo(() => peekGeometry(width), [width]);
  const L = useMemo(() => ({ ...motion.layers, ...(PEEK_LAYERS[pose] || {}) }), [motion, pose]);
  const box = { position: 'absolute', left: 0, top: 0, width: g.width, height: g.height };
  const svg = { width: g.width, height: g.height, viewBox: g.viewBox };
  const armN = useMemo(() => animStyle(t, L.armN, g.k), [t, L, g.k]);
  const armF = useMemo(() => animStyle(t, L.armF, g.k), [t, L, g.k]);
  const hand = useMemo(() => animStyle(t, L.hand, g.k), [t, L, g.k]);

  const farHand = pose === 'search' ? HANDS.lens : HANDS.far;

  return (
    <View style={[{ width: g.width, height: g.height }, style]} pointerEvents="none">
      {/* Cut at the card's edge: what is below it is behind the card. */}
      <View style={{ position: 'absolute', left: 0, top: 0, width: g.width, height: g.edge, overflow: 'hidden' }}>
        <Head pose={pose} g={g} c={c} uid={uid} t={t} blinkT={blinkT} layers={L} box={box} />
      </View>

      {pose === 'cheer' ? <Confetti g={g} t={t} layers={L} count={6} at={[98, 30]} r={5} /> : null}
      {pose === 'sleep' ? (
        <ZZ
          g={g}
          t={t}
          layers={L}
          c={c}
          spots={[
            [150, 10, 32],
            [174, -10, 26],
          ]}
        />
      ) : null}
      {pose === 'oops' ? (
        <>
          <Question g={g} t={t} layers={L} c={c} x={-16} y={-14} s={1.1} />
          <Drop g={g} t={t} layers={L} c={c} />
        </>
      ) : null}
      {pose === 'search' ? (
        <Piece g={g} style={[origin(g, 170, 100), animStyle(t, L.lens, g.k)]}>
          <Path d="M 172 96 L 186 112" stroke={c.edge} strokeWidth={10} strokeLinecap="round" />
          <Circle cx={158} cy={80} r={21} fill={c.lensGlass} stroke={c.lensRim} strokeWidth={7} />
          <Path d="M 146 72 Q 151 65, 160 64" stroke="#FFFFFF" strokeWidth={3.6} strokeLinecap="round" fill="none" opacity={0.85} />
        </Piece>
      ) : null}
      {pose === 'list' ? (
        <>
          <Svg {...svg} style={StyleSheet.absoluteFill}>
            <G transform="rotate(-8 98 100)">
              <Rect x={76} y={86} width={44} height={30} rx={4} fill={c.paper} stroke={c.edge} strokeWidth={2} />
              <Path d="M 84 96 h 18 M 84 106 h 24" stroke={c.paperInk} strokeWidth={3.6} strokeLinecap="round" />
            </G>
          </Svg>
          <Piece g={g} style={[origin(g, 109, 93), animStyle(t, L.check, g.k)]}>
            <G transform="rotate(-8 98 100)">
              <Path d="M 104 96 l 3 3 l 7 -8" stroke={c.check} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </G>
          </Piece>
        </>
      ) : null}

      {pose === 'wave' ? (
        <Animated.View style={[box, origin(g, 30, 100), hand]}>
          <Svg {...svg}>
            <Hand list={HANDS.wave} c={c} />
          </Svg>
        </Animated.View>
      ) : null}
      {pose === 'cheer' ? (
        <>
          <Animated.View style={[box, origin(g, 30, 60), armN]}>
            <Svg {...svg}>
              <Hand list={HANDS.cheerN} c={c} />
            </Svg>
          </Animated.View>
          <Animated.View style={[box, origin(g, 170, 60), armF]}>
            <Svg {...svg}>
              <Hand list={HANDS.cheerF} c={c} />
            </Svg>
          </Animated.View>
        </>
      ) : (
        <Svg {...svg} style={StyleSheet.absoluteFill}>
          {pose === 'wave' ? null : <Hand list={HANDS.near} c={c} />}
          <Hand list={farHand} c={c} />
        </Svg>
      )}
    </View>
  );
}

// Memoised: a screen re-rendering around a frog must not rebuild its motion.
const PoseFrog = React.memo(PoseFrogBase);
export default PoseFrog;
export const PeekFrog = React.memo(PeekFrogBase);
