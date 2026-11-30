import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AppNotification } from '../types';

const LIMIT = 100;

/** Keep what this device already has and add what the server has; read anywhere means read. */
export function mergeNotifications(local: AppNotification[], remote: AppNotification[]): AppNotification[] {
  const byId = new Map(remote.map((n) => [n.id, n]));
  const merged = local.map((n) => ({ ...n, read: n.read || !!byId.get(n.id)?.read }));
  const have = new Set(local.map((n) => n.id));
  return [...merged, ...remote.filter((n) => !have.has(n.id))].slice(0, LIMIT);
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
