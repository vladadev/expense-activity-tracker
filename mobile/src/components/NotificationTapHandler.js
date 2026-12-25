import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useCategories } from '../context/CategoriesContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from './Toast';
import { navigationRef } from '../navigation/navigationRef';
import { notificationTarget } from '../utils/notificationFeed';
import { openNotificationTarget } from '../utils/openNotification';

// A tap on a push opens what it is about — the same as a tap on that row in
// the bell's list. Renders nothing.
//
// The tap can be what started the app, so it waits for what opening needs:
// the navigator, the household list (a push may be from another one) and the
// list folders (a list item opens its list).

// Taps already handled, kept outside the component so a remount does not
// open the same thing twice.
const handled = new Set();

export default function NotificationTapHandler() {
  const response = Notifications.useLastNotificationResponse();
  const { user } = useAuth();
  const { households, activeId, switchTo, refresh, loaded: householdsLoaded } = useHouseholds();
  const { wishlistCategories, todoCategories, loading: categoriesLoading } = useCategories();
  const { t } = useSettings();
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.has(id)) return;
    handled.add(id);
    Notifications.clearLastNotificationResponse?.();
    const target = notificationTarget(response.notification.request.content.data || {});
    if (target) setPending(target);
  }, [response]);

  useEffect(() => {
    if (!pending || !householdsLoaded || categoriesLoading) return undefined;
    if (!navigationRef.isReady()) {
      const timer = setTimeout(() => setTick((n) => n + 1), 250);
      return () => clearTimeout(timer);
    }
    const target = pending;
    setPending(null);
    const all = [...wishlistCategories, ...todoCategories];
    openNotificationTarget(target, {
      get: (path) => client.get(path),
      navigate: (...args) => navigationRef.navigate(...args),
      toast: (message, kind) => (kind === 'ok' ? toast.success(message) : toast.error(message)),
      switchTo,
      t,
      households,
      activeId,
      viewerId: user?.id,
      refreshHouseholds: refresh,
      findList: (categoryId) => {
        const c = all.find((x) => String(x._id) === String(categoryId));
        if (!c) return null;
        if (!c.parent) return { list: c, sectionId: null };
        const parent = all.find((x) => String(x._id) === String(c.parent));
        return parent ? { list: parent, sectionId: c._id } : null;
      },
    });
    return undefined;
  }, [pending, tick, householdsLoaded, categoriesLoading, households, activeId, switchTo, refresh, user, wishlistCategories, todoCategories, t, toast]);

  return null;
}
