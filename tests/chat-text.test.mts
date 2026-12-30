import test from 'node:test';
import assert from 'node:assert/strict';
import { findLinks } from '../src/components/common/chat/richText.tsx';

test('chat links: web addresses and emails are found; dates, scores and phone numbers are not listed as links', () => {
  assert.deepEqual(findLinks('See https://example.com/plan. And www.nexia.sa, thanks!'), ['https://example.com/plan', 'www.nexia.sa']);
  assert.deepEqual(findLinks('Write to clinic@nexia.sa'), ['clinic@nexia.sa']);
  assert.deepEqual(findLinks('Session on 2026-12-24, scores 80, 85, 85. Call +966 50 123 4567 or 0501234567'), []);
});
