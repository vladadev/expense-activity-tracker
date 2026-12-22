import { homePondLayout, LEAF_FILL } from '../src/components/pond/pondWaterScene';

// The pond behind Home is the canvas board's pond, scaled to the phone. The
// board is 390 by 330 with the water starting at 176.
describe('the pond behind Home, as the canvas draws it', () => {
  const W = 411;
  const H = 331;
  const L = homePondLayout(W, H);
  const sx = W / 390;
  const sy = H / 330;

  test('the water starts where the board has it', () => {
    expect(L.waterY).toBeCloseTo(176 * sy, 5);
  });

  test("the frog's pad is the board's pad: same place, same size", () => {
    expect(L.perch.cx).toBeCloseTo(312 * sx, 5);
    expect(L.perch.cy).toBeCloseTo(222 * sy, 5);
    // The leaf itself is 120 board units across; its box adds the drawing's margin.
    expect(L.perch.w * LEAF_FILL).toBeCloseTo(120 * sx, 5);
    expect(L.perch.h).toBeCloseTo(L.perch.w * 0.34, 5);
  });

  test('the pad under the frog is the biggest leaf on the pond, and far bigger than it was', () => {
    for (const pad of L.pads) expect(pad.w).toBeLessThan(L.perch.w);
    // It was 86 points wide and could hardly be seen under the frog.
    expect(L.perch.w).toBeGreaterThan(86 * 1.4);
  });

  test('stars are in the sky and the light on the water is in the water', () => {
    expect(L.stars.length).toBeGreaterThan(40);
    for (const s of L.stars) expect(s.y).toBeLessThan(L.waterY);
    for (const g of L.glade) expect(g.y).toBeGreaterThan(L.waterY);
    for (const c of L.crests) {
      expect(c.y).toBeGreaterThan(L.waterY);
      expect(c.y).toBeLessThan(H);
    }
  });

  test('everything that twinkles or drifts is split across the three clocks', () => {
    for (const it of [...L.stars, ...L.glade, ...L.crests]) expect([0, 1, 2]).toContain(it.group);
  });

  test('the path of light follows the moon by night and the sun by day', () => {
    // Each streak wanders a little either side of the light, as on the board.
    const first = L.glade[0];
    expect(Math.abs(first.x + first.w / 2 - L.light.night.x)).toBeLessThan(3 * sx);
    expect(L.gladeShift).toBeCloseTo(L.light.day.x - L.light.night.x, 5);
  });

  test('the reflection fills the water down to the bottom of the scene', () => {
    const last = L.strips[L.strips.length - 1];
    expect(L.strips[0].top).toBeCloseTo(L.waterY, 5);
    expect(last.top + last.height).toBeCloseTo(H, 5);
  });

  test('a scene of no width draws nothing rather than NaN', () => {
    const empty = homePondLayout(0, 0);
    expect(empty.stars).toEqual([]);
    expect(empty.pads).toEqual([]);
  });
});
