import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseWakeLockResult {
  supported: boolean;
  active: boolean;
  request: () => Promise<void>;
  release: () => Promise<void>;
}

/**
 * Manages the browser Screen Wake Lock API so mobile controllers stay awake
 * during active play and gracefully re-acquire visibility after tab switches.
 */
export function useWakeLock(enabled: boolean): UseWakeLockResult {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const enabledRef = useRef(enabled);
  const mountedRef = useRef(true);
  const requestingRef = useRef(false);

  enabledRef.current = enabled;

  const detachSentinel = useCallback((sentinel: WakeLockSentinel | null) => {
    if (!sentinel) return;
    if (sentinelRef.current === sentinel) {
      sentinelRef.current = null;
    }
    if (mountedRef.current) {
      setActive(false);
    }
  }, []);

  const release = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (mountedRef.current) {
      setActive(false);
    }
    if (!sentinel) return;
    try {
      await sentinel.release();
    } catch {
      // Ignore release failures when already released by the user agent.
    }
  }, []);

  const request = useCallback(async () => {
    if (!supported || !enabledRef.current) return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    if (sentinelRef.current && !sentinelRef.current.released) {
      if (mountedRef.current) {
        setActive(true);
      }
      return;
    }
    if (requestingRef.current) return;

    requestingRef.current = true;
    try {
      const sentinel = await navigator.wakeLock.request('screen');

      if (!mountedRef.current || !enabledRef.current) {
        try {
          await sentinel.release();
        } catch {
          // Ignore cleanup release error.
        }
        return;
      }

      const handleRelease = () => {
        sentinel.removeEventListener('release', handleRelease);
        detachSentinel(sentinel);
      };

      sentinel.addEventListener('release', handleRelease);
      sentinelRef.current = sentinel;
      setActive(!sentinel.released);
    } catch {
      // Browser may deny Wake Lock before a user gesture or under low-battery policy.
      if (mountedRef.current) {
        setActive(false);
      }
    } finally {
      requestingRef.current = false;
    }
  }, [detachSentinel, supported]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void release();
    };
  }, [release]);

  useEffect(() => {
    if (!supported) {
      setActive(false);
      return;
    }

    if (enabled) {
      void request();
    } else {
      void release();
    }
  }, [enabled, supported, request, release]);

  useEffect(() => {
    if (!supported || !enabled || typeof document === 'undefined') {
      return;
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabledRef.current) {
        void request();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, supported, request]);

  return {
    supported,
    active,
    request,
    release,
  };
}
