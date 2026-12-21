// What the opening scene is made of, and when each thing happens. Pure data,
// the same on every launch, so the component only has to draw and move it.
//
// The scene is drawn on a 390 × 844 stage, the size the canvas uses, and the
// stage is scaled to cover the phone.

export const W = 390;
export const H = 844;
export const HZ = 448; // the horizon
export const MOON = { x: 262, y: 150, r: 21 };
export const DROP = { x: 195, y: 640 }; // where the drop lands

// One clock runs the whole opening. It is longer than the opening itself so
// the last rings can finish spreading while the app fades in under them.
export const TOTAL = 3400;
export const T = {
  fadeIn: 280,
  dropStart: 300,
  impact: 780,
  splashEnd: 1380,
  leafStart: 980,
  leafSettled: 1800,
  leaf2Start: 1120,
  nameStart: 1350,
  nameDone: 2050,
  handOver: 2450,
};
export const EXIT_MS = 350;

export const at = (ms) => Math.min(1, Math.max(0, ms / TOTAL));

// Holds `values[0]` until `from`, walks through the values evenly to `to`,
// then holds the last one. For Animated.interpolate on the one clock.
export function between(from, to, values) {
  const a = at(from);
  const b = at(to);
  const n = values.length - 1;
  const inputRange = [0];
  const outputRange = [values[0]];
  values.forEach((v, i) => {
    const x = a + ((b - a) * i) / Math.max(1, n);
    if (x > inputRange[inputRange.length - 1]) {
      inputRange.push(x);
      outputRange.push(v);
    } else {
      outputRange[outputRange.length - 1] = v;
    }
  });
  if (inputRange[inputRange.length - 1] < 1) {
    inputRange.push(1);
    outputRange.push(values[n]);
  }
  return { inputRange, outputRange };
}

export const sample = (fn, n = 14) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));

// Fixed points in time, [ms, value], held before the first and after the last.
export function keyed(points) {
  const inputRange = [0];
  const outputRange = [points[0][1]];
  points.forEach(([ms, v]) => {
    const x = at(ms);
    if (x > inputRange[inputRange.length - 1]) {
      inputRange.push(x);
      outputRange.push(v);
    } else {
      outputRange[outputRange.length - 1] = v;
    }
  });
  if (inputRange[inputRange.length - 1] < 1) {
    inputRange.push(1);
    outputRange.push(points[points.length - 1][1]);
  }
  return { inputRange, outputRange };
}

// Under gravity: slow at first, fastest at the water.
export function fallCurve(height) {
  return between(T.dropStart, T.impact, sample((u) => height * (1 - u * u) + 0));
}

// A droplet thrown up out of the splash: up to `peak`, back down past the
// surface to `land`.
export function arcCurve(peak, land, from = T.impact, to = T.splashEnd) {
  const up = 0.42;
  return between(from, to, sample((u) => {
    if (u <= up) {
      const k = u / up;
      return peak * (1 - (1 - k) * (1 - k));
    }
    const k = (u - up) / (1 - up);
    return peak + (land - peak) * k * k;
  }, 16));
}

// A loop: a sine of amplitude `amp`, `phase` of a turn ahead, sampled finely
// enough that the native driver's straight segments do not show.
export function sineRange(phase, amp, offset = 0, n = 16) {
  return {
    inputRange: sample((u) => u, n),
    outputRange: sample((u) => offset + amp * Math.sin(2 * Math.PI * (u + phase)), n),
  };
}

const round = (v) => Math.round(v * 10) / 10;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const span = (r, a, b) => a + (b - a) * r();

export function stars() {
  const r = rng(5);
  const out = [];
  for (let i = 0; i < 80; i += 1) {
    const x = span(r, 4, 386);
    const y = span(r, 6, 400);
    const size = span(r, 0.45, 1.25);
    const o = span(r, 0.25, 0.9) * (1 - y / 520);
    const group = i % 3;
    if (Math.hypot(x - MOON.x, y - MOON.y) > 70) out.push({ x, y, r: size, o, group });
  }
  return out;
}

// The moon's path on the water: short streaks, wider and fainter toward you.
export function glade() {
  const r = rng(9);
  return Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    const w = (6 + t * 62) * span(r, 0.6, 1.2);
    return {
      x: MOON.x + span(r, -1, 1) * (4 + t * 18) - w / 2,
      y: HZ + 8 + t ** 1.25 * 330,
      w,
      h: 1.1 + t * 1.6,
      o: (0.75 * (1 - t) + 0.12) * span(r, 0.6, 1),
      group: i % 3,
    };
  });
}

// Faint crests on the surface, closer together toward the horizon.
export function crests() {
  const r = rng(13);
  return Array.from({ length: 54 }, (_, i) => {
    const t = (i + r()) / 54;
    return {
      x: span(r, -40, 390),
      y: HZ + 6 + t ** 1.7 * 390,
      w: span(r, 18, 120) * (0.35 + t),
      h: 0.8 + t * 1.4,
      o: span(r, 0.035, 0.1),
      group: i % 3,
    };
  });
}

