import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { Child, RecordDoc, User } from '../models.js';

test('approved and signed work cannot be changed by a therapist', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('approved'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await Child.create({ _id: 'kid', name: 'Kid', inviteCode: 'KID00001' });
    const passwordHash = await bcrypt.hash('password123', 4);
    for (const [name, role] of [['Sup', 'supervisor'], ['Omar', 'speech']]) await User.create({ name, email: `${name}@x.com`.toLowerCase(), role, childIds: ['kid'], passwordHash });
    const login = async (n) => (await call('POST', '/api/auth/login', { email: `${n}@x.com`, password: 'password123' })).body.token;
    const S = await login('sup'), T = await login('omar');
    const put = (token, col, rid, data, childId = 'kid') => call('PUT', `/api/records/${col}/${rid}`, { childId, data: { id: rid, ...data } }, token);
    const del = (token, col, rid) => call('DELETE', `/api/records/${col}/${rid}`, null, token);
    const data = async (rid) => (await RecordDoc.findOne({ rid })).data;

    // templates
    await put(S, 'templates', 'tpl', { status: 'approved', body: 'standard' }, 'org');
    await put(T, 'templates', 'tpl', { status: 'approved', body: 'changed' }, 'org');
    await put(T, 'templates', 'tpl', { status: 'draft', body: 'changed' }, 'org');
    assert.deepEqual([(await data('tpl')).status, (await data('tpl')).body], ['approved', 'standard']);
    assert.equal((await del(T, 'templates', 'tpl')).status, 403);
    await put(S, 'templates', 'tpl', { status: 'draft', body: 'new version' }, 'org');
    assert.equal((await data('tpl')).body, 'new version', 'the supervisor can revise it');
    assert.equal((await del(T, 'templates', 'tpl')).status, 200);

    // a signed session
    const session = { notes: 'original', summary: { percentIndependent: 40 } };
    await put(T, 'savedSessions', 'ses', session);
    await put(T, 'savedSessions', 'ses', { ...session, notes: 'fixed before signing' });
    assert.equal((await data('ses')).notes, 'fixed before signing', 'open until it is signed');
    await put(S, 'savedSessions', 'ses', { ...session, review: { status: 'signed', by: 'Sup' }, comments: [{ text: 'good' }] });
    await put(T, 'savedSessions', 'ses', { notes: 'changed', summary: { percentIndependent: 95 }, review: { status: 'signed', ackAt: 'later' }, commentsAckAt: 'later' });
    const ses = await data('ses');
    assert.deepEqual([ses.notes, ses.summary.percentIndependent], ['original', 40]);
    const { at: _at, byId: _id, ...signature } = ses.review; // the server adds who signed and when
    assert.deepEqual([signature, ses.commentsAckAt, ses.comments[0].text], [{ status: 'signed', by: 'Sup', ackAt: 'later' }, 'later', 'good']);

    // an approved goal: progress is free, wording asks for approval again
    const goal = { name: 'Two words', domain: 'Language', operationalDefinition: 'says two', masteryCriterion: '80%', criterionThreshold: 80 };
    await put(S, 'targets', 'goal', { ...goal, approvalStatus: 'approved' });
    await put(T, 'targets', 'goal', { ...goal, baseline: 0, approvalStatus: 'approved', currentPerformance: 70, status: 'teaching' });
    assert.deepEqual([(await data('goal')).approvalStatus, (await data('goal')).currentPerformance], ['approved', 70]);
    for (const field of ['name', 'domain', 'operationalDefinition', 'baseline']) {
      await put(S, 'targets', 'goal', { ...goal, approvalStatus: 'approved' });
      await put(T, 'targets', 'goal', { ...goal, [field]: field === 'baseline' ? 50 : 'other', approvalStatus: 'approved' });
      assert.equal((await data('goal')).approvalStatus, 'awaiting_approval', field);
    }
    await put(T, 'targets', 'goal', { ...goal, name: 'other', approvalStatus: 'awaiting_approval', wasApproved: false });
    assert.equal((await del(T, 'targets', 'goal')).status, 403, 'rewording does not open the way to deleting');
    await put(T, 'targets', 'mine', { ...goal, approvalStatus: 'awaiting_approval', wasApproved: true });
    assert.equal((await del(T, 'targets', 'mine')).status, 200, 'a goal never approved can be removed');

    // a signed report is final, for the supervisor too
    await put(S, 'reports', 'rep', { narrative: 'draft' }, 'org');
    await put(S, 'reports', 'rep', { narrative: 'final', signedBy: 'Sup' }, 'org');
    await put(S, 'reports', 'rep', { narrative: 'changed' }, 'org');
    assert.deepEqual([(await data('rep')).narrative, (await data('rep')).signedBy], ['final', 'Sup']);
    assert.equal((await del(S, 'reports', 'rep')).status, 403);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});

test('a session cannot be recorded on a goal the supervisor has not approved', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('unapproved'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await Child.create({ _id: 'kid', name: 'Kid', inviteCode: 'KID00002' });
    const passwordHash = await bcrypt.hash('password123', 4);
    for (const [name, role] of [['Sup', 'supervisor'], ['Omar', 'speech']]) await User.create({ name, email: `${name}@x.com`.toLowerCase(), role, childIds: ['kid'], passwordHash });
    const login = async (n) => (await call('POST', '/api/auth/login', { email: `${n}@x.com`, password: 'password123' })).body.token;
    const S = await login('sup'), T = await login('omar');
    const put = (token, col, rid, data) => call('PUT', `/api/records/${col}/${rid}`, { childId: 'kid', data: { id: rid, ...data } }, token);
    const goal = { role: 'speech', name: 'New goal', approvalStatus: 'awaiting_approval' };
    const session = { role: 'speech', targetId: 'g1', summary: {} };
    assert.equal((await put(T, 'targets', 'g1', goal)).status, 200);
    const blocked = await put(T, 'savedSessions', 's1', session);
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.error, /not approved/);
    assert.equal((await put(S, 'targets', 'g1', { ...goal, approvalStatus: 'approved' })).status, 200);
    assert.equal((await put(T, 'savedSessions', 's1', session)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await db.stop();
  }
});
