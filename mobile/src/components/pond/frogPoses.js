// The frog's poses, as data.
//
// Each pose is a face and a motion. The face is what it feels — eyes, lids,
// mouth, cheeks — and the motion is what it does about it. They live here,
// away from the drawing, so the parts that go wrong on a phone without anyone
// noticing on a screenshot can be tested: an iris sliding out of its eye, a
// pose that ends somewhere other than where it rests.
//
// Brows are gone on purpose. Over closed eyes they read as a see-through line
// fading into the background, which is what was reported; a lid lowered and
// tilted over the eye says the same thing and is a solid shape.
//
// Every motion runs on one clock per frog, 0 to 1 over the pose's period, and
// every moving part is an interpolation of that clock. On the native driver
// that is one timer on the UI thread and no JavaScript per frame. Native
// interpolation is linear only, so the easing is baked into the key frames by
// `dense` instead.

export const POSES = ['sit', 'wave', 'cheer', 'list', 'sleep', 'search', 'oops'];

// Where the eyes are in the 200-box drawing (frogShapes, with the turn in).
export const EYES = {
  near: { cx: 57, cy: 40, rx: 23, ry: 25, ix: 59.5, iy: 43.5, ir: 15, pr: 8.5 },
  far: { cx: 130, cy: 42, rx: 21, ry: 22.5, ix: 132.5, iy: 45.5, ir: 13.6, pr: 7.8 },
};

// lids: [near, far], each [how far down from the top of the eye, tilt in
// degrees] or null. Tilted towards the nose reads as focus; away from it,
// as worry.
export const FACE = {
  sit: { eyes: 'open', pupil: 1, blink: true, mouth: 'smile', cheeks: false },
  wave: { eyes: 'open', pupil: 1.05, blink: true, mouth: 'grin', cheeks: true },
  cheer: { eyes: 'happy', mouth: 'laugh', cheeks: true },
  list: { eyes: 'open', pupil: 0.95, lids: [[13, 4], [13, -4]], mouth: 'focus', cheeks: false },
  sleep: { eyes: 'sleep', mouth: 'snore', cheeks: true },
  search: { eyes: 'open', pupil: 1.15, lids: [null, [17, -7]], mouth: 'pursed', cheeks: false },
  oops: { eyes: 'open', pupil: 0.75, lids: [[11, -16], [11, 16]], mouth: 'wavy', cheeks: false },
};

export const MOUTHS = {
  smile: { line: 'M 62 77 C 76 90, 110 90, 124 77', corners: 'M 58 74 q 2 4 6 4 M 128 74 q -2 4 -6 4' },
  grin: {
    fill: 'M 56 74 C 64 102, 130 102, 138 74 C 122 86, 72 86, 56 74 Z',
    tongue: { cx: 96, cy: 94, rx: 22, ry: 9 },
    lip: 'M 56 74 C 72 86, 122 86, 138 74',
  },
  laugh: {
    fill: 'M 50 72 C 56 116, 136 116, 144 72 C 124 84, 70 84, 50 72 Z',
    tongue: { cx: 97, cy: 104, rx: 27, ry: 12 },
    lip: 'M 50 72 C 70 84, 124 84, 144 72',
    origin: [97, 74],
  },
  snore: { outer: { cx: 92, cy: 88, rx: 7.5, ry: 6 }, inner: { cx: 92, cy: 90.5, rx: 4.5, ry: 2.6 }, origin: [92, 88] },
  pursed: { o: { cx: 104, cy: 87, rx: 7, ry: 6.6 }, shine: 'M 99 83 q 3 -2 6 -1', side: 'M 72 82 q 8 3 16 2' },
  wavy: { line: 'M 64 87 Q 71 80, 78 87 Q 85 94, 92 87 Q 99 80, 106 87 Q 113 94, 120 86' },
  focus: { line: 'M 70 82 Q 90 92, 112 81', tongue: { cx: 111, cy: 86, rx: 5.5, ry: 4.6 } },
};

export const CHEEKS = [
  { cx: 45, cy: 80, rx: 10, ry: 5.5 },
  { cx: 139, cy: 82, rx: 9, ry: 5 },
];

