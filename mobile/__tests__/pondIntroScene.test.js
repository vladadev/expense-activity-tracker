import {
  HZ, TOTAL, T, at, between, sineRange, stars, glade, crests, shorePath, leafPath, leafVeins, splashDrops, reflectionStrips, fallCurve, arcCurve,
} from '../src/components/intro/pondIntroScene';

describe('timeline', () => {
  test('moments run in order and inside the clock', () => {
    // The name starts while the leaf is still settling; that overlap is meant.
    const order = [T.dropStart, T.impact, T.leafStart, T.nameStart, T.nameDone, T.handOver];
    expect(T.leafSettled).toBeLessThan(T.nameDone);
    for (let i = 1; i < order.length; i += 1) expect(order[i]).toBeGreaterThan(order[i - 1]);
    expect(T.handOver).toBeLessThan(TOTAL);
    expect(T.nameDone).toBeLessThanOrEqual(2100);
  });
  test('at turns milliseconds into the clock fraction', () => {
    expect(at(0)).toBe(0);
    expect(at(TOTAL)).toBe(1);
    expect(at(TOTAL / 2)).toBeCloseTo(0.5);
  });
  test('between holds the first value before and the last after', () => {
    const r = between(1000, 2000, [0, 1]);
    expect(r.inputRange[0]).toBe(0);
    expect(r.outputRange[0]).toBe(0);
    expect(r.inputRange[r.inputRange.length - 1]).toBe(1);
    expect(r.outputRange[r.outputRange.length - 1]).toBe(1);
    for (let i = 1; i < r.inputRange.length; i += 1) expect(r.inputRange[i]).toBeGreaterThan(r.inputRange[i - 1]);
  });
});

describe('curves', () => {
  test('the drop falls faster as it goes, from high above to the water', () => {
    const r = fallCurve(-720);
    const ys = r.outputRange;
    const n = ys.length;
    expect(ys[0]).toBe(-720);
    expect(ys[n - 1]).toBe(0);
    const firstStep = ys[2] - ys[1];
    const lastStep = ys[n - 2] - ys[n - 3];
    expect(lastStep).toBeGreaterThan(firstStep);
  });
  test('a splashed droplet rises, then falls back past where it started', () => {
    const ys = arcCurve(-40, 4).outputRange;
    expect(Math.min(...ys)).toBeCloseTo(-40, 0);
    expect(ys[ys.length - 1]).toBe(4);
  });
  test('a sine range repeats cleanly', () => {
    const r = sineRange(0.25, 3);
    expect(r.outputRange[0]).toBeCloseTo(r.outputRange[r.outputRange.length - 1]);
    expect(Math.max(...r.outputRange)).toBeCloseTo(3, 1);
  });
});

describe('scene', () => {
  test('is the same on every launch', () => {
    expect(stars()).toEqual(stars());
    expect(leafPath(76, -104, 3)).toBe(leafPath(76, -104, 3));
  });
  test('no star sits on the moon', () => {
    stars().forEach((s) => expect(Math.hypot(s.x - 262, s.y - 150)).toBeGreaterThan(60));
  });
  test('stars stay in the sky, crests and streaks on the water', () => {
    stars().forEach((s) => expect(s.y).toBeLessThan(HZ));
    crests().forEach((c) => expect(c.y).toBeGreaterThan(HZ));
    glade().forEach((g) => expect(g.y).toBeGreaterThan(HZ));
  });
  test('the shore closes along the horizon', () => {
    const d = shorePath();
    expect(d.startsWith(`M-10 ${HZ}`)).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });
  test('the leaf is closed and has its notch at the centre', () => {
    const d = leafPath(76, -104, 3);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    const [x, y] = d.slice(1).split(' ').slice(0, 2).map(Number);
    expect(Math.hypot(x, y)).toBeLessThan(10);
  });
  test('veins and droplets come in fixed numbers', () => {
    expect(leafVeins(76, -104, 3).main.length).toBe(17);
    expect(splashDrops().length).toBe(9);
  });
  test('reflection strips cover the water under the shore without gaps', () => {
    const s = reflectionStrips(HZ, 770, 14);
    expect(s[0].top).toBe(HZ);
    for (let i = 1; i < s.length; i += 1) expect(s[i].top).toBeCloseTo(s[i - 1].top + s[i - 1].height);
    expect(s[s.length - 1].top + s[s.length - 1].height).toBeCloseTo(770);
  });
});
