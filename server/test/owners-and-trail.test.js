import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { FIRST_OWNER_ID, User } from '../models.js';

test('a backup Super Admin takes over, and a Centre Admin sees the whole trail of their centre only', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('owners'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'password123' })).body.token;
  try {
    await User.create({ _id: FIRST_OWNER_ID, name: 'First Owner', email: 'o@x.com', role: 'admin', setupOrganisationName: 'Bright Steps', passwordHash: await bcrypt.hash('password123', 4) });
    const first = await login('o@x.com');
    const centre = async (name) => (await call('POST', '/api/admin/centers', { name, type: 'clinic' }, first)).body.center.id;
    const north = await centre('North'), south = await centre('South');
    const add = async (body) => (await call('POST', '/api/admin/users', { password: 'password123', ...body }, first)).body.user;
    await add({ name: 'North Admin', email: 'na@x.com', role: 'admin', centerId: north });
    const kid = async (name, centerId) => (await call('POST', '/api/admin/children', { name, centerId }, first)).body.child.id;
    const northKid = await kid('North Kid', north), southKid = await kid('South Kid', south);
    await add({ name: 'North Staff', email: 'ns@x.com', role: 'speech', centerId: north });
    await add({ name: 'South Staff', email: 'ss@x.com', role: 'speech', centerId: south });
    await add({ name: 'Shared Parent', email: 'p@x.com', role: 'parent', childIds: [northKid, southKid] });
    await call('POST', '/api/admin/invoices', { description: 'North fee', amount: 10, centerId: north }, first);
    await call('POST', '/api/admin/invoices', { description: 'South fee', amount: 10, centerId: south }, first);

    const events = (await call('GET', '/api/admin/audit?limit=500', null, await login('na@x.com'))).body.events;
    const text = JSON.stringify(events);
    assert.ok(events.some((e) => e.userName === 'First Owner' && e.details.targetName === 'North Staff'), 'what the Super Admin did here');
    assert.ok(events.some((e) => e.details.childId === northKid));
    assert.ok(text.includes('INV-0001'));
    for (const other of ['South Staff', southKid, 'INV-0002', south]) assert.ok(!text.includes(other), `nothing about the other centre: ${other}`);

    // the backup owner
    await add({ name: 'Backup Owner', email: 'b@x.com', role: 'admin' });
    const backup = await login('b@x.com');
    assert.ok(backup);
    assert.equal((await call('DELETE', `/api/admin/users/${FIRST_OWNER_ID}`, null, backup)).status, 200);
    assert.equal((await call('GET', '/api/admin/settings', null, backup)).body.settings.name, 'Bright Steps', 'the organisation keeps its name');
    const me = (await call('GET', '/api/me', null, backup)).body.user;
    assert.equal((await call('DELETE', `/api/admin/users/${me.id}`, null, backup)).status, 400, 'the last owner stays');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
