import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AppNotification } from '../types';

const LIMIT = 100;
/** How often an open app asks for notifications the server made (a goal approved, an appointment booked ...). */
const REFRESH_MS = 15_000;

/** Keep what this device already has and add what the server has; read anywhere means read. */
export function mergeNotifications(local: AppNotification[], remote: AppNotification[]): AppNotification[] {
  const byId = new Map(remote.map((n) => [n.id, n]));
  // One entry per id: lists saved before a fix may hold the same notification twice.
  const seen = new Set<string>();
  const merged = local.filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true))).map((n) => ({ ...n, read: n.read || !!byId.get(n.id)?.read }));
  const have = seen;
  // New ones from the server go on top, newest first.
  const fresh = remote.filter((n) => !have.has(n.id)).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  return [...fresh, ...merged].slice(0, LIMIT);
}

/** Real system: the bell list belongs to the account, so it survives a reload and follows the person. */
export function useStoredNotifications(
  enabled: boolean,
  token: string | null,
  items: AppNotification[],
  setItems: (fn: (prev: AppNotification[]) => AppNotification[]) => void
) {
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const saved = useRef('');

  useEffect(() => {
    if (!enabled || !token || loaded) return;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    api<{ notifications: AppNotification[] }>('/api/me/notifications', { token })
      .then(({ notifications }) => {
        if (gone) return;
        saved.current = JSON.stringify(notifications);
        setItems((prev) => mergeNotifications(prev, notifications));
        setLoaded(true);
      })
      .catch(() => {
        if (!gone) timer = setTimeout(() => setRetry((n) => n + 1), 5000);
      });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, token, loaded, retry]);

  // After the first load, keep picking up what the server made for this person while the app is open.
  useEffect(() => {
    if (!enabled || !token || !loaded) return;
    const timer = setInterval(() => {
      api<{ notifications: AppNotification[] }>('/api/me/notifications', { token })
        .then(({ notifications }) => setItems((prev) => mergeNotifications(prev, notifications)))
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, token, loaded]);

  useEffect(() => {
    if (!enabled || !token || !loaded) return;
    const list = items.slice(0, LIMIT);
    const json = JSON.stringify(list);
    if (json === saved.current) return;
    let timer: ReturnType<typeof setTimeout>;
    api('/api/me/notifications', { method: 'PUT', token, body: { notifications: list } })
      .then(() => { saved.current = json; })
      .catch(() => { timer = setTimeout(() => setRetry((n) => n + 1), 5000); });
    return () => clearTimeout(timer);
  }, [enabled, token, loaded, items, retry]);
}
