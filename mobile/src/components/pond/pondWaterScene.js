// Where things are in the realistic pond behind Home: stars, the path of
// light on the water, the crests that drift across it, the fireflies.
//
// Pure numbers, seeded, so the same sky comes back on every render and the
// stars never jump when the screen repaints. The drawing is in PondScene.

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

const round = (v) => Math.round(v * 10) / 10;

// Stars in the band of sky above `bottom`, thinning towards the horizon,
// none inside the moon's halo. `group` picks one of three twinkle clocks.
export function skyStars(width, bottom, avoid, seed = 7, count = 56) {
  const r = rng(seed);
  const out = [];
  let guard = 0;
  while (out.length < count && guard < count * 20) {
    guard += 1;
    const x = r() * width;
    const y = r() * bottom;
    if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < avoid.r) continue;
    const fade = 1 - y / (bottom * 1.25);
    out.push({
      x: round(x),
      y: round(y),
      r: round(0.5 + r() * 0.8),
      o: Math.max(0.12, Math.min(1, round((0.35 + r() * 0.6) * fade))),
      group: out.length % 3,
    });
  }
  return out;
}

// The light's path: a column of short bright streaks under the sun or the
// moon, narrow and close together at the far shore, wider and dimmer near.
export function gladeStreaks(x, top, bottom, n = 24, seed = 11) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const w = (4 + t * 40) * (0.7 + r() * 0.5);
    const wander = (r() * 2 - 1) * (2 + t * 10);
    out.push({
      x: round(x + wander - w / 2),
      y: round(top + 4 + Math.pow(t, 1.3) * (bottom - top - 4)),
      w: round(w),
      h: round(1 + t * 1.3),
      o: round((0.85 * (1 - t) + 0.18) * (0.75 + r() * 0.25)),
      group: i % 3,
    });
  }
  return out;
}

// Thin light lines lying on the water, crowded near the far shore and spread
// out near the viewer, each a little longer the nearer it is.
export function waterCrests(width, top, bottom, n = 30, seed = 23) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const t = (i + 0.2 + r() * 0.6) / n;
    const y = top + 3 + Math.pow(t, 1.7) * (bottom - top - 3);
    out.push({
      x: round(r() * width * 1.1 - width * 0.05),
      y: round(Math.min(bottom, y)),
      w: round((12 + r() * 50) * (0.4 + t)),
      h: round(0.7 + t * 0.9),
      o: round(0.05 + r() * 0.07),
      group: i % 3,
    });
  }
  return out;
}

// A few fireflies, at the two banks of reeds.
export function fireflySpots(width, waterY) {
  return [
    { x: round(width * 0.07), y: round(waterY - 26) },
    { x: round(width * 0.15), y: round(waterY - 48) },
    { x: round(width * 0.05), y: round(waterY - 6) },
    { x: round(width * 0.9), y: round(waterY - 34) },
    { x: round(width * 0.95), y: round(waterY - 8) },
    { x: round(width * 0.84), y: round(waterY - 58) },
  ];
}

// A mountain range as the eye sees one at distance: a few summits of
// different heights that run into each other, with a little roughness along
// the top. Gaussian shoulders, not triangles. `points` is the skyline.
export function ridge(width, base, rise, seed, step = 7) {
  const r = rng(seed);
  const peaks = Array.from({ length: 9 }, () => ({ x: -10 + r() * (width + 20), h: 0.45 + r() * 0.55, s: 22 + r() * 26 }));
  const points = [];
  for (let x = -10; x <= width + 10; x += step) {
    // The tallest shoulder at this x, not the sum: summed, neighbouring peaks
    // pile up into one flat plateau the width of the screen.
    let h = 0;
    for (const p of peaks) h = Math.max(h, p.h * Math.exp(-(((x - p.x) / p.s) ** 2)));
    h = Math.min(1, Math.max(0.12, h + (r() * 2 - 1) * 0.03));
    points.push([round(x), round(base - h * rise)]);
  }
  const d = `M-10 ${base} L${points.map(([x, y]) => `${x} ${y}`).join(' L')} L${width + 10} ${base} Z`;
  return { d, points };
}

// Snow on each summit that stands above `line`: the local highest points.
export function snowCaps(points, line) {
  const caps = [];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    if (y < line && points[i - 1][1] > y && points[i + 1][1] >= y) {
      const deep = Math.min(10, (line - y) * 0.6 + 3);
      caps.push({
        x,
        y,
        d: `M${round(x - 11)} ${round(y + deep)} L${x} ${y} L${round(x + 10)} ${round(y + deep * 0.9)} L${round(x + 5)} ${round(y + deep * 0.65)} L${round(x + 1)} ${round(y + deep)} L${round(x - 3)} ${round(y + deep * 0.6)} L${round(x - 7)} ${round(y + deep * 1.05)} Z`,
      });
    }
  }
  return caps;
}
