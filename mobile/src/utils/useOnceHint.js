import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// A hint shown until it has been dismissed once, on this phone. Starts hidden
// so a returning user never sees it flash while storage is read.
export default function useOnceHint(name) {
  const key = `hint:${name}:v1`;
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (!cancelled && !seen) setShow(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [key]);

  const dismiss = useCallback(() => {
    setShow(false);
    AsyncStorage.setItem(key, '1').catch(() => {});
  }, [key]);

  return [show, dismiss];
}
