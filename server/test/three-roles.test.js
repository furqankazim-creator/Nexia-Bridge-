import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { User } from '../models.js';

test('Super Admin, Centre Admin and Supervisor are connected through their centre', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('roles'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'password123' })).body;
  try {
    await User.create({ name: 'Owner', email: 'o@x.com', role: 'admin', passwordHash: await bcrypt.hash('password123', 4) });
    const owner = (await login('o@x.com')).token;
    const centre = async (name) => (await call('POST', '/api/admin/centers', { name, type: 'clinic' }, owner)).body.center.id;
    const north = await centre('North'), south = await centre('South');
    const add = (body) => call('POST', '/api/admin/users', { password: 'password123', ...body }, owner);
    await add({ name: 'North Admin', email: 'na@x.com', role: 'admin', centerId: north });
    await add({ name: 'South Admin', email: 'sa@x.com', role: 'admin', centerId: south });
    // Even without explicitly passing scope, a centre supervisor automatically oversees the centre's children and staff.
    await add({ name: 'North Super', email: 'ns@x.com', role: 'supervisor', centerId: north });
    const NA = (await login('na@x.com')).token, SA = (await login('sa@x.com')).token;
    const kid = (await call('POST', '/api/admin/children', { name: 'North Kid', diagnosis: 'Speech Delay', centerId: north }, NA)).body.child.id;
    const addedStaff = (await call('POST', '/api/admin/users', { name: 'Sara Test', email: 'sara@x.com', password: 'password123', role: 'speech', centerId: north }, NA)).body.user;

    const S = (await login('ns@x.com')).token;
    const supMe = (await call('GET', '/api/me', null, S)).body;
    assert.deepEqual(supMe.children.map((c) => c.id), [kid], 'the supervisor automatically sees a new child of the centre');
    assert.equal(supMe.children[0].diagnosis, 'Speech Delay', 'the supervisor automatically receives the child details');
    assert.deepEqual(supMe.staff.map((s) => s.name), ['Sara Test'], 'the supervisor automatically sees newly added centre staff even before case assignment');

    // Assigning only therapists on the case keeps the supervisor's automatic access intact.
    assert.equal((await call('PUT', `/api/admin/children/${kid}/staff`, { userIds: [addedStaff.id] }, NA)).status, 200);
    assert.deepEqual((await call('GET', '/api/me', null, S)).body.children.map((c) => c.id), [kid]);

    const request = { id: 'req1', kind: 'add', role: 'speech', note: 'Needs speech therapy', status: 'open' };
    assert.equal((await call('PUT', '/api/records/teamRequests/req1', { childId: kid, data: request }, S)).status, 200);
    const sees = async (token) => (await call('GET', '/api/sync?since=0', null, token)).body.records.some((r) => r.rid === 'req1');
    assert.equal(await sees(owner), true, 'reaches the Super Admin');
    assert.equal(await sees(NA), true, 'reaches the Centre Admin of that centre');
    assert.equal(await sees(SA), false, 'not another centre');
    assert.equal((await call('PUT', '/api/records/teamRequests/req1', { childId: kid, data: { status: 'done', adminNote: 'Added' } }, NA)).status, 200);
    const back = (await call('GET', '/api/sync?since=0', null, S)).body.records.find((r) => r.rid === 'req1');
    assert.equal(back.data.status, 'done', 'the supervisor sees the answer');

    // A centre is not closed while anyone, its Centre Admin included, is still active in it.
    await call('PATCH', `/api/admin/children/${kid}`, { archived: true }, owner);
    await call('PATCH', `/api/admin/users/${addedStaff.id}`, { disabled: true }, owner);
    const supervisorId = (await User.findOne({ email: 'ns@x.com' })).id;
    await call('PATCH', `/api/admin/users/${supervisorId}`, { disabled: true }, owner);
    const close = () => call('PATCH', `/api/admin/centers/${north}`, { archived: true }, owner);
    assert.equal((await close()).status, 400, 'the Centre Admin is still active');
    await call('PATCH', `/api/admin/users/${(await User.findOne({ email: 'na@x.com' })).id}`, { disabled: true }, owner);
    assert.equal((await close()).status, 200);
    await call('PATCH', `/api/admin/centers/${north}`, { archived: false }, owner);

    // The sign-in page can tell the two administrator portals apart, also before a temporary password is replaced.
    await add({ name: 'New Admin', email: 'new@x.com', role: 'admin', centerId: north, requirePasswordChange: true });
    const step = await login('new@x.com');
    assert.equal(step.step, 'password');
    assert.equal(step.centerId, north);
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
