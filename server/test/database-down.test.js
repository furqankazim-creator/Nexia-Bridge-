import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoNetworkTimeoutError, MongoServerSelectionError } from 'mongodb';
import { createApp, isDatabaseUnreachable } from '../app.js';

test('a dropped connection is recognised, and other faults are not', () => {
  assert.ok(isDatabaseUnreachable(new MongoServerSelectionError('timed out', {})));
  assert.ok(isDatabaseUnreachable(new MongoNetworkTimeoutError('timed out')));
  assert.ok(isDatabaseUnreachable(new mongoose.Error('Operation `users.findOne()` buffering timed out after 10000ms')));
  assert.ok(!isDatabaseUnreachable(new TypeError('x is not a function')));
});

test('with no database the app is told to try again, with one short log line', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args));
  mongoose.set('bufferTimeoutMS', 100);
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF' }).listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@x.com', password: 'password123' }) });
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /database cannot be reached/);
    assert.equal(logged.length, 1);
    assert.equal(logged[0].length, 1);
  } finally {
    server.close();
  }
});
