import { useCallback, useEffect, useState } from 'react';

export interface OnlineStatusState {
  isOnline: boolean;
  isChecking: boolean;
  recheckConnection: () => Promise<boolean>;
}

export function useOnlineStatus(): OnlineStatusState {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isChecking, setIsChecking] = useState(false);

  const recheckConnection = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return true;
    setIsChecking(true);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setIsChecking(false);
      return false;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`/favicon.svg?_ping=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      const reachable = response.ok || response.status < 500;
      setIsOnline(reachable);
      return reachable;
    } catch {
      const fallbackOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
      setIsOnline(fallbackOnline);
      return fallbackOnline;
    } finally {
      window.clearTimeout(timer);
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return {
    isOnline,
    isChecking,
    recheckConnection,
  };
}
