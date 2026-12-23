import { useCallback, useEffect, useRef, useState } from 'react';
import type { WeekResponse } from './types';

/** Coming back to the app after this long reloads the week, so yesterday isn't still called 오늘. */
const REFRESH_MS = 10 * 60 * 1000;

/** How often to check for meetups that are over; anything shorter would redraw the map for nothing. */
const CLOCK_MS = 10 * 60 * 1000;
const clock = () => Math.floor(Date.now() / CLOCK_MS) * CLOCK_MS;

/** This week's meetups, reloaded when the app is opened again. `now` moves on in steps of CLOCK_MS. */
export function useWeek() {
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [error, setError] = useState(false);
  const [now, setNow] = useState<number>();

  const loadedAt = useRef(0);

  const load = useCallback(() => {
    loadedAt.current = Date.now();
    fetch('/api/week')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((w: WeekResponse) => {
        setNow(clock());
        setWeek(w);
        setError(false);
      })
      .catch(() => {
        loadedAt.current = 0; // try again the next time the app is opened
        setError(true);
      });
  }, []);

  useEffect(() => {
    load();
    const ticking = setInterval(() => setNow(clock()), 60 * 1000);
    // An installed app is resumed rather than reloaded, sometimes days later.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(clock());
      if (Date.now() - loadedAt.current > REFRESH_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(ticking);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  function retry() {
    setError(false);
    load();
  }

  return { week, error, now, retry };
}
