import React, { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { useHouseholds } from './HouseholdContext';
import { AppState } from 'react-native';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';

const NotificationsContext = createContext(null);
const POLL_INTERVAL_MS = 30000;
// Tells the server that this version has words for who came and who left.
const MEMBERS = { members: 1 };

export function NotificationsProvider({ children }) {
  const { activeId } = useHouseholds();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  // Loaded and failed kept apart: "no notifications" must never be what a
  // failed read looks like.
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const intervalRef = useRef(null);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await cachedGet('/notifications/unread-count', { params: MEMBERS });
      setUnreadCount(res.data.count);
    } catch (err) {
      console.log('Failed to refresh unread notification count:', err.message);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await cachedGet('/notifications', { params: { limit: 100, ...MEMBERS } });
      setNotifications(res.data.notifications);
      setLoaded(true);
      setFailed(false);
    } catch (err) {
      setFailed(true);
      console.log('Failed to load notifications:', err.message);
    }
  }, []);

  const markSeen = useCallback(async () => {
    setUnreadCount(0);
    try {
      await client.post('/notifications/seen');
    } catch (err) {
      console.log('Failed to mark notifications seen:', err.message);
    }
  }, []);

  // The badge counts activity in one household, so it resets and recounts on
  // a switch rather than carrying the other household's number across.
  useEffect(() => {
    setUnreadCount(0);
    setNotifications([]);
    setLoaded(false);
    setFailed(false);
    refreshUnreadCount();
    intervalRef.current = setInterval(refreshUnreadCount, POLL_INTERVAL_MS);

    // Also refresh whenever the app comes back to the foreground, so the
    // badge is fresh right away instead of waiting for the next poll tick.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshUnreadCount();
    });

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      sub.remove();
    };
  }, [refreshUnreadCount, activeId]);

  return (
    <NotificationsContext.Provider
      value={{ unreadCount, notifications, loaded, failed, loadNotifications, refreshUnreadCount, markSeen }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationsProvider');
  return ctx;
}
