// Small pure pieces of motion, kept apart so they can be tested.

// A ring that leaves the lily pad, `offset` of the way through its life when
// the clock reads 0. One clock drives all the rings; each is the same clock
// shifted and wrapped, so they leave one after another and never together.
export function ringPhase(offset) {
  if (!offset) return { inputRange: [0, 1], outputRange: [0, 1] };
  const turn = 1 - offset;
  return { inputRange: [0, turn, turn + 0.0001, 1], outputRange: [offset, 1, 0, offset] };
}

// What a finger let go of a toast means: thrown off to one side, pushed up
// out of the way, or not far enough — back where it was.
const THROW = 90;
const FLICK = 0.6;
export function swipeOutcome({ dx, dy, vx, vy }) {
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (Math.abs(dx) > THROW || Math.abs(vx) > FLICK) return dx > 0 ? 'right' : 'left';
    return null;
  }
  if (dy < -36 || vy < -FLICK) return 'up';
  return null;
}
