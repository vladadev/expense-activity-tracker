import { useEffect } from 'react';
import { useToast } from './Toast';
import { takeNotice } from '../utils/pendingNotice';

// Shows, once, what the sign-in screen left behind (see utils/pendingNotice).
export default function PendingNotice() {
  const toast = useToast();
  useEffect(() => {
    const n = takeNotice();
    if (!n) return;
    if (n.kind === 'error') toast.error(n.text);
    else toast.success(n.text);
  }, []);
  return null;
}
