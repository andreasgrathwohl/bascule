import { useEffect } from 'react';

/** Der Bildschirm bleibt an, auch nachdem man kurz in einer anderen App war. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, gone = false;
    const hold = () => { if (document.visibilityState === 'visible') void navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, []);
}
