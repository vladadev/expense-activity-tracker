import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The list (and section) the bar on the Lists home added to last, per
// household and per side (wish list, To-Do), so it opens where you left it.
// Kept on the phone: it is a habit of this hand, not a fact about the lists.

export default function useLastTarget(householdId, scope) {
  const key = householdId ? `lists:lastTarget:v1:${householdId}:${scope}` : null;
  const [state, setState] = useState({ key: null, target: null });

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!cancelled) setState({ key, target: raw ? JSON.parse(raw) : null });
      })
      .catch(() => {
        if (!cancelled) setState({ key, target: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const setTarget = useCallback(
    (target) => {
      setState({ key, target });
      if (key) AsyncStorage.setItem(key, JSON.stringify(target)).catch(() => {});
    },
    [key]
  );

  return [state.key === key ? state.target : null, setTarget];
}
