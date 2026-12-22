import { skyStars, gladeStreaks, waterCrests, fireflySpots } from '../src/components/pond/pondWaterScene';

describe('the realistic pond behind Home', () => {
  test('stars stay in the sky and keep clear of the moon', () => {
    const moon = { x: 226, y: 60, r: 34 };
    const stars = skyStars(390, 150, moon, 7);
    expect(stars.length).toBeGreaterThanOrEqual(40);
    for (const s of stars) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(390);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(150);
      expect(Math.hypot(s.x - moon.x, s.y - moon.y)).toBeGreaterThanOrEqual(moon.r);
      expect([0, 1, 2]).toContain(s.group);
      expect(s.o).toBeGreaterThan(0);
      expect(s.o).toBeLessThanOrEqual(1);
    }
  });

  test('the same seed gives the same sky, so the stars do not jump between renders', () => {
    const moon = { x: 200, y: 50, r: 30 };
    expect(skyStars(390, 150, moon, 3)).toEqual(skyStars(390, 150, moon, 3));
  });

  test('the light path widens and fades towards the viewer', () => {
    const streaks = gladeStreaks(226, 160, 290);
    expect(streaks.length).toBeGreaterThanOrEqual(18);
    for (let i = 1; i < streaks.length; i += 1) {
      expect(streaks[i].y).toBeGreaterThan(streaks[i - 1].y);
    }
    const first = streaks.slice(0, 4);
    const last = streaks.slice(-4);
    const avg = (xs, k) => xs.reduce((a, s) => a + s[k], 0) / xs.length;
    expect(avg(last, 'w')).toBeGreaterThan(avg(first, 'w') * 2);
    expect(avg(last, 'o')).toBeLessThan(avg(first, 'o'));
    for (const s of streaks) {
      expect(s.y).toBeGreaterThanOrEqual(160);
      expect(s.y).toBeLessThanOrEqual(290);
      expect(Math.abs(s.x + s.w / 2 - 226)).toBeLessThan(40);
    }
  });

  test('crests crowd together near the far shore, as water does in perspective', () => {
    const crests = waterCrests(390, 160, 300);
    expect(crests.length).toBeGreaterThanOrEqual(24);
    const ys = crests.map((c) => c.y).sort((a, b) => a - b);
    const gap = (from, to) => (ys[to] - ys[from]) / (to - from);
    expect(gap(ys.length - 6, ys.length - 1)).toBeGreaterThan(gap(0, 5));
    for (const c of crests) {
      expect(c.y).toBeGreaterThanOrEqual(160);
      expect(c.y).toBeLessThanOrEqual(300);
      expect(c.w).toBeGreaterThan(0);
      expect([0, 1, 2]).toContain(c.group);
    }
  });

  test('fireflies hang by the reeds, not over the middle of the pond', () => {
    const flies = fireflySpots(390, 220);
    expect(flies.length).toBeGreaterThanOrEqual(4);
    for (const f of flies) {
      expect(f.x < 390 * 0.22 || f.x > 390 * 0.78).toBe(true);
      expect(f.y).toBeLessThanOrEqual(220);
    }
  });
});

describe('mountains drawn as ridges, not triangles', () => {
  const { ridge, snowCaps } = require('../src/components/pond/pondWaterScene');

  test('a ridge stays between its base and its highest point and closes on the base', () => {
    const r = ridge(390, 150, 50, 31);
    expect(r.d.startsWith('M')).toBe(true);
    expect(r.d.endsWith('Z')).toBe(true);
    for (const [x, y] of r.points) {
      expect(y).toBeLessThanOrEqual(150);
      expect(y).toBeGreaterThanOrEqual(100 - 0.01);
      expect(x).toBeGreaterThanOrEqual(-10);
      expect(x).toBeLessThanOrEqual(400);
    }
    expect(Math.min(...r.points.map((p) => p[1]))).toBeLessThan(125);
  });

  test('snow sits only on the summits above the snow line', () => {
    const r = ridge(390, 150, 50, 31);
    const caps = snowCaps(r.points, 120);
    expect(caps.length).toBeGreaterThan(0);
    const summits = r.points.filter(([, y]) => y < 120);
    for (const cap of caps) {
      expect(summits.some(([x, y]) => Math.abs(x - cap.x) < 0.01 && Math.abs(y - cap.y) < 0.01)).toBe(true);
    }
    expect(snowCaps(r.points, 0)).toEqual([]);
  });
});

test('a ridge has summits and saddles, not one flat plateau', () => {
  const { ridge } = require('../src/components/pond/pondWaterScene');
  const ys = ridge(390, 150, 50, 31).points.map((p) => p[1]);
  const flat = ys.filter((y) => y <= 100.5).length;
  expect(flat).toBeLessThan(ys.length / 6);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(20);
});
