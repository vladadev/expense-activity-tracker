import {
  POSES,
  FACE,
  MOTION,
  EYES,
  dense,
  wrap,
  valueAt,
  peekGeometry,
  fullGeometry,
  irisReach,
} from '../src/components/pond/frogPoses';

// The frog's poses are data, so the parts that go wrong on a phone without
// anyone noticing on a screenshot can be pinned here: an iris that slides out
// of its eye, a pose that ends somewhere other than where it rests, two poses
// that turned out to wear the same face.

describe('the poses', () => {
  test('there are seven, and every one has a face and a motion', () => {
    expect(POSES).toEqual(['sit', 'wave', 'cheer', 'list', 'sleep', 'search', 'oops']);
    for (const p of POSES) {
      expect(FACE[p]).toBeDefined();
      expect(MOTION[p]).toBeDefined();
    }
  });

  test('no two poses wear the same face', () => {
    const faces = POSES.map((p) => {
      const f = FACE[p];
      return [f.eyes, f.mouth, JSON.stringify(f.lids || null), f.pupil || 1].join('|');
    });
    expect(new Set(faces).size).toBe(POSES.length);
  });

  test('nothing draws brows any more: the lids carry the feeling', () => {
    for (const p of POSES) expect(FACE[p].brows).toBeUndefined();
  });

  test('an iris never leaves the white of its eye, wherever the motion takes it', () => {
    // The iris layer moves on its own and is not clipped to the eye, so the
    // motion itself has to keep it inside. 1 is the edge of the ellipse.
    for (const p of POSES) {
      if (FACE[p].eyes !== 'open') continue;
      for (const eye of [EYES.near, EYES.far]) {
        expect({ pose: p, reach: irisReach(p, eye) <= 1 }).toEqual({ pose: p, reach: true });
      }
    }
  });
});

describe('motion', () => {
  test('every channel runs from 0 to 1 in order', () => {
    for (const p of POSES) {
      for (const [layer, channels] of Object.entries(MOTION[p].layers)) {
        for (const [name, frames] of Object.entries(channels)) {
          const times = frames.map((f) => f[0]);
          expect({ at: `${p}.${layer}.${name}`, first: times[0], last: times[times.length - 1] }).toEqual({
            at: `${p}.${layer}.${name}`,
            first: 0,
            last: 1,
          });
          for (let i = 1; i < times.length; i += 1) expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
        }
      }
    }
  });

  test('cheering plays once and ends standing, not mid-hop', () => {
    const m = MOTION.cheer;
    expect(m.iterations).toBeGreaterThan(0);
    expect(valueAt(m.layers.body.translateY, 1)).toBe(0);
    expect(valueAt(m.layers.body.scaleY, 1)).toBe(1);
    for (let i = 0; i < 8; i += 1) expect(valueAt(m.layers[`conf${i}`].opacity, 1)).toBe(0);
  });

  test('a still frog holding a slip has already ticked it', () => {
    expect(valueAt(MOTION.list.layers.check.opacity, MOTION.list.rest)).toBe(1);
  });
});

describe('dense', () => {
  const frames = [
    [0, 0],
    [0.5, 10],
    [0.6, 10],
    [1, 0],
  ];
  const d = dense(frames);

  test('runs strictly forward from 0 to 1', () => {
    expect(d.inputRange[0]).toBe(0);
    expect(d.inputRange[d.inputRange.length - 1]).toBe(1);
    for (let i = 1; i < d.inputRange.length; i += 1) expect(d.inputRange[i]).toBeGreaterThan(d.inputRange[i - 1]);
    expect(d.outputRange).toHaveLength(d.inputRange.length);
  });

  test('passes through every key frame', () => {
    for (const [t, v] of frames) {
      const i = d.inputRange.indexOf(t);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(d.outputRange[i]).toBe(v);
    }
  });

  test('eases: slow near a key frame, fast between', () => {
    const a = d.outputRange[1] - d.outputRange[0];
    const mid = Math.floor((d.inputRange.indexOf(0.5) + 0) / 2);
    const b = d.outputRange[mid + 1] - d.outputRange[mid];
    expect(b).toBeGreaterThan(a);
  });
});

describe('wrap', () => {
  test('starts the same loop later, and still covers 0 to 1', () => {
    const w = wrap(
      [
        [0, 0],
        [1, 10],
      ],
      0.25
    );
    expect(w[0][0]).toBe(0);
    expect(w[w.length - 1][0]).toBe(1);
    expect(valueAt(w, 0.25)).toBeCloseTo(0);
    expect(valueAt(w, 0.75)).toBeCloseTo(5);
  });
});

describe('geometry', () => {
  test('a peeking frog meets the card edge where the drawing says', () => {
    const g = peekGeometry(100);
    expect(g.height).toBeCloseTo((100 * 160) / 236);
    expect(g.edge).toBeCloseTo((100 * 140) / 236);
    expect(g.above).toBeCloseTo((100 * 93) / 236);
  });

  test('a full frog keeps the drawing in proportion', () => {
    const g = fullGeometry(124);
    expect(g.height).toBeCloseTo((124 * 238) / 248);
    expect(g.X(-24)).toBe(0);
    expect(g.Y(-30)).toBe(0);
  });
});
