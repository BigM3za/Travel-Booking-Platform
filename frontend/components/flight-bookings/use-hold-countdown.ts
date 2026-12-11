'use client';
// Owner: Member 4. FLT-22: seconds left on a seat hold, from the backend's expiresAt. Ticks every second and
// re-reads the clock when the tab comes back (timers are throttled in background tabs).
import { useCallback, useEffect, useState } from 'react';
import { secondsUntil } from './booking-utils';

export function useHoldCountdown(expiresAt: string | null | undefined): number {
  const [remainingSeconds, setRemainingSeconds] = useState(() => secondsUntil(expiresAt));
  const refresh = useCallback(() => setRemainingSeconds(secondsUntil(expiresAt)), [expiresAt]);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(refresh, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [expiresAt, refresh]);

  return remainingSeconds;
}
