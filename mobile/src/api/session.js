// The two tokens this phone is signed in with.
//
// The short one goes with every request and lasts 15 minutes. The long one is
// used only to fetch the next pair, and is replaced each time. A phone that
// signed in before the app knew about this has one token and no long one,
// until `exchange` gets it a pair.
//
// Kept in memory as well as on the phone: AsyncStorage is a round trip to
// SQLite, and every request needs the token.

import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOKEN_KEY = 'auth_token';
export const REFRESH_KEY = 'auth_refresh';

const TIMEOUT_MS = 15000;

let tokens = null;
let loading = null;
// Goes up whenever somebody signs in or out, so that whatever was on its way
// for the one before is neither kept nor sent as the one after.
let number = 0;
let renewing = null;
let exchanging = null;
let post = null;

// How to reach the server, given by the client, which imports this file.
export function connect(fn) {
  post = (url, body) => fn(url, body, { timeout: TIMEOUT_MS });
}

export const currentToken = () => tokens?.token || null;
export const canRenew = () => !!tokens?.refreshToken;
export const sessionNumber = () => number;

// One change to the phone's storage at a time, in the order they were asked
// for: a renewal finishing late must not land on top of a sign-out.
let disk = Promise.resolve();
function onDisk(job) {
  disk = disk.then(job, job);
  return disk;
}

// On the phone first, and only then in use. The other way round, an app killed
// in between would come back with a token the server has already seen replaced.
async function keep(next, mine) {
  await onDisk(async () => {
    if (mine !== number) return;
    // Both or neither: a new short one beside an old long one is a phone that
    // is signed out the next time it renews.
    if (next.refreshToken) {
      await AsyncStorage.multiSet([[TOKEN_KEY, next.token], [REFRESH_KEY, next.refreshToken]]);
    } else {
      await AsyncStorage.removeItem(REFRESH_KEY);
      await AsyncStorage.setItem(TOKEN_KEY, next.token);
    }
  });
  if (mine === number) tokens = { token: next.token, refreshToken: next.refreshToken || null };
}

// Read when the app starts. Returns the short token, or null.
export function loadSession() {
  const mine = number;
  loading = onDisk(async () => {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
    if (mine === number) tokens = token ? { token, refreshToken } : null;
  });
  return loading.then(currentToken, (err) => {
    loading = null;
    throw err;
  });
}

// What every request waits for: the tokens read, and no renewal under way.
export async function ready() {
  await (loading || loadSession());
  while (renewing) await renewing;
}

function begin() {
  number += 1;
  tokens = null;
  renewing = null;
  exchanging = null;
  loading = Promise.resolve();
  return number;
}

export const saveSession = (next) => keep(next, begin());

export function clearSession() {
  begin();
  return onDisk(() => AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]));
}

// After a new password, or after signing out the others: the long one stays.
export async function replaceToken(token) {
  const mine = number;
  await onDisk(() => (mine === number ? AsyncStorage.setItem(TOKEN_KEY, token) : null));
  if (mine === number && tokens) tokens = { ...tokens, token };
}

const ENDINGS = ['session-ended', 'password-changed'];

// Fetches the next pair, once for everybody who is waiting. Says 'renewed', or
// why the session is over, or null when it could not find out. Only the
// server's own two words end a session: no signal, too many requests or a
// server that is unwell must never sign anybody out.
export function renew() {
  if (!renewing) {
    const mine = number;
    const run = askForNext(mine).finally(() => {
      if (renewing === run) renewing = null;
    });
    renewing = run;
  }
  return renewing;
}

async function askForNext(mine) {
  try {
    const { data } = await post('/auth/refresh', { refreshToken: tokens.refreshToken });
    if (!data?.token || !data.refreshToken) return null;
    await keep(data, mine);
    return 'renewed';
  } catch (err) {
    const code = err.response?.status === 401 ? err.response.data?.code : null;
    return ENDINGS.includes(code) ? code : null;
  }
}

// The one token of before for a pair. When it does not work out, the old one
// goes on working and the next start tries again.
export function exchange(device) {
  if (!tokens || tokens.refreshToken) return Promise.resolve();
  if (!exchanging) {
    const mine = number;
    const run = post('/auth/session', { device })
      .then(({ data }) => (data?.token && data.refreshToken ? keep(data, mine) : null))
      .catch(() => {})
      .finally(() => {
        if (exchanging === run) exchanging = null;
      });
    exchanging = run;
  }
  return exchanging;
}
