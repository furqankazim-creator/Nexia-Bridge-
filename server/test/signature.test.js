import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { Child, RecordDoc, User } from '../models.js';

test('a signature is written by the server: who, credential and time cannot be typed in', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('signature'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    await Child.create({ _id: 'kid', name: 'Kid', inviteCode: 'KID00001' });
    const passwordHash = await bcrypt.hash('password123', 4);
    const sup = await User.create({ name: 'Rebecca Hall', email: 'sup@x.com', role: 'supervisor', title: 'BCBA', childIds: ['kid'], passwordHash });
    await User.create({ name: 'Omar', email: 'omar@x.com', role: 'speech', childIds: ['kid'], passwordHash });
    const login = async (n) => (await call('POST', '/api/auth/login', { email: `${n}@x.com`, password: 'password123' })).body.token;
    const S = await login('sup'), T = await login('omar');
    const put = (token, col, rid, data, childId = 'kid') => call('PUT', `/api/records/${col}/${rid}`, { childId, data: { id: rid, ...data } }, token);
    const data = async (rid) => (await RecordDoc.findOne({ rid })).data;

    await put(T, 'savedSessions', 'ses', { role: 'speech', therapistName: 'Omar', targetName: 'Goal', summary: { percentIndependent: 80 } });
    const before = Date.now();
    // The supervisor's device claims another name, another credential and an old date: the server ignores all three.
    await put(S, 'savedSessions', 'ses', { role: 'speech', therapistName: 'Omar', targetName: 'Goal', summary: { percentIndependent: 80 }, review: { status: 'signed', by: 'Someone Else', credential: 'MD', at: '2020-01-01T00:00:00Z' } });
    const r = (await data('ses')).review;
    assert.equal(r.by, 'Rebecca Hall');
    assert.equal(r.credential, 'BCBA');
    assert.equal(r.byId, String(sup._id));
    assert.ok(new Date(r.at).getTime() >= before - 1000, 'the time is the server time');

    // Saving the same decision again keeps the first signature, even after the credential changes.
    await User.updateOne({ _id: sup._id }, { title: 'PhD' });
    await put(S, 'savedSessions', 'ses', { role: 'speech', therapistName: 'Omar', targetName: 'Goal', summary: { percentIndependent: 80 }, review: { status: 'signed', note: 'ok' } });
    const again = (await data('ses')).review;
    assert.equal(again.credential, 'BCBA');
    assert.equal(again.at, r.at);

    // An observation: the observer and the time are the server's too, and an edit keeps the first stamp.
    await put(S, 'observations', 'obs', { therapistName: 'Omar', durationMin: 30, observer: 'Fake', observerCredential: 'MD', at: '2020-01-01T00:00:00Z' });
    const ob1 = await data('obs');
    assert.deepEqual([ob1.observer, ob1.observerCredential, ob1.observerId], ['Rebecca Hall', 'PhD', String(sup._id)]);
    assert.ok(new Date(ob1.at).getFullYear() >= 2026);
    await User.updateOne({ _id: sup._id }, { title: 'Dr' });
    await put(S, 'observations', 'obs', { therapistName: 'Omar', durationMin: 45, observer: 'Other' });
    const ob2 = await data('obs');
    assert.deepEqual([ob2.durationMin, ob2.observer, ob2.observerCredential, ob2.at], [45, 'Rebecca Hall', 'PhD', ob1.at]);
    await User.updateOne({ _id: sup._id }, { title: 'PhD' });

    // A report: the same.
    await put(S, 'reports', 'rep', { narrative: 'draft' }, 'org');
    assert.equal((await data('rep')).signedBy, undefined);
    await put(S, 'reports', 'rep', { narrative: 'final', signedBy: 'Someone Else', signedCredential: 'MD', signedAt: '2020-01-01T00:00:00Z' }, 'org');
    const rep = await data('rep');
    assert.deepEqual([rep.signedBy, rep.signedCredential, rep.signedById], ['Rebecca Hall', 'PhD', String(sup._id)]);
    assert.ok(new Date(rep.signedAt).getFullYear() >= 2026);
    // And it stays final.
    await put(S, 'reports', 'rep', { narrative: 'changed', signedBy: 'X' }, 'org');
    assert.equal((await data('rep')).narrative, 'final');
    assert.equal((await data('rep')).signedCredential, 'PhD');
  } finally { server.close(); await mongoose.disconnect(); await db.stop(); }
});
