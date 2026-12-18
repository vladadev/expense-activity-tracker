import { createLiftClaims } from '../src/utils/liftClaims';

describe('toast lift claims', () => {
  it('the screen that set the lift last keeps it when an earlier one lets go late', () => {
    const seen = [];
    const claims = createLiftClaims((px) => seen.push(px));
    const home = claims.claim(120);
    const list = claims.claim(120);
    home(); // the screen left behind lets go after the new one claimed
    expect(seen).toEqual([120, 120]);
    list();
    expect(seen).toEqual([120, 120, 0]);
  });

  it('letting go twice does nothing the second time', () => {
    const seen = [];
    const claims = createLiftClaims((px) => seen.push(px));
    const release = claims.claim(14);
    release();
    release();
    expect(seen).toEqual([14, 0]);
  });
});
