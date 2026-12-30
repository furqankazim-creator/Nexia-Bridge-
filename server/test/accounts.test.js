// Account safety, run the way production runs: a replica set (like Atlas) and TWO servers on one database.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { createMailer } from '../mail.js';
import { Center, Child, User } from '../models.js';

let mongod, servers, bases;
const outbox = [];
const mailer = { send: async (to, subject, text) => outbox.push({ to, subject, text }) };
const lastCode = (to) => outbox.filter((m) => m.to === to).at(-1)?.text.match(/\b\d{6}\b/)[0];
const wrong = (code) => (code === '000000' ? '111111' : '000000');

before(async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  mongod = await MongoMemoryReplSet.create({ binary: { version: '7.0.14' }, replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri('acc'));
  await Child.create({ _id: 'child-a', name: 'Child A', inviteCode: 'AAAA1111' });
  await mongoose.connection.syncIndexes();
  const options = { jwtSecret: 'test-secret-test-secret-123', staffInviteCode: 'STAFF', authLimit: 10000, mailer, staffSetupUrl: 'https://app.example.test/', emailVerification: true, twoStep: 'staff', codeCooldownMs: 0 };
  servers = [createApp({ ...options, localOwnerSetup: true }).listen(0, '127.0.0.1'), createApp(options).listen(0)];
  await Promise.all(servers.map((server) => server.listening ? undefined : new Promise((resolve) => server.once('listening', resolve))));
  bases = servers.map((s) => `http://127.0.0.1:${s.address().port}`);
});
after(async () => {
  servers?.forEach((s) => s.close());
  await mongoose.disconnect();
  await mongod?.stop();
});

const call = async (method, url, body, token, server = 0) => {
  const r = await fetch(bases[server] + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const register = (name, email, role, code) => call('POST', '/api/auth/register', { name, email, role, code, password: 'password123' });
const login = (email, password = 'password123', server = 0) => call('POST', '/api/auth/login', { email, password }, undefined, server);
const enter = (challenge, code) => call('POST', '/api/auth/code', { challenge, code });

let adminToken, staffId;

const adminPassword = 'owner-password-123';

test('only local setup can create the first owner, with no invite code', async () => {
  assert.equal((await register('Admin One', 'a1@x.com', 'admin')).status, 403);
  const setup = (origin, server = 0) => fetch(bases[server] + '/api/auth/setup-owner', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ organisationName: 'Test Therapy Centre', email: 'a1@x.com', password: adminPassword }),
  });
  assert.equal((await setup('https://other.example')).status, 403);
  assert.equal((await setup('http://localhost:5173', 1)).status, 403);
  const attempts = await Promise.all([setup('http://localhost:5173'), setup('http://localhost:5173')]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
  const repeat = spawnSync(process.execPath, ['server/setup-admin.js', 'a2@x.com', 'Test Owner'], {
    encoding: 'utf8', env: { ...process.env, MONGODB_URI: mongod.getUri('acc') },
  });
  assert.equal(repeat.status, 1);
  assert.equal(await User.countDocuments({ role: 'admin' }), 1);
});

test('email must be confirmed, and the challenge alone opens nothing', async () => {
  const { email } = await User.findOne({ role: 'admin' });
  const r = await login(email, adminPassword);
  assert.equal(r.status, 202);
  assert.equal(r.body.step, 'verify');
  assert.equal(r.body.token, undefined);
  assert.equal((await call('GET', '/api/me', null, r.body.challenge)).status, 401);
  assert.equal((await enter(r.body.challenge, wrong(lastCode(email)))).status, 403);
  const ok = await enter(r.body.challenge, lastCode(email));
  assert.equal(ok.status, 200);
  const me = await call('GET', '/api/me', null, ok.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.org.name, 'Test Therapy Centre');
  assert.equal((await enter(r.body.challenge, lastCode(email))).status, 403, 'a code works once');
  adminToken = ok.body.token;
});

test('two-step: staff and administrators need the emailed code every time, parents do not', async () => {
  const { email } = await User.findOne({ role: 'admin' });
  const r = await login(email, adminPassword);
  assert.equal(r.body.step, 'signin');
  const code = lastCode(email);
  for (let i = 0; i < 5; i++) assert.equal((await enter(r.body.challenge, wrong(code))).status, 403);
  assert.equal((await enter(r.body.challenge, code)).status, 403, 'five wrong tries end the code');
  const again = await login(email, adminPassword);
  assert.equal((await enter(again.body.challenge, lastCode(email))).status, 200);

  const p = await register('Parent', 'p@x.com', 'parent', 'AAAA1111');
  assert.equal(p.body.step, 'verify');
  assert.equal((await enter(p.body.challenge, lastCode('p@x.com'))).status, 200);
  assert.ok((await login('p@x.com')).body.token, 'a parent signs in with the password');
});

