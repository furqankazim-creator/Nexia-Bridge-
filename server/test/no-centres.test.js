import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { User } from '../models.js';

test('an organisation without any centre works from end to end', async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  const db = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(db.getUri('nocentre'));
  const server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000, localOwnerSetup: true }).listen(0);
  const call = async (method, url, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    const options = async () => (await call('GET', '/api/auth/options')).body.ownerSetup;
    assert.equal(await options(), true, 'the first owner can be set up');
    await User.create({ name: 'Owner', email: 'o@x.com', role: 'admin', passwordHash: await bcrypt.hash('password123', 4) });
    assert.equal(await options(), false, 'only once');

    const A = (await call('POST', '/api/auth/login', { email: 'o@x.com', password: 'password123' })).body.token;
    const child = await call('POST', '/api/admin/children', { name: 'Solo Child' }, A);
    assert.equal(child.status, 201);
    const childId = child.body.child.id;
    const signIn = async (name, email, role, extra = {}) => {
      assert.equal((await call('POST', '/api/admin/users', { name, email, role, password: 'password123', ...extra }, A)).status, 201, name);
      return (await call('POST', '/api/auth/login', { email, password: 'password123' })).body.token;
    };
    const T = await signIn('Thera', 't@x.com', 'speech');
    const S = await signIn('Super', 's@x.com', 'supervisor');
    const therapist = (await call('GET', '/api/admin/users', null, A)).body.users;
    const ids = therapist.filter((u) => u.role !== 'admin').map((u) => u.id);
    assert.equal((await call('PUT', `/api/admin/children/${childId}/staff`, { userIds: ids }, A)).status, 200);
    const P = await signIn('Parent', 'p@x.com', 'parent', { childIds: [childId] });

    const goal = { id: 'g1', approvalStatus: 'awaiting_approval' };
    assert.equal((await call('PUT', '/api/records/targets/g1', { childId, data: goal }, T)).status, 200);
    assert.equal((await call('PUT', '/api/records/targets/g1', { childId, data: { ...goal, approvalStatus: 'approved' } }, S)).status, 200);
    const seen = (await call('GET', '/api/sync?since=0', null, P)).body.records.find((r) => r.rid === 'g1');
    assert.equal(seen.data.approvalStatus, 'approved');

    // "All children": new children appear for that supervisor without anyone assigning them.
    await signIn('Lead', 'lead@x.com', 'supervisor', { scope: 'all' });
    const later = (await call('POST', '/api/admin/children', { name: 'Later Child' }, A)).body.child.id;
    const lead = (await call('POST', '/api/auth/login', { email: 'lead@x.com', password: 'password123' })).body;
    assert.deepEqual([...lead.user.childIds].sort(), [childId, later].sort());
    const refused = await call('POST', '/api/admin/users', { name: 'Not Allowed', email: 'na@x.com', role: 'speech', password: 'password123', scope: 'all' }, A);
    assert.equal(refused.status, 400, 'only supervisors');
    const centreId = (await call('POST', '/api/admin/centers', { name: 'Later Centre', type: 'clinic' }, A)).body.center.id;
    const moved = await call('PATCH', `/api/admin/users/${lead.user.id}`, { centerId: centreId }, A);
    assert.equal(moved.body.user.scope, 'assigned', 'joining a centre ends organisation-wide visibility');
    await User.deleteOne({ email: 'lead@x.com' });
    assert.equal((await call('PATCH', `/api/admin/centers/${centreId}`, { archived: true }, A)).status, 200);

    assert.equal((await call('POST', '/api/admin/invoices', { description: 'Sessions', amount: 100, childId }, A)).status, 201);
    assert.equal((await call('GET', '/api/admin/settings', null, A)).body.seatsUsed, 2);
    assert.ok((await call('GET', '/api/admin/centers', null, A)).body.centers.every((c) => c.archived), 'no active centre');
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
});
