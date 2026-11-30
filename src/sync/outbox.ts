/**
 * Changes the server has not accepted yet, kept on the device so that closing or reloading the app while
 * offline does not lose them. Nothing else clinical is stored locally, and the queue is removed once sent.
 */
export interface PendingChanges<M> {
  puts: { col: string; rid: string; item: any }[];
  deletes: { col: string; rid: string }[];
  messages: M[];
}

export interface PendingCol {
  col: string;
  items: any[];
  rid: (item: any) => string;
  /** May this person create or change records here, and delete them? */
  canPut: boolean;
  canDelete: boolean;
}

export const outboxKey = (userId: string) => `nexia.outbox.${userId}`;

export function pendingChanges<M extends { id: string }>(
  cols: PendingCol[],
  known: (col: string) => Map<string, string>,
  seen: (col: string) => Set<string>,
  messages: M[]
): PendingChanges<M> {
  const out: PendingChanges<M> = { puts: [], deletes: [], messages: [] };
  for (const spec of cols) {
    const sent = known(spec.col);
    const here = new Set<string>();
    for (const item of spec.items) {
      const rid = spec.rid(item);
      here.add(rid);
      if (spec.canPut && sent.get(rid) !== JSON.stringify(item)) out.puts.push({ col: spec.col, rid, item });
    }
    if (!spec.canDelete) continue;
    const had = seen(spec.col);
    for (const rid of sent.keys()) if (!here.has(rid) && had.has(rid)) out.deletes.push({ col: spec.col, rid });
  }
  const sentMessages = known('messages');
  out.messages = messages.filter((m) => !sentMessages.has(m.id));
  return out;
}

export const isEmpty = (p: PendingChanges<unknown>) => !p.puts.length && !p.deletes.length && !p.messages.length;

/** Put the queued version of each record back into a collection. */
export function withQueued(prev: any[], col: string, rid: (item: any) => string, puts: PendingChanges<unknown>['puts']): any[] {
  const next = [...prev];
  for (const p of puts) {
    if (p.col !== col) continue;
    const i = next.findIndex((x) => rid(x) === p.rid);
    if (i >= 0) next[i] = p.item;
    else next.push(p.item);
  }
  return next;
}

export function readOutbox<M>(userId: string): PendingChanges<M> | null {
  try {
    const raw = window.localStorage.getItem(outboxKey(userId));
    if (!raw) return null;
    const p = JSON.parse(raw);
    return { puts: p.puts ?? [], deletes: p.deletes ?? [], messages: p.messages ?? [] };
  } catch {
    return null;
  }
}

/** False when the device could not store the queue (storage full or blocked). */
export function writeOutbox(userId: string, p: PendingChanges<unknown>): boolean {
  try {
    if (isEmpty(p)) window.localStorage.removeItem(outboxKey(userId));
    else window.localStorage.setItem(outboxKey(userId), JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