test('Settings → Access can switch the two-step code off and back to the server default', async () => {
  const { email } = await User.findOne({ role: 'admin' });
  const patchSecurity = (security) => fetch(bases[0] + '/api/admin/settings', { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ security }) });
  const st = await call('GET', '/api/admin/settings', null, adminToken);
  assert.equal(st.body.emailReady, true);
  assert.deepEqual(st.body.securityDefaults, { emailVerification: true, twoStep: 'staff' });
  assert.equal((await patchSecurity({ twoStep: 'off' })).status, 200);
  const direct = await login(email, adminPassword);
  assert.equal(direct.status, 200); assert.ok(direct.body.token, 'no code needed while switched off');
  assert.equal((await login(email, adminPassword, 1)).status, 200, 'the other server reads the same setting');
  assert.equal((await patchSecurity({ twoStep: null })).status, 200);
  const again = await login(email, adminPassword);
  assert.equal(again.status, 202); assert.equal(again.body.step, 'signin');
});

test('staff wait for approval, see no child, and are let in by an administrator', async () => {
  const r = await register('New Therapist', 's@x.com', 'supervisor', 'STAFF');
  assert.equal(r.status, 202);
  assert.equal((await enter(r.body.challenge, lastCode('s@x.com'))).body.step, 'pending');
  assert.equal((await login('s@x.com')).status, 403);
  const row = (await call('GET', '/api/admin/users', null, adminToken)).body.users.find((u) => u.email === 's@x.com');
  assert.equal(row.pending, true);
  assert.deepEqual(row.childIds, []);
  staffId = row.id;
  const team = await call('PUT', '/api/admin/children/child-a/staff', { userIds: [staffId] }, adminToken);
  assert.equal(team.status, 400, 'cannot be put on a team while waiting');

  await Center.create({ _id: 'review-centre', name: 'Review Centre', type: 'clinic' });
  await Child.create({ _id: 'review-child', name: 'Review Child', centerId: 'review-centre', inviteCode: 'REVIEW01' });
  const invalid = await call('PATCH', `/api/admin/users/${staffId}`, { approved: true, centerId: 'review-centre', childIds: ['child-a'] }, adminToken);
  assert.equal(invalid.status, 400);
  const approved = await call('PATCH', `/api/admin/users/${staffId}`, { approved: true, centerId: 'review-centre', scope: 'assigned', childIds: ['review-child'] }, adminToken);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.user.centerId, 'review-centre');
  assert.deepEqual(approved.body.user.childIds, ['review-child']);
  assert.equal(approved.body.user.pending, false);
  assert.equal((await call('PATCH', `/api/admin/users/${staffId}`, { approved: true }, adminToken)).status, 400);
  const second = await login('s@x.com');
  assert.equal(second.body.step, 'signin');
  assert.equal((await enter(second.body.challenge, lastCode('s@x.com'))).status, 200);
});

test('forgot password: same reply for any email, the code resets once and ends old sessions', async () => {
  const before = (await login('p@x.com')).body.token;
  const known = await call('POST', '/api/auth/forgot', { email: 'p@x.com' });
  await new Promise((r) => setTimeout(r, 300));
  const sent = outbox.length;
  const unknown = await call('POST', '/api/auth/forgot', { email: 'nobody@x.com' });
  assert.deepEqual(unknown, known);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(outbox.length, sent, 'nothing is sent to an unknown address');
  const code = lastCode('p@x.com');
  const reset = (c, password) => call('POST', '/api/auth/reset', { email: 'p@x.com', code: c, password });
  assert.equal((await reset(code, 'short')).status, 400);
  assert.equal((await reset(wrong(code), 'brandnew123')).status, 403);
  assert.equal((await reset(code, 'brandnew123')).status, 200);
  assert.equal((await reset(code, 'another1234')).status, 403);
  assert.equal((await call('GET', '/api/me', null, before)).status, 401);
  assert.equal((await login('p@x.com')).status, 401);
  assert.ok((await login('p@x.com', 'brandnew123')).body.token);
});

test('codes are not stored in readable form', async () => {
  await call('POST', '/api/auth/forgot', { email: 'p@x.com' });
  await new Promise((r) => setTimeout(r, 200));
  const raw = JSON.stringify((await mongoose.connection.db.collection('users').findOne({ email: 'p@x.com' })).codes);
  assert.ok(!raw.includes(lastCode('p@x.com')));
});

