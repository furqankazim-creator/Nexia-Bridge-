import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { Child, User } from '../models.js';

test('a parent receives results and approved goals, never clinical text or supervisor notes', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('family'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await Child.create({ _id: 'kid', name: 'Kid', inviteCode: 'KID00001' });
    const passwordHash = await bcrypt.hash('password123', 4);
    for (const [name, role] of [['Sup', 'supervisor'], ['Omar', 'speech'], ['Mum', 'parent']]) await User.create({ name, email: `${name}@x.com`.toLowerCase(), role, childIds: ['kid'], passwordHash });
    const login = async (n) => (await call('POST', '/api/auth/login', { email: `${n}@x.com`, password: 'password123' })).body.token;
    const S = await login('sup'), T = await login('omar'), P = await login('mum');
    const put = (token, col, rid, data) => call('PUT', `/api/records/${col}/${rid}`, { childId: 'kid', data: { id: rid, ...data } }, token);

    await put(S, 'targets', 'ok', { name: 'Approved goal', approvalStatus: 'approved', history: [{ at: '2026-11-01', by: 'SUPERVISOR NAME', action: 'approved', note: 'PRIVATE HISTORY NOTE' }, { at: '2026-10-30', by: 'x', action: 'returned', note: 'PRIVATE RETURN NOTE' }] });
    await put(T, 'targets', 'bad', { name: 'Rejected goal', approvalStatus: 'rejected', reviewNote: 'SUPERVISOR PRIVATE NOTE' });
    await put(T, 'targets', 'wait', { name: 'Waiting goal', approvalStatus: 'awaiting_approval' });
    await put(T, 'savedSessions', 'ss', { role: 'speech', therapistName: 'Omar', targetId: 'ok', targetName: 'Approved goal', savedAt: '2026-11-02T10:00:00Z', notes: '[SOAP NOTE] CLINICAL SOAP TEXT', data: { trials: [1, 2] }, summary: { percentIndependent: 50 } });
    await put(S, 'savedSessions', 'ss', { role: 'speech', therapistName: 'Omar', targetId: 'ok', targetName: 'Approved goal', savedAt: '2026-11-02T10:00:00Z', notes: '[SOAP NOTE] CLINICAL SOAP TEXT', data: { trials: [1, 2] }, summary: { percentIndependent: 50 }, review: { status: 'retrain', note: 'SUPERVISOR RETRAIN NOTE' }, comments: [{ text: 'SUPERVISOR COMMENT' }] });

    const seen = async (token) => (await call('GET', '/api/sync?since=0', null, token)).body.records.filter((r) => !r.deleted);
    const parent = await seen(P);
    const text = JSON.stringify(parent);
    for (const secret of ['SUPERVISOR PRIVATE NOTE', 'CLINICAL SOAP TEXT', 'SUPERVISOR RETRAIN NOTE', 'SUPERVISOR COMMENT', 'PRIVATE HISTORY NOTE', 'PRIVATE RETURN NOTE', 'SUPERVISOR NAME', 'trials']) assert.ok(!text.includes(secret), `parent must not receive: ${secret}`);
    assert.deepEqual(parent.filter((r) => r.col === 'targets').map((r) => r.rid), ['ok'], 'only the approved goal');
    const ses = parent.find((r) => r.rid === 'ss').data;
    assert.equal(ses.summary.percentIndependent, 50, 'the result is kept');
    assert.equal(ses.targetName, 'Approved goal');
    assert.deepEqual(parent.find((r) => r.rid === 'ok').data.history, [{ at: '2026-11-01', by: '', action: 'approved' }], 'only the date of approval');

    const exported = JSON.stringify((await call('GET', '/api/me/export', null, P)).body.records);
    assert.ok(!exported.includes('CLINICAL SOAP TEXT') && !exported.includes('SUPERVISOR RETRAIN NOTE') && !exported.includes('SUPERVISOR PRIVATE NOTE'), 'the data export is shaped the same way');

    // The team still sees everything.
    const team = JSON.stringify(await seen(T));
    assert.ok(team.includes('CLINICAL SOAP TEXT') && team.includes('SUPERVISOR PRIVATE NOTE') && team.includes('SUPERVISOR RETRAIN NOTE'));

    // A goal that is withdrawn from approval disappears from the parent's phone.
    await put(S, 'targets', 'ok', { name: 'Approved goal', approvalStatus: 'needs_review' });
    const after = (await call('GET', '/api/sync?since=0', null, P)).body.records.find((r) => r.rid === 'ok');
    assert.equal(after.deleted, true);
  } finally { server.close(); await mongoose.disconnect(); await db.stop(); }
});
