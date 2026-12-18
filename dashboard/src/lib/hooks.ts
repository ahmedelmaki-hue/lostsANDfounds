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

interface Page<T> {
  items: T[];
  total: number;
}

const PAGE = 50;
/** The most rows asked for at once (the API allows 300 accounts). */
const CHUNK = 200;

/**
 * A long list, loaded page by page: `more()` adds the next page, and `reload()` asks again for
 * everything that is on the screen, so nobody loses their place after approving a report.
 */
export function usePages<T extends { id: string }>(path: string) {
  const [answer, setAnswer] = useState<(Page<T> & { path: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const asked = useRef(0);
  const shown = useRef(answer);
  shown.current = answer;

  const reload = useCallback(async () => {
    const n = ++asked.current; // only the last question counts, as in useApi
    const want = shown.current?.path === path ? Math.max(PAGE, shown.current.items.length) : PAGE;
    setLoading(true);
    setLoadingMore(false);
    setMoreFailed(false);
    setError(null);
    try {
      const items = new Map<string, T>();
      let total = 0;
      for (let offset = 0; offset < want; offset += CHUNK) {
        const limit = Math.min(CHUNK, want - offset);
        const page = await api<Page<T>>(`${path}&limit=${limit}&offset=${offset}`);
        if (n !== asked.current) return;
        page.items.forEach((i) => items.set(i.id, i));
        total = page.total;
        if (page.items.length < limit) break;
      }
      setAnswer({ path, items: [...items.values()], total });
    } catch (e) {
      if (n === asked.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (n === asked.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const busy = loading || loadingMore;
  const more = useCallback(async () => {
    const have = shown.current;
    if (busy || have?.path !== path || have.items.length >= have.total) return;
    const n = ++asked.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await api<Page<T>>(`${path}&limit=${PAGE}&offset=${have.items.length}`);
      if (n !== asked.current) return;
      const known = new Set(have.items.map((i) => i.id));
      const fresh = page.items.filter((i) => !known.has(i.id));
      setAnswer({ path, items: [...have.items, ...fresh], total: page.total });
      setLoadingMore(false);
      // The list moved since the last answer (something new on top, or rows that left): ask again for all of it.
      if (fresh.length < page.items.length || !page.items.length) void reload();
    } catch {
      if (n !== asked.current) return;
      setLoadingMore(false);
      setMoreFailed(true);
    }
  }, [path, busy, reload]);

  const hasMore = Boolean(answer && answer.path === path && answer.items.length < answer.total);
  return { data: answer, error, loading, reload, more, hasMore, loadingMore, moreFailed };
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
/** A phone number as people read it: Supabase keeps "218912345678", shown "+218 91 234 5678". */
export function fmtPhone(p: string | null | undefined): string {
  if (!p) return '';
  const digits = p.replace(/[^\d]/g, '');
  const ly = /^218(\d{2})(\d{3})(\d{4})$/.exec(digits);
  if (ly) return `+218 ${ly[1]} ${ly[2]} ${ly[3]}`;
  return p.startsWith('+') ? p : `+${digits}`;
}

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