test('the operator command resets a locked-out account', async () => {
  const run = spawnSync('node', ['server/reset-password.js', 's@x.com'], { env: { ...process.env, MONGODB_URI: mongod.getUri('acc') }, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const password = run.stdout.match(/Temporary password for \S+ \(\w+\): (\S+)/)[1];
  assert.equal((await login('s@x.com', password)).body.step, 'signin');
});

test('two servers saving at once: a device polling either one misses nothing', async () => {
  const p = (await login('p@x.com', 'brandnew123')).body.token;
  const staff = await User.findById(staffId);
  await User.updateOne({ _id: staff._id }, { $set: { childIds: ['child-a'] } });
  const run = spawnSync('node', ['server/reset-password.js', 's@x.com'], { env: { ...process.env, MONGODB_URI: mongod.getUri('acc') }, encoding: 'utf8' });
  const first = await login('s@x.com', run.stdout.match(/\): (\S+)/)[1]);
  const T = (await enter(first.body.challenge, lastCode('s@x.com'))).body.token;
  assert.ok(p && T);
  const sync = async (since, server) => (await call('GET', `/api/sync?since=${since}`, null, T, server)).body;
  const got = new Set();
  let since = (await sync(0, 0)).latest, done = false;
  const poll = (async () => { for (let i = 0; !done; i++) { const r = await sync(since, i % 2); r.records.forEach((x) => got.add(x.rid)); since = r.latest; } })();
  const ids = Array.from({ length: 400 }, (_, i) => `two-${i}`);
  const statuses = [];
  for (let i = 0; i < ids.length; i += 40) {
    statuses.push(...(await Promise.all(ids.slice(i, i + 40).map((id, n) => call('PUT', `/api/records/reinforcers/${id}`, { childId: 'child-a', data: { id } }, T, n % 2)))).map((r) => r.status));
  }
  done = true;
  await poll;
  (await sync(since, 0)).records.forEach((x) => got.add(x.rid));
  assert.deepEqual([...new Set(statuses)], [200]);
  assert.equal(ids.filter((id) => !got.has(id)).length, 0);
});

test('staff must replace a temporary password before accessing their portal', async () => {
  const email = 'setup-manual@x.com';
  const result = await call('POST', '/api/admin/users', { name: 'Manual Setup', email, role: 'speech', password: 'temporary123', requirePasswordChange: true }, adminToken);
  assert.equal(result.status, 201);
  const signin = await login(email, 'temporary123');
  const next = await enter(signin.body.challenge, lastCode(email));
  assert.equal(next.body.step, 'password');
  assert.equal(next.body.token, undefined);
  assert.equal((await call('GET', '/api/me', null, next.body.challenge)).status, 401);
  const change = (password) => call('POST', '/api/auth/change-temporary-password', { password, challenge: next.body.challenge });
  assert.equal((await change('temporary123')).status, 400);
  const changed = await change('my-own-password-123');
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/me', null, changed.body.token)).status, 200);
  assert.equal((await change('another-password-123')).status, 403);
  assert.equal((await login(email, 'temporary123')).status, 401);
});

test('staff can use a one-time emailed setup link to choose their password', async () => {
  const email = 'setup-email@x.com';
  const created = await call('POST', '/api/admin/users', { name: 'Email Setup', email, role: 'speech', password: 'temporary123', requirePasswordChange: true }, adminToken);
  assert.equal(created.status, 201);
  const mail = await call('POST', `/api/admin/users/${created.body.user.id}/setup-email`, null, adminToken);
  assert.equal(mail.status, 200);
  const welcome = outbox.find((m) => m.to === email);
  assert.match(welcome.subject, /Welcome to Nexia Bridge/);
  assert.match(welcome.text, /speech therapist/);
  assert.match(welcome.text, /مرحباً Email Setup/);
  assert.match(welcome.text, /72 hours/);
  const url = new URL(outbox.find((m) => m.to === email).text.match(/https:\/\/[^\s]+/)[0]);
  assert.equal(url.origin, 'https://app.example.test');
  const params = new URLSearchParams(url.hash.slice(1));
  assert.equal(params.get('setupEmail'), email);
  const password = 'my-own-email-password';
  const reset = () => call('POST', '/api/auth/reset', { email, code: params.get('setupCode'), password });
  assert.equal((await reset()).status, 200);
  assert.equal((await reset()).status, 403);
  const signin = await login(email, password);
  const ready = await enter(signin.body.challenge, lastCode(email));
  assert.equal(ready.status, 200);
  assert.ok(ready.body.token);
});

test('the owner can reset their password by email and sign in again', async () => {
  const email = 'a1@x.com';
  const sentBefore = outbox.length;
  assert.equal((await call('POST', '/api/auth/forgot', { email })).status, 200);
  for (let attempt = 0; outbox.length === sentBefore && attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const password = 'new-owner-password-123';
  const code = lastCode(email);
  assert.equal((await call('POST', '/api/auth/reset', { email, code, password })).status, 200);
  assert.equal((await login(email, adminPassword)).status, 401);
  const session = await login(email, password);
  assert.equal(session.body.step, 'signin');
  assert.equal((await enter(session.body.challenge, lastCode(email))).status, 200);
});

test('without SMTP: development prints the email, production has no mailer', async () => {
  const lines = [];
  const dev = await createMailer({ smtpUrl: '', production: false, log: (l) => lines.push(l) });
  await dev.send('x@y.com', 'S', 'body 123456');
  assert.ok(lines[0].includes('123456'));
  assert.equal(await createMailer({ smtpUrl: '', production: true }), null);
});