// A closed eye is a lid with one line on it: up for laughing (^), down for
// sleeping, with lashes.
export function closedEye(e, kind) {
  const x0 = e.cx - e.rx + 5;
  const x1 = e.cx + e.rx - 5;
  const cy = e.cy;
  if (kind === 'happy') return { line: `M ${x0} ${cy + 6} Q ${e.cx} ${cy - 12}, ${x1} ${cy + 6}`, width: 6, lashes: null };
  return {
    line: `M ${x0} ${cy + 1} Q ${e.cx} ${cy + 13}, ${x1} ${cy + 1}`,
    width: 4.6,
    lashes: `M ${x0 + 3} ${cy + 5} l -4 5 M ${e.cx} ${cy + 8} l 0 6 M ${x1 - 3} ${cy + 5} l 4 5`,
  };
}

// A lid lowered over the top of an open eye, drawn as a band of head colour
// with a dark edge, turned about the middle of that edge.
export function upperLid(e, lid) {
  const [h, tilt] = lid;
  const y = e.cy - e.ry + h;
  const x0 = e.cx - e.rx - 8;
  const x1 = e.cx + e.rx + 8;
  return { x: x0, top: e.cy - e.ry - 30, width: x1 - x0, height: 30 + h, edgeY: y, x1, tilt, ox: e.cx, oy: y };
}

// ------------------------------------------------------------------ geometry

// The full frog is drawn in a box wider than the 200-box, so a prop, a wave or
// a confetto has room to go without being clipped.
export function fullGeometry(size) {
  const k = size / 248;
  return {
    k,
    width: size,
    height: 238 * k,
    viewBox: '-24 -30 248 238',
    X: (x) => (x + 24) * k,
    Y: (y) => (y + 30) * k,
  };
}

// A frog looking over the top edge of a card: head and hands only. The card's
// edge is at y 104 of the drawing, the head starts at 11.
export const PEEK_EDGE = 104;
export function peekGeometry(width) {
  const k = width / 236;
  return {
    k,
    width,
    height: 160 * k,
    viewBox: '-20 -36 236 160',
    edge: 140 * k,
    headTop: 47 * k,
    above: 93 * k,
    X: (x) => (x + 20) * k,
    Y: (y) => (y + 36) * k,
  };
}

// ------------------------------------------------------------------- frames

