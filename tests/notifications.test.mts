import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNotifications } from '../src/sync/useStoredNotifications.ts';
import { listenToPhone, type PhoneNews } from '../src/utils/phoneBridge.ts';
import type { AppNotification } from '../src/types/index.ts';

const n = (id: string, at: string, read = false): AppNotification => ({ id, at, title: id, description: '', timestamp: '', type: 'system', read });

test('new notifications from the server go on top, newest first; read anywhere stays read', () => {
  const local = [n('a', '2026-12-01T10:00:00Z', true), n('b', '2026-12-01T09:00:00Z')];
  const remote = [n('b', '2026-12-01T09:00:00Z', true), n('old', '2026-12-01T11:00:00Z'), n('new', '2026-12-02T08:00:00Z')];
  const merged = mergeNotifications(local, remote);
  assert.deepEqual(merged.map((x) => x.id), ['new', 'old', 'a', 'b']);
  assert.equal(merged.find((x) => x.id === 'b')!.read, true);
  assert.equal(mergeNotifications(merged, remote).length, 4, 'nothing doubles');
});

test('a list saved with the same notification twice heals on the next merge', () => {
  const doubled = [n('n-in-1', '2026-12-02T08:00:00Z'), n('n-in-1', '2026-12-02T08:00:00Z'), n('x', '2026-12-01T08:00:00Z')];
  assert.deepEqual(mergeNotifications(doubled, [n('n-in-1', '2026-12-02T08:00:00Z', true)]).map((x) => [x.id, x.read]), [['n-in-1', true], ['x', false]]);
});

test('a tapped phone alert is acted on once; the push token is kept', () => {
  const listeners: Record<string, ((e: Event) => void)[]> = {};
  const win = {
    __nexiaPhone: { pushToken: 'ExponentPushToken[abc]', openAlert: { type: 'message', contactId: 'contact-slp' } } as PhoneNews,
    addEventListener: (k: string, f: (e: Event) => void) => { (listeners[k] ??= []).push(f); },
    removeEventListener: () => {},
  };
  (globalThis as unknown as { window: typeof win }).window = win;
  const heard: PhoneNews[] = [];
  listenToPhone((x) => heard.push(x))();
  assert.equal(heard[0].openAlert?.contactId, 'contact-slp');
  const again: PhoneNews[] = [];
  listenToPhone((x) => again.push(x));
  assert.equal(again[0].openAlert, undefined, 'not opened a second time');
  assert.equal(again[0].pushToken, 'ExponentPushToken[abc]');
  delete (globalThis as { window?: unknown }).window;
});
