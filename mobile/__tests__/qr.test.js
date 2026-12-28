import jsQR from 'jsqr';
import { qrPath } from '../src/utils/qr';

// Read back the way a camera would: the drawn squares become a black and white
// picture, with the white edge the screen leaves around them.
const EDGE = 4;
const DOT = 4;
function scan({ size, path }) {
  const side = (size + 2 * EDGE) * DOT;
  const picture = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const [, x, y, wide] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let row = (+y + EDGE) * DOT; row < (+y + EDGE + 1) * DOT; row += 1) {
      for (let col = (+x + EDGE) * DOT; col < (+x + EDGE + +wide) * DOT; col += 1) {
        picture.fill(0, (row * side + col) * 4, (row * side + col) * 4 + 3);
      }
    }
  }
  return jsQR(picture, side, side)?.data;
}
const link = (email) =>
  `otpauth://totp/Pond%20Keep:${encodeURIComponent(email)}?secret=JBSWY3DPEHPK3PXPKRSXG5BAMFRGGZDF&issuer=Pond%20Keep`;

test('what is scanned is exactly what was put in', () => {
  expect(scan(qrPath(link('vladimir@primer.rs')))).toBe(link('vladimir@primer.rs'));
});

test('the longest address there can be still fits and is read', () => {
  const longest = link(`${'a'.repeat(64)}@${'b'.repeat(185)}.rs`);
  expect(scan(qrPath(longest))).toBe(longest);
});
