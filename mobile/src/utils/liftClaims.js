// How high the toast sits is set by the screen in front. Two screens hand it
// over at every navigation — the one arriving claims it, the one leaving lets
// go — and the order of those two is not fixed: a screen left behind (frozen
// while blurred) can let go after the new one has already claimed, and the
// toast then fell back over the tab bar. Only the latest claim may reset it.
export function createLiftClaims(setLift) {
  let owner = null;
  return {
    claim(px) {
      const token = {};
      owner = token;
      setLift(px);
      return () => {
        if (owner !== token) return;
        owner = null;
        setLift(0);
      };
    },
  };
}