export function valueAt(frames, t) {
  if (t <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i += 1) {
    const [t1, v1] = frames[i];
    const [t0, v0] = frames[i - 1];
    if (t === t1) {
      // At a jump, the frame after it.
      let j = i;
      while (j + 1 < frames.length && frames[j + 1][0] === t1) j += 1;
      return frames[j][1];
    }
    if (t < t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  }
  return frames[frames.length - 1][1];
}

// Key frames to an interpolation the native driver can run: linear between
// many points, eased in and out between the key frames themselves.
export function dense(frames, steps = 5) {
  const inputRange = [frames[0][0]];
  const outputRange = [frames[0][1]];
  for (let i = 1; i < frames.length; i += 1) {
    const t0 = inputRange[inputRange.length - 1];
    const v0 = outputRange[outputRange.length - 1];
    let [t1, v1] = frames[i];
    if (t1 - t0 < 1e-6) {
      // A jump. Native interpolation needs time to go forward.
      inputRange.push(t0 + 1e-5);
      outputRange.push(v1);
      continue;
    }
    if (v1 === v0) {
      inputRange.push(t1);
      outputRange.push(v1);
      continue;
    }
    for (let s = 1; s <= steps; s += 1) {
      inputRange.push(s === steps ? t1 : t0 + ((t1 - t0) * s) / steps);
      outputRange.push(s === steps ? v1 : v0 + ((v1 - v0) * (1 - Math.cos((Math.PI * s) / steps))) / 2);
    }
  }
  return { inputRange, outputRange };
}

// The same loop, started `phase` of the way later.
export function wrap(frames, phase) {
  const from = 1 - phase;
  const out = [[0, valueAt(frames, from)]];
  for (const [t, v] of frames) if (t > from && t <= 1) out.push([t - from, v]);
  out.push([phase, frames[0][1]]);
  for (const [t, v] of frames) if (t > 0 && t < from) out.push([t + phase, v]);
  out.push([1, valueAt(frames, from)]);
  return out;
}

// The same frames squeezed into the time after `delay`.
function late(frames, delay) {
  const out = delay > 0 ? [[0, frames[0][1]]] : [];
  for (const [t, v] of frames) out.push([delay + t * (1 - delay), v]);
  return out;
}

const loop3 = (a, b) => [
  [0, a],
  [0.5, b],
  [1, a],
];

// ------------------------------------------------------------------- motion

const breathe = (y = 1.03, x = 1.012) => ({ scaleY: loop3(1, y), scaleX: loop3(1, x) });

export const BLINK = {
  period: 4800,
  frames: [
    [0, 0],
    [0.88, 0],
    [0.91, 1],
    [0.93, 1],
    [0.97, 0],
    [1, 0],
  ],
};

export const CONFETTI = [
  [-48, -36, '#E9B949', 'c'],
  [52, -44, '#3DBE9B', 'r'],
  [-30, -62, '#DB2777', 'r'],
  [36, -66, '#3B82F6', 'c'],
  [-62, -6, '#3DBE9B', 'r'],
  [66, -10, '#E9B949', 'c'],
  [0, -74, '#F2907F', 'c'],
  [-14, -50, '#3B82F6', 'r'],
];

function confettiLayers() {
  const out = {};
  CONFETTI.forEach(([dx, dy], i) => {
    const d = i * 0.028;
    out[`conf${i}`] = {
      opacity: late([[0, 0], [0.12, 1], [0.45, 1], [1, 0]], d),
      translateX: late([[0, 0], [0.45, dx], [1, dx]], d),
      translateY: late([[0, 0], [0.45, dy], [1, dy + 46]], d),
      scale: late([[0, 0.4], [0.45, 1], [1, 1]], d),
    };
  });
  return out;
}

function zzLayers(count) {
  const out = {};
  for (let i = 0; i < count; i += 1) {
    const p = i / count;
    out[`zz${i}`] = {
      opacity: wrap([[0, 0], [0.2, 1], [0.8, 0.6], [1, 0]], p),
      translateX: wrap([[0, 0], [1, 20]], p),
      translateY: wrap([[0, 0], [1, -34]], p),
      scale: wrap([[0, 0.6], [1, 1.15]], p),
    };
  }
  return out;
}

const wig = (a) => [
  [0, a],
  [0.25, -a],
  [0.5, a],
  [0.75, -a],
  [1, a],
];

// period: ms for one run of the clock. iterations: -1 loops while on screen.
// rest: where on the clock a still frog stands — chosen so a still frog is
// still clearly in its pose (the slip ticked, the z's up).
export const MOTION = {
  sit: { period: 3600, iterations: -1, rest: 0, layers: { body: breathe() } },
  wave: {
    period: 2600,
    iterations: -1,
    rest: 0,
    layers: {
      body: breathe(1.02, 1.008),
      armN: { rotate: [[0, 0], [0.12, -18], [0.24, 12], [0.36, -18], [0.48, 8], [0.6, 0], [1, 0]] },
      lines: { opacity: [[0, 0], [0.1, 1], [0.45, 1], [0.55, 0], [1, 0]] },
      head: { rotate: [[0, 0], [0.2, -4], [0.4, -4], [0.6, 0], [1, 0]] },
    },
  },
  cheer: {
    period: 1800,
    iterations: 2,
    rest: 1,
    layers: {
      body: {
        translateY: [[0, 0], [0.22, 0], [0.42, -16], [0.62, 0], [1, 0]],
        scaleX: [[0, 1], [0.1, 1.05], [0.22, 1], [0.42, 0.98], [0.62, 1.05], [0.75, 1], [1, 1]],
        scaleY: [[0, 1], [0.1, 0.95], [0.22, 1], [0.42, 1.03], [0.62, 0.95], [0.75, 1], [1, 1]],
      },
      ground: { scale: [[0, 1], [0.22, 1], [0.42, 0.8], [0.62, 1], [1, 1]], opacity: [[0, 1], [0.22, 1], [0.42, 0.6], [0.62, 1], [1, 1]] },
      armN: { rotate: wig(-9) },
      armF: { rotate: wig(9) },
      mouth: { scaleY: wig(0.9).map(([t, v]) => [t, v < 0 ? 1.08 : 0.9]) },
      ...confettiLayers(),
    },
  },
  list: {
    period: 3600,
    iterations: -1,
    rest: 0.5,
    layers: {
      body: breathe(),
      iris: {
        translateX: [[0, 0], [0.08, 0], [0.18, -1.5], [0.52, -1.5], [0.62, 0], [1, 0]],
        translateY: [[0, 0], [0.08, 0], [0.18, 5], [0.52, 5], [0.62, 0], [1, 0]],
      },
      head: {
        rotate: [[0, 0], [0.08, 0], [0.18, 3], [0.52, 3], [0.62, 0], [1, 0]],
        translateY: [[0, 0], [0.08, 0], [0.18, 2], [0.52, 2], [0.62, 0], [1, 0]],
      },
      tongue: { opacity: [[0, 0], [0.12, 0], [0.2, 1], [0.5, 1], [0.58, 0], [1, 0]] },
      check: { opacity: [[0, 0], [0.24, 0], [0.4, 1], [0.92, 1], [1, 0]], scale: [[0, 0.5], [0.24, 0.5], [0.4, 1], [1, 1]] },
    },
  },
  sleep: {
    period: 3600,
    iterations: -1,
    rest: 0.45,
    layers: {
      body: breathe(1.05, 1.02),
      head: { rotate: loop3(0, 3.5), translateY: loop3(0, 2) },
      mouth: { scaleX: loop3(0.6, 1.15), scaleY: loop3(0.55, 1.2) },
      ...zzLayers(3),
    },
  },
  search: {
    period: 3400,
    iterations: -1,
    rest: 0,
    layers: {
      body: breathe(),
      lens: { translateX: loop3(-12, 18), translateY: loop3(2, -4), rotate: loop3(-5, 6) },
      iris: { translateX: loop3(-4, 3.5), translateY: loop3(2, 1) },
    },
  },
  oops: {
    period: 3000,
    iterations: -1,
    rest: 0.35,
    layers: {
      body: breathe(),
      head: { rotate: loop3(-5, 5) },
      iris: { translateX: [[0, -4], [0.4, -4], [0.5, 4], [0.9, 4], [1, -4]], translateY: [[0, -4], [1, -4]] },
      qmark: {
        translateY: [[0, 0], [0.25, -6], [0.5, 0], [0.75, -6], [1, 0]],
        rotate: [[0, -6], [0.25, 6], [0.5, -6], [0.75, 6], [1, -6]],
      },
      drop: {
        opacity: [[0, 0], [0.2, 0], [0.3, 1], [0.85, 1], [1, 0]],
        translateX: [[0, 0], [0.2, 0], [0.85, 2], [1, 2]],
        translateY: [[0, -4], [0.2, -4], [0.85, 22], [1, 26]],
      },
    },
  },
};

// The same poses looking over a card: no body to move, and the hands and the
// lens have less room.
export const PEEK_LAYERS = {
  wave: { hand: MOTION.wave.layers.armN },
  search: { lens: { translateX: loop3(-8, 4), translateY: loop3(0, -6), rotate: loop3(-8, 6) } },
  sleep: zzLayers(2),
};

// How far towards the edge of its eye an iris gets, over the whole motion:
// 1 is the edge. Used by the tests; the iris layer is not clipped to the eye,
// so the motion is what has to keep it inside.
export function irisReach(pose, eye) {
  const ch = MOTION[pose].layers.iris || {};
  const xs = ch.translateX || [[0, 0], [1, 0]];
  const ys = ch.translateY || [[0, 0], [1, 0]];
  const times = [...new Set([...xs, ...ys].map((f) => f[0]))];
  let worst = 0;
  for (const t of times) {
    const dx = valueAt(xs, t);
    const dy = valueAt(ys, t);
    for (let a = 0; a < 360; a += 10) {
      const r = (a * Math.PI) / 180;
      const x = eye.ix + dx + eye.ir * Math.cos(r);
      const y = eye.iy + dy + eye.ir * Math.sin(r);
      worst = Math.max(worst, ((x - eye.cx) / eye.rx) ** 2 + ((y - eye.cy) / eye.ry) ** 2);
    }
  }
  return worst;
}
