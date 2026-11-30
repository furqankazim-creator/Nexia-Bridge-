import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { Child, RecordDoc, User } from '../models.js';

let mongod, server, base, owner, north, centreNorth, centreSouth, therapist, supervisor, parent;

const call = async (method, url, body, token) => {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const login = (email, password = 'password123') => call('POST', '/api/auth/login', { email, password });
const patch = (id, body, token = owner) => call('PATCH', `/api/admin/users/${id}`, body, token);
const create = async (body) => (await call('POST', '/api/admin/users', { password: 'password123', ...body }, owner)).body.user;

before(async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri('guards'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  server = createApp({ jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000 }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  await User.create({ name: 'Owner', email: 'owner@x.com', role: 'admin', passwordHash: await bcrypt.hash('password123', 4) });
  owner = (await login('owner@x.com')).body.token;
  centreNorth = (await call('POST', '/api/admin/centers', { name: 'North', type: 'clinic' }, owner)).body.center.id;
  centreSouth = (await call('POST', '/api/admin/centers', { name: 'South', type: 'clinic' }, owner)).body.center.id;
  await Child.create({ _id: 'north-kid', name: 'North Kid', inviteCode: 'NORTH001', centerId: centreNorth });
  await Child.create({ _id: 'south-kid', name: 'South Kid', inviteCode: 'SOUTH001', centerId: centreSouth });
  therapist = await create({ name: 'Thera', email: 't@x.com', role: 'speech', centerId: centreNorth, childIds: ['north-kid'] });
  supervisor = await create({ name: 'Super', email: 's@x.com', role: 'supervisor', centerId: centreNorth, childIds: ['north-kid'] });
  parent = await create({ name: 'Parent', email: 'p@x.com', role: 'parent', childIds: ['north-kid', 'south-kid'] });
  await create({ name: 'North Admin', email: 'n@x.com', role: 'admin', centerId: centreNorth });
  north = (await login('n@x.com')).body.token;
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

test('only a supervisor approves a goal while approval is required', async () => {
  const T = (await login('t@x.com')).body.token, S = (await login('s@x.com')).body.token;
  const goal = { id: 'g1', approvalStatus: 'approved', masteryCriterion: '80%', criterionThreshold: 80 };
  const save = (token, data) => call('PUT', '/api/records/targets/g1', { childId: 'north-kid', data }, token);
  const status = async () => (await RecordDoc.findOne({ col: 'targets', rid: 'g1' })).data.approvalStatus;

  assert.equal((await save(T, goal)).status, 200);
  assert.equal(await status(), 'awaiting_approval', 'a therapist cannot approve their own goal');
  await save(S, goal);
  assert.equal(await status(), 'approved');
  await save(T, { ...goal, currentPerformance: 55 });
  assert.equal(await status(), 'approved', 'recording progress keeps the approval');
  await save(T, { ...goal, criterionThreshold: 50 });
  assert.equal(await status(), 'awaiting_approval', 'a changed criterion needs approval again');

  await call('PATCH', '/api/admin/settings', { policy: { requireGoalApproval: false } }, owner);
  await save(T, goal);
  assert.equal(await status(), 'approved', 'no approval step when the setting is off');
  await call('PATCH', '/api/admin/settings', { policy: { requireGoalApproval: true } }, owner);
});

test('a password reset by an administrator is temporary', async () => {
  assert.equal((await patch(therapist.id, { password: 'temporary-123' })).status, 200);
  const next = await login('t@x.com', 'temporary-123');
  assert.equal(next.body.step, 'password');
  assert.equal(next.body.token, undefined, 'no session until the password is replaced');
});

test('a centre administrator cannot take over an account shared with another centre', async () => {
  assert.equal((await patch(parent.id, { password: 'taken-over-123' }, north)).status, 403);
  assert.equal((await patch(parent.id, { disabled: true }, north)).status, 403);
  assert.equal((await call('DELETE', `/api/admin/users/${parent.id}`, null, north)).status, 403);
  assert.equal((await login('p@x.com')).status, 200, 'the parent is unaffected');
  assert.equal((await patch(supervisor.id, { password: 'local-reset-123' }, north)).status, 200, 'own-centre accounts still work');
  assert.equal((await patch(parent.id, { password: 'owner-reset-123' })).status, 200, 'the organisation administrator can');
});

test('the family code of an archived child no longer works', async () => {
  const before = (await call('POST', '/api/auth/register', { name: 'Early', email: 'early@x.com', password: 'password123', role: 'parent', code: 'NORTH001' })).body.token;
  await call('PATCH', '/api/admin/children/south-kid', { archived: true }, owner);
  assert.equal((await call('POST', '/api/auth/register', { name: 'Late', email: 'late@x.com', password: 'password123', role: 'parent', code: 'SOUTH001' })).status, 403);
  assert.equal((await call('POST', '/api/me/children', { code: 'SOUTH001' }, before)).status, 403);
});

test('seat limit, own centre and invoice dates are checked', async () => {
  const me = (await call('GET', '/api/me', null, owner)).body.user;
  assert.equal((await patch(me.id, { centerId: centreNorth })).status, 400, 'cannot limit yourself to a centre');

  const used = (await call('GET', '/api/admin/settings', null, owner)).body.seatsUsed;
  await call('PATCH', '/api/admin/settings', { plan: { seats: used } }, owner);
  const other = (await User.findOne({ email: 'n@x.com' })).id;
  assert.equal((await patch(other, { role: 'speech' })).status, 409, 'becoming staff needs a free seat');

  const invoice = (dueDate) => call('POST', '/api/admin/invoices', { description: 'Sessions', amount: 10, dueDate }, owner);
  assert.equal((await invoice('2026-13-45')).status, 400);
  const ok = await invoice('2026-12-31');
  assert.equal(ok.status, 201);
  assert.equal((await call('PATCH', `/api/admin/invoices/${ok.body.invoice.id}`, { dueDate: '2026-02-30' }, owner)).status, 400);
});
