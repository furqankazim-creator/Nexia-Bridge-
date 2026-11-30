import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingChanges, isEmpty, withQueued } from '../src/sync/outbox';

const rid = (x: any) => x.id;
const spec = (items: any[], canPut = true, canDelete = true) => [{ col: 'c', items, rid, canPut, canDelete }];
const maps = (sent: [string, unknown][], seen: string[] = []) => {
  const known = new Map<string, Map<string, string>>([['c', new Map(sent.map(([k, v]) => [k, JSON.stringify(v)]))]]);
  return [(c: string) => known.get(c) ?? new Map<string, string>(), () => new Set(seen)] as const;
};

test('only what the server does not have is queued', () => {
  const [known, seen] = maps([['a', { id: 'a', v: 1 }], ['b', { id: 'b', v: 1 }], ['gone', { id: 'gone' }]], ['gone']);
  const p = pendingChanges(spec([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'new' }]), known, seen, [{ id: 'msg-1' }]);
  assert.deepEqual(p.puts.map((x) => x.rid), ['b', 'new']);
  assert.deepEqual(p.deletes, [{ col: 'c', rid: 'gone' }]);
  assert.equal(p.messages.length, 1);
});

test('nothing is queued for people who may not write, and a sent state leaves the queue empty', () => {
  const [known, seen] = maps([['a', { id: 'a' }]], ['a']);
  assert.ok(isEmpty(pendingChanges(spec([{ id: 'b' }], false, false), known, seen, [])));
  assert.ok(isEmpty(pendingChanges(spec([{ id: 'a' }]), known, seen, [])));
});

test('queued records are put back over what is already there', () => {
  const out = withQueued([{ id: 'a', v: 1 }], 'c', rid, [{ col: 'c', rid: 'a', item: { id: 'a', v: 2 } }, { col: 'c', rid: 'b', item: { id: 'b' } }, { col: 'other', rid: 'z', item: { id: 'z' } }]);
  assert.deepEqual(out, [{ id: 'a', v: 2 }, { id: 'b' }]);
});
