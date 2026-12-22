// Where everything is in the pond behind Home, on this phone.
//
// The pond is the canvas board's pond ("Pocetna - realisticno"): the shapes
// and numbers come from homePondArt.js, in the board's units, and this scales
// them to the scene the phone actually has. An earlier version drew the pond
// from its own approximations and came out visibly different from the board
// — a tall band of pines, small mountains, a small pad under the frog.
//
// Pure numbers, so it can be tested, and so the sky does not jump when the
// screen repaints.
import ART from './homePondArt';
import { reflectionStrips } from '../intro/pondIntroScene';

// LeafArt draws a leaf of radius 70 inside a box 2 * 70 + 8 across, so the
// leaf fills this much of the box it is given.
export const LEAF_FILL = 140 / 148;

const STRIPS = 12;

export function homePondLayout(width, height) {
  const { w: BW, h: BH, horizon } = ART.view;
  const sx = width / BW;
  const sy = height / BH;
  // Round things — the moon, a cloud — are scaled by one number, or they
  // would come out as ovals on a phone with a different shape from the board.
  const k = (sx + sy) / 2;
  const waterY = horizon * sy;

  const lightAt = ([x, y, r]) => ({ x: x * sx, y: y * sy, r: r * k });
  const light = { night: lightAt(ART.light.night), day: lightAt(ART.light.day) };

  if (!width || !height) {
    return { sx, sy, k, waterY, light, stars: [], glade: [], gladeShift: 0, crests: [], pads: [], perch: null, flies: [], strips: [] };
  }

  const stars = ART.stars.map(([x, y, r, o], i) => ({ x: x * sx, y: y * sy, r: Math.max(0.5, r * k), o, group: i % 3 }));
  const glade = ART.glade.map(([dx, y, w, h, o], i) => ({
    x: light.night.x + dx * sx,
    y: y * sy,
    w: w * sx,
    h: Math.max(1, h * sy),
    o,
    group: i % 3,
  }));
  const crests = ART.crests.map(([x, y, w, h, o], i) => ({ x: x * sx, y: y * sy, w: w * sx, h: Math.max(0.7, h * sy), o, group: i % 3 }));

  // A leaf of board radius r, squashed to `squash` of its depth by looking
  // across the water at it. w and h are the box LeafArt is given.
  const leaf = (x, y, r, squash) => {
    const w = (2 * r * sx) / LEAF_FILL;
    return { cx: x * sx, cy: y * sy, w, h: w * squash, rx: r * sx, ry: r * squash * sy };
  };
  const pads = ART.pads.map(([x, y, r, squash, seed, notch, tone]) => ({ ...leaf(x, y, r, squash), seed, notch, dark: tone === 1 }));
  const [px, py, pr, ps, pseed, pnotch] = ART.perch;
  const perch = { ...leaf(px, py, pr, ps), seed: pseed, notch: pnotch };

  return {
    sx,
    sy,
    k,
    waterY,
    light,
    stars,
    glade,
    gladeShift: light.day.x - light.night.x,
    crests,
    pads,
    perch,
    flies: ART.flies.map(([x, y]) => ({ x: x * sx, y: y * sy })),
    strips: reflectionStrips(waterY, height, STRIPS),
  };
}
