import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import { currentLang, dateLocale } from './i18n';

/** Fetches an API path and re-fetches when it changes. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const asked = useRef(0);

  const reload = useCallback(async () => {
    // Answers can arrive out of order (typing in a search): only the last question counts.
    const n = ++asked.current;
    if (!path) return;
    setLoading(true);
    setError(null);
    try {
      const answer = await api<T>(path);
      if (n === asked.current) setData(answer);
    } catch (e) {
      if (n === asked.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (n === asked.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

/**
 * Like useApi, but asks again every `everyMs` while the tab is in view, and at once when the person
 * comes back to it or `refreshLive()` is called. A failed try keeps the last answer.
 */
export function useLive<T>(path: string | null, everyMs: number) {
  const [answer, setAnswer] = useState<{ path: string; data: T } | null>(null);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    let asked = 0;
    let taken = 0;
    const ask = async () => {
      const n = ++asked;
      try {
        const data = await api<T>(path);
        // Answers can arrive out of order: never go back to an older one.
        if (!alive || n < taken) return;
        taken = n;
        setAnswer({ path, data });
      } catch {
        // Offline or the server is waking up: the next try will tell.
      }
    };
    const whenVisible = () => {
      if (document.visibilityState === 'visible') void ask();
    };
    void ask();
    const timer = setInterval(whenVisible, everyMs);
    document.addEventListener('visibilitychange', whenVisible);
    window.addEventListener(REFRESH, ask);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
      window.removeEventListener(REFRESH, ask);
    };
  }, [path, everyMs]);

  return answer && answer.path === path ? answer.data : null;
}

/** The value once it has stopped changing for `ms`, for searching while the person types. */
export function useSettled<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const REFRESH = 'live-refresh';
/** Ask for every live number again now, e.g. after a decision. */
export const refreshLive = () => {
  window.dispatchEvent(new Event(REFRESH));
};

export const fmtDate = (s: string) => new Date(s).toLocaleDateString(dateLocale(), { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtDateTime = (s: string) =>
  new Date(s).toLocaleString(dateLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "20 minutes ago" style time for queues and tables. */
export function fmtAgo(s: string) {
  const diff = (new Date(s).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(currentLang(), { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return fmtDate(s);
}

/** True while the media query matches (e.g. the wide master-detail layout). */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
  );
}
