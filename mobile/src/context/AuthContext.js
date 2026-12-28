import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import client from '../api/client';
import { clearSession, loadSession, replaceToken, saveSession } from '../api/session';
import { identifyUser, clearUser } from '../utils/errorReporting';
import { clearOfflineCache } from '../api/cachedGet';
import { queueKey } from '../api/queueRules';
import { onSessionRevoked, pauseRevocation } from '../api/sessionRevoked';
import { refusal } from '../utils/household';
import { deviceName } from '../utils/deviceName';

const AuthContext = createContext(null);

// The last account this device was signed in as. Kept so the app can open
// without a connection — see restoreSession.
const USER_KEY = 'auth_user';

async function lastUser() {
  try {
    return JSON.parse(await AsyncStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

// Asks for a session of this phone's own, under a name its owner will know it
// by among their signed-in devices.
const asThisPhone = (body) => ({ ...body, format: 2, device: deviceName() });

// Says that this app knows what is asked of a new password now, and can put
// into words what the server has against one.
const NEW_RULES = { rules: 2 };

// Says that this app knows how to ask for the second step.
const KNOWS_STEPS = { steps: 2 };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Set when the server says this phone is no longer signed in: { reason,
  // email }. The sign-in screen opens on it with a word of explanation and the
  // address filled in.
  const [ended, setEnded] = useState(null);

  useEffect(() => {
    restoreSession();
  }, []);

  // A refused token mid-session ends it on the spot. Without this every
  // screen just said "could not load" until the app was next opened.
  useEffect(
    () =>
      onSessionRevoked(async (reason) => {
        // First, and before anything is waited for: the other requests that
        // were refused look at it to know that this has been said.
        const cleared = clearSession();
        // When the app is only just opening, the last account is on the phone.
        const email = (user || (await lastUser()))?.email || null;
        await cleared;
        await AsyncStorage.removeItem(USER_KEY);
        await clearOfflineCache();
        setEnded({ reason: reason || 'session-ended', email });
        setUser(null);
      }),
    [user]
  );

  // Tags crash reports with an opaque account id — never a name or email —
  // so one person hitting a bug 40 times is distinguishable from 40 people.
  useEffect(() => {
    if (user) identifyUser(user);
    else clearUser();
  }, [user]);

  async function restoreSession() {
    try {
      if (!(await loadSession())) return;
      const res = await client.get('/auth/me');
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(res.data.user));
      setUser(res.data.user);
    } catch (err) {
      // Only a server that REFUSES the token means the session is over, and
      // the listener above has then heard so. Any other failure — no signal, a
      // timeout, the API being down — means the session could not be checked,
      // which is not the same thing. Discarding the token there logged people
      // out for opening the app on a train, and signing back in needs the very
      // connection they do not have.
      if (err.response?.status !== 401) setUser(await lastUser());
    } finally {
      setLoading(false);
    }
  }

  async function signedIn({ user: account, ...tokens }) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(account));
    await saveSession(tokens);
  }

  async function enter(answer) {
    await signedIn(answer);
    setEnded(null);
    setUser(answer.user);
  }

  // A right password signs in, unless the account asks for a second step. Then
  // nobody is signed in yet, and this gives the ticket secondStep() goes on with.
  const enterOrAsk = async ({ data }) => (data.next === 'code' ? { ticket: data.ticket } : enter(data));

  const login = async (email, password) => enterOrAsk(await client.post('/auth/login', asThisPhone({ email, password, ...KNOWS_STEPS })));

  // `password` is the new one, after a forgotten one: it is set only now.
  const secondStep = async ({ ticket, code, password }) => enter((await client.post('/auth/second-step', asThisPhone({ ticket, code, password }))).data);

  // Signing up, in two steps: a code to the address, and then the account. The
  // first answers the same for an address that has one already; only the mail
  // says so.
  const startSignUp = ({ name, email, password, lang }) =>
    client.post('/auth/register/start', { name, email, password, lang, format: 2, ...NEW_RULES });

  // An invite code asks for a place in somebody's household in the same step;
  // until one of them approves, the app opens in the person's own. A code that
  // fails does not undo the account: the caller gets `joinError`, the reason
  // as { key, params }, and says so.
  async function finishSignUp({ name, email, password, code, lang, inviteCode }) {
    const res = await client.post('/auth/register/finish', asThisPhone({ name, email, password, code, lang, ...NEW_RULES }));
    await signedIn(res.data);

    let asked = false;
    let joinError = null;
    if (inviteCode) {
      try {
        await client.post('/households/join', { code: inviteCode, format: 2 });
        asked = true;
      } catch (err) {
        joinError = refusal(err);
      }
    }

    setEnded(null);
    setUser(res.data.user);
    return { user: res.data.user, asked, joinError };
  }

  // The last step of a forgotten password: the server sets it and signs in, or
  // asks for the second step the same as after a right one.
  const resetPassword = async (email, code, password) =>
    enterOrAsk(await client.post('/auth/reset-password', asThisPhone({ email, code, password, ...NEW_RULES, ...KNOWS_STEPS })));

  // Called after joining/leaving a household so screens depending on
  // user.household re-read the current value without a full re-login.
  async function refreshUser() {
    const res = await client.get('/auth/me');
    setUser(res.data.user);
    return res.data.user;
  }

  // Both of these end every other device, and this one's short token with
  // them; the server hands back a fresh one.
  async function endingTheOthers(url, body) {
    const release = pauseRevocation();
    try {
      const res = await client.post(url, body);
      if (res.data?.token) await replaceToken(res.data.token);
    } finally {
      release();
    }
  }
  const changePassword = (currentPassword, newPassword) =>
    endingTheOthers('/auth/change-password', { currentPassword, newPassword, ...NEW_RULES });
  const endOtherDevices = () => endingTheOthers('/auth/sessions/end-others');

  async function logout() {
    try {
      await client.post('/auth/logout');
    } catch (err) {
      // ignore — token may already be invalid/expired
    }
    // Logging out deliberately clears the cached account too, or the next
    // launch would restore it from storage.
    //
    // Unsent entries go too: the person was asked about them first (see
    // SignOutSheet). A session ended by the server keeps them, for this
    // account only.
    await clearSession();
    await AsyncStorage.multiRemove([USER_KEY, ...(user ? [queueKey(user.id)] : [])]);
    await clearOfflineCache();
    setEnded(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{
        user,
        loading,
        login,
        secondStep,
        startSignUp,
        finishSignUp,
        resetPassword,
        changePassword,
        endOtherDevices,
        ended,
        logout,
        refreshUser,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