export function shorePath() {
  const r = rng(7);
  const pts = [[-10, HZ]];
  let x = -10;
  while (x < 402) {
    const base = HZ - 9 - 6 * Math.sin(x / 41) - 3 * Math.sin(x / 13 + 1);
    if (r() < 0.55) {
      const h = span(r, 5, 22) * (x > 60 && x < 150 ? 1.25 : 1);
      const w = span(r, 2.5, 4.5);
      pts.push([x - w, base], [x - w * 0.35, base - h * 0.55], [x - w * 0.15, base - h * 0.55], [x, base - h],
        [x + w * 0.15, base - h * 0.55], [x + w * 0.35, base - h * 0.55], [x + w, base]);
      x += w * 2 + span(r, 0, 3);
    } else {
      pts.push([x, base]);
      x += 3;
    }
  }
  pts.push([402, HZ]);
  return `M${pts.map(([a, b]) => `${round(a)} ${round(b)}`).join(' L')} Z`;
}

export function hillsPath() {
  return `M-10 ${HZ} Q40 ${HZ - 30} 95 ${HZ - 22} T205 ${HZ - 26} T300 ${HZ - 18} T400 ${HZ - 28} L400 ${HZ} Z`;
}


// A lily pad seen from above, centred on 0,0: a slightly uneven edge and a
// narrow notch running in to the middle.
export function leafPath(radius, notch, seed, n = 120) {
  const r = rng(seed);
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  const gap = (11 * Math.PI) / 180;
  const a0 = (notch * Math.PI) / 180 + gap;
  const tip = radius * 0.06;
  let d = `M${round(tip * Math.cos((notch * Math.PI) / 180))} ${round(tip * Math.sin((notch * Math.PI) / 180))}`;
  for (let i = 0; i <= n; i += 1) {
    const a = a0 + ((2 * Math.PI - 2 * gap) * i) / n;
    const rr = radius * (1 + 0.012 * Math.sin(7 * a + ph[0]) + 0.008 * Math.sin(13 * a + ph[1]) + 0.006 * Math.sin(23 * a + ph[2]));
    d += ` L${round(rr * Math.cos(a))} ${round(rr * Math.sin(a))}`;
  }
  return `${d} Z`;
}

export function leafVeins(radius, notch, seed) {
  const r = rng(seed + 40);
  const n0 = (notch * Math.PI) / 180;
  const main = [];
  const forks = [];
  for (let i = 0; i < 17; i += 1) {
    const a = n0 + (18 * Math.PI) / 180 + ((2 * Math.PI - (36 * Math.PI) / 180) * i) / 16;
    const bend = span(r, -0.12, 0.12);
    main.push({
      d: `M0 0 Q${round(radius * 0.5 * Math.cos(a + bend))} ${round(radius * 0.5 * Math.sin(a + bend))} ${round(radius * 0.93 * Math.cos(a))} ${round(radius * 0.93 * Math.sin(a))}`,
      w: i % 2 === 0 ? 1.9 : 1.3,
    });
    [-1, 1].forEach((s) => {
      const fa = a + s * span(r, 0.09, 0.16);
      const fx = radius * 0.64 * Math.cos(a + bend * 0.8);
      const fy = radius * 0.64 * Math.sin(a + bend * 0.8);
      forks.push(`M${round(fx)} ${round(fy)} L${round(radius * 0.95 * Math.cos(fa))} ${round(radius * 0.95 * Math.sin(fa))}`);
    });
  }
  const spots = Array.from({ length: 7 }, () => {
    const a = span(r, 0, 6.28);
    const rr = span(r, 0.25, 0.85) * radius;
    return { x: rr * Math.cos(a), y: rr * Math.sin(a), r: span(r, 2, 6) };
  });
  const beads = [[0.38, -0.22, 3.4], [-0.2, 0.42, 2.6], [0.12, 0.6, 2]].map(([x, y, b]) => ({ x: x * radius, y: y * radius, r: b }));
  return { main, forks, spots, beads };
}

export function splashDrops() {
  return [[-34, -26, 2.2], [-22, -40, 2.6], [-9, -46, 2], [8, -44, 2.4], [21, -38, 2.1], [33, -24, 2.3], [-44, -12, 1.6], [45, -14, 1.7], [0, -30, 1.5]]
    .map(([dx, dy, r]) => ({ dx, dy, r }));
}

export function reeds(side) {
  const r = rng(side === 'L' ? 11 : 13);
  return Array.from({ length: side === 'L' ? 9 : 6 }, () => {
    const bx = side === 'L' ? span(r, -6, 54) : span(r, 338, 398);
    const top = span(r, 560, 690);
    const lean = span(r, -14, 14);
    const w = span(r, 2.2, 3.6);
    const head = r() < 0.5 ? { x: bx + lean * 0.85 - 3.2, y: top + 18, h: span(r, 20, 30) } : null;
    return {
      d: `M${round(bx - w)} 850 Q${round(bx + lean * 0.3)} ${round((850 + top) / 2)} ${round(bx + lean)} ${round(top)} Q${round(bx + lean * 0.3 + w)} ${round((850 + top) / 2)} ${round(bx + w)} 850 Z`,
      head,
    };
  });
}

// The reflection is cut into thin horizontal strips that slide side to side,
// each on its own phase: the wobble of water without a filter the phone
// cannot draw.
export function reflectionStrips(top, bottom, count) {
  const h = (bottom - top) / count;
  return Array.from({ length: count }, (_, i) => ({ top: top + i * h, height: h, phase: (i * 0.37) % 1, amp: 1.6 + (i / count) * 2.4 }));
}

export const RINGS = [[780, 2600, 24], [950, 2800, 24], [1120, 3000, 24], [1300, 3100, 24], [1360, 2400, 58], [1620, 2600, 58]];

export const FIREFLIES = [[38, 600], [62, 548], [18, 690], [352, 586], [372, 640], [330, 700]];
