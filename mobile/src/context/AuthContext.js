import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import client, { TOKEN_KEY, setAuthToken, clearAuthToken } from '../api/client';
import { identifyUser, clearUser } from '../utils/errorReporting';
import { clearOfflineCache } from '../api/cachedGet';
import { activeHouseholdKey } from '../api/activeHousehold';

const AuthContext = createContext(null);

// The last account this device was signed in as. Kept so the app can open
// without a connection — see restoreSession.
const USER_KEY = 'auth_user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    restoreSession();
  }, []);

  // Tags crash reports with an opaque account id — never a name or email —
  // so one person hitting a bug 40 times is distinguishable from 40 people.
  useEffect(() => {
    if (user) identifyUser(user);
    else clearUser();
  }, [user]);

  async function restoreSession() {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    setAuthToken(token);
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await client.get('/auth/me');
      setUser(res.data.user);
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(res.data.user));
    } catch (err) {
      // Only a server that REFUSES the token means the session is over. Any
      // other failure — no signal, a timeout, the API being down — means the
      // session could not be checked, which is not the same thing. Discarding
      // the token there logged people out for opening the app on a train, and
      // signing back in needs the very connection they do not have.
      const rejected = err.response?.status === 401 || err.response?.status === 403;
      if (rejected) {
        await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
        clearAuthToken();
      } else {
        const cached = await AsyncStorage.getItem(USER_KEY);
        if (cached) setUser(JSON.parse(cached));
      }
    } finally {
      setLoading(false);
    }
  }

  async function login(email, password) {
    const res = await client.post('/auth/login', { email, password });
    await AsyncStorage.multiSet([
      [TOKEN_KEY, res.data.token],
      [USER_KEY, JSON.stringify(res.data.user)],
    ]);
    setAuthToken(res.data.token);
    setUser(res.data.user);
  }

  // An invite code joins the partner's household in the same step. It is
  // redeemed before `user` is set, so the app's first draw already lands in
  // that household instead of the empty one every sign-up gets. A code that
  // fails does not undo the account: the caller gets `joinError` and says so.
  async function register(name, email, password, inviteCode) {
    const res = await client.post('/auth/register', { name, email, password });
    await AsyncStorage.multiSet([
      [TOKEN_KEY, res.data.token],
      [USER_KEY, JSON.stringify(res.data.user)],
    ]);
    setAuthToken(res.data.token);

    let joined = null;
    let joinError = null;
    if (inviteCode) {
      try {
        const j = await client.post('/households/join', { code: inviteCode });
        joined = j.data.household;
        await AsyncStorage.setItem(activeHouseholdKey(res.data.user.id), String(joined.id));
      } catch (err) {
        joinError = err.response?.data?.error || 'network';
      }
    }

    setUser(res.data.user);
    return { user: res.data.user, joined, joinError };
  }

  // The last step of a forgotten password: the server sets it and signs in.
  async function resetPassword(email, code, password) {
    const res = await client.post('/auth/reset-password', { email, code, password });
    await AsyncStorage.multiSet([
      [TOKEN_KEY, res.data.token],
      [USER_KEY, JSON.stringify(res.data.user)],
    ]);
    setAuthToken(res.data.token);
    setUser(res.data.user);
  }

  // Called after joining/leaving a household so screens depending on
  // user.household re-read the current value without a full re-login.
  async function refreshUser() {
    const res = await client.get('/auth/me');
    setUser(res.data.user);
    return res.data.user;
  }

  async function logout() {
    try {
      await client.post('/auth/logout');
    } catch (err) {
      // ignore — token may already be invalid/expired
    }
    // Logging out deliberately clears the cached account too, or the next
    // launch would restore it from storage.
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
    clearAuthToken();
    await clearOfflineCache();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, resetPassword, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
