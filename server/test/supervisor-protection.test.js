import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { Child, RecordDoc, User } from '../models.js';

test('what a supervisor decides cannot be forged, changed or removed by a therapist', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('protect'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await Child.create({ _id: 'kid', name: 'Kid', inviteCode: 'KID00001' });
    const passwordHash = await bcrypt.hash('password123', 4);
    for (const [name, role] of [['Sup', 'supervisor'], ['Omar', 'speech'], ['Other', 'ot']]) await User.create({ name, email: `${name}@x.com`.toLowerCase(), role, childIds: ['kid'], passwordHash });
    const login = async (n) => (await call('POST', '/api/auth/login', { email: `${n}@x.com`, password: 'password123' })).body.token;
    const S = await login('sup'), T = await login('omar'), O = await login('other');
    const put = (token, col, rid, data, childId = 'kid') => call('PUT', `/api/records/${col}/${rid}`, { childId, data: { id: rid, ...data } }, token);
    const del = (token, col, rid) => call('DELETE', `/api/records/${col}/${rid}`, null, token);
    const data = async (rid) => (await RecordDoc.findOne({ rid })).data;
    const sees = async (token, rid) => (await call('GET', '/api/sync?since=0', null, token)).body.records.some((r) => r.rid === rid && !r.deleted);

    // session sign-off
    await put(T, 'savedSessions', 'ses', { review: { status: 'signed' }, comments: [{ text: 'fake' }] });
    assert.equal((await data('ses')).review, undefined, 'no self sign-off');
    assert.equal((await data('ses')).comments, undefined);
    await put(S, 'savedSessions', 'ses', { review: { status: 'changes', note: 'redo' }, comments: [{ text: 'see me' }] });
    await put(T, 'savedSessions', 'ses', { review: { status: 'signed', ackAt: '2026-11-28T10:00:00Z' }, commentsAckAt: '2026-11-28T10:00:00Z' });
    const ses = await data('ses');
    const { at: _at, byId: _id, ...signature } = ses.review; // the server adds who decided and when
    assert.deepEqual(signature, { status: 'changes', note: 'redo', by: 'Sup', ackAt: '2026-11-28T10:00:00Z' }, 'only the read mark is the therapist’s');
    assert.equal(ses.comments[0].text, 'see me');
    assert.equal((await del(T, 'savedSessions', 'ses')).status, 403);

    // observations
    assert.equal((await put(T, 'observations', 'new', { therapistName: 'Omar', fidelity: 100 })).status, 403);
    await put(S, 'observations', 'obs', { therapistName: 'Omar', fidelity: 60 });
    assert.equal(await sees(T, 'obs'), true, 'their own');
    assert.equal(await sees(O, 'obs'), false, 'not a colleague’s');
    assert.equal((await put(T, 'observations', 'obs', { therapistName: 'Omar', fidelity: 100, ackAt: 'now' })).status, 200);
    assert.deepEqual([(await data('obs')).fidelity, (await data('obs')).ackAt], [60, 'now']);
    assert.equal((await put(O, 'observations', 'obs', { ackAt: 'x' })).status, 403);
    assert.equal((await del(T, 'observations', 'obs')).status, 403);

    // two therapists with the same name: feedback goes only to the one it was written for
    const omar2 = await User.create({ name: 'Omar', email: 'omar2@x.com', role: 'speech', childIds: ['kid'], passwordHash });
    const T2 = await login('omar2');
    const omar1 = await User.findOne({ email: 'omar@x.com' });
    await put(S, 'observations', 'obs2', { therapistName: 'Omar', therapistId: String(omar1._id), fidelity: 70 });
    assert.equal(await sees(T, 'obs2'), true, 'the right Omar');
    assert.equal(await sees(T2, 'obs2'), false, 'not the other Omar');
    assert.equal((await put(T2, 'observations', 'obs2', { ackAt: 'x' })).status, 403, 'the other Omar cannot mark it read');
    assert.equal((await put(T, 'observations', 'obs2', { ackAt: 'x' })).status, 200);

    // case notes, team requests, reports
    for (const [col, rid, childId] of [['caseNotes', 'note', 'kid'], ['teamRequests', 'req', 'kid'], ['reports', 'rep', 'org']]) {
      assert.equal((await put(S, col, rid, { text: 'original' }, childId)).status, 200, col);
      assert.equal(await sees(T, rid), true, `${col}: the team can read`);
      assert.equal((await put(T, col, rid, { text: 'changed' }, childId)).status, 403, `${col}: no change`);
      assert.equal((await del(T, col, rid)).status, 403, `${col}: no delete`);
      assert.equal((await data(rid)).text, 'original');
    }

    // goals and templates
    await put(S, 'targets', 'goal', { approvalStatus: 'approved', masteryCriterion: '80%', criterionThreshold: 80 });
    await put(T, 'targets', 'goal', { approvalStatus: 'rejected', masteryCriterion: '80%', criterionThreshold: 80 });
    assert.equal((await data('goal')).approvalStatus, 'approved', 'cannot take approval away');
    assert.equal((await del(T, 'targets', 'goal')).status, 403);
    assert.equal((await del(S, 'targets', 'goal')).status, 200);
    await put(T, 'templates', 'tpl', { status: 'approved' }, 'org');
    assert.equal((await data('tpl')).status, 'submitted');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
