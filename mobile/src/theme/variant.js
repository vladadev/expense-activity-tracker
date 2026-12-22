import Constants from 'expo-constants';

// Which of the two builds this is.
//
// The redesign lives in the same codebase as the app two people use every day,
// and the two must never be confused. A separate Android package installs the
// design build beside the real one and it listens to its own update channel,
// but that only keeps the BUILDS apart — this keeps the CODE apart, so main
// stays shippable at every moment and an unrelated fix sent to the real app
// cannot carry half a redesign with it.
// The test build, Pond Keep (test): a second app beside the real one, on its
// own update channel, for trying the next change before it reaches both phones.
export const IS_TEST_BUILD = Constants.expoConfig?.extra?.variant === 'design';

// The redesign. Until 22 December 2026 it was shown only in the test build;
// since 1.3.0 it is the app, in both builds. The old screens behind
// `!IS_DESIGN` are no longer reachable and are to be removed in their own
// change, so this one stayed small enough to check line by line.
export const IS_DESIGN = true;
