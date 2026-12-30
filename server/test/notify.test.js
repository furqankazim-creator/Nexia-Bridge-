import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../app.js';
import { inQuietHours } from '../notify.js';
import { Child, User, Center } from '../models.js';

// Every module tells the right people: goals, sessions, home tasks, chats, medical records, appointments, invoices.
let mongod, server, app, base;
const pushed = [];
const pushSender = async (messages) => { pushed.push(...messages); return messages.map(() => ({ status: 'ok' })); };
const tok = {};
const ids = {};

const call = async (method, url, body, token) => {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const put = (who, col, rid, data) => call('PUT', `/api/records/${col}/${rid}`, { childId: 'kid', data }, tok[who]);
const alerts = async (who) => (await call('GET', '/api/me/notifications', null, tok[who])).body.notifications;
const has = async (who, prefix) => (await alerts(who)).some((n) => n.id.startsWith(prefix));
const settle = () => new Promise((r) => setTimeout(r, 30)); // push is sent in the background

before(async () => {
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.resolve('server/.mongodb-binaries');
  fs.mkdirSync(process.env.MONGOMS_DOWNLOAD_DIR, { recursive: true });
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri('n'));
  await Center.create({ _id: 'centre-1', name: 'Centre One', type: 'clinic' });
  await Center.create({ _id: 'centre-2', name: 'Centre Two', type: 'clinic' });
  await Child.create({ _id: 'kid', name: 'Lama', inviteCode: 'KIDKID11', centerId: 'centre-1' });
  await Child.create({ _id: 'other', name: 'Other', inviteCode: 'OTHER111', centerId: 'centre-2' });
  const hash = await bcrypt.hash('password123', 4);
  const people = [
    ['parent', { role: 'parent', childIds: ['kid'] }],
    ['stranger', { role: 'parent', childIds: ['other'] }],
    ['speech', { role: 'speech', childIds: ['kid'] }],
    ['ot', { role: 'ot', childIds: ['kid'] }],
    ['otherSpeech', { role: 'speech', childIds: ['other'] }],
    ['sup', { role: 'supervisor', centerId: 'centre-1', scope: 'center', childIds: ['kid'] }],
    ['otherSup', { role: 'supervisor', centerId: 'centre-2', scope: 'center', childIds: ['other'] }],
    ['admin', { role: 'admin', childIds: ['kid', 'other'] }],
  ];
  app = createApp({ jwtSecret: 'notify-secret-notify-secret', staffInviteCode: 'X', authLimit: 10000, staffApproval: false, pushSender });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [key, extra] of people) {
    const u = await User.create({ name: `N ${key}`, email: `${key}@n.com`, passwordHash: hash, ...extra });
    ids[key] = String(u._id);
    tok[key] = (await call('POST', '/api/auth/login', { email: `${key}@n.com`, password: 'password123' })).body.token;
    assert.ok(tok[key], `${key} signs in`);
  }
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

test('goals: submitted → supervisor; approved → therapist and family; returned → therapist', async () => {
  const goal = { id: 'g1', childId: 'kid', discipline: 'speech', name: 'Answers WH questions', therapistName: 'N speech', approvalStatus: 'awaiting_approval', status: 'teaching', submittedAt: '2026-12-01T10:00:00.000Z' };
  assert.equal((await put('speech', 'targets', 'g1', goal)).status, 200);
  assert.ok(await has('sup', 'n-goal-sub-g1'), 'supervisor of the centre is asked');
  assert.ok(!(await has('otherSup', 'n-goal-sub-g1')), 'another centre is not');
  assert.ok(!(await has('parent', 'n-goal')), 'a family never hears about a draft goal');

  assert.equal((await put('sup', 'targets', 'g1', { ...goal, approvalStatus: 'approved' })).status, 200);
  assert.ok(await has('speech', 'n-goal-ok-g1'));
  assert.ok(await has('parent', 'n-goal-new-g1'));
  assert.ok(!(await has('ot', 'n-goal-ok-g1')), 'other disciplines are not told');
  assert.ok(!(await has('stranger', 'n-goal')), 'other families are not told');

  const goal2 = { ...goal, id: 'g2', name: 'Second goal' };
  await put('speech', 'targets', 'g2', goal2);
  await put('sup', 'targets', 'g2', { ...goal2, approvalStatus: 'needs_review', reviewNote: 'Add a mastery criterion' });
  const back = (await alerts('speech')).find((n) => n.id.startsWith('n-goal-back-g2'));
  assert.match(back.description, /mastery criterion/);
  assert.equal(back.titleAr.length > 0, true, 'Arabic text is included');
});

test('sessions: family sees the result, supervisor is asked to sign, therapist hears the decision', async () => {
  const s = { id: 's1', childId: 'kid', role: 'speech', therapistName: 'N speech', targetId: 'g1', targetName: 'Answers WH questions', savedAt: '2026-12-02T10:00:00.000Z', procedureIds: [], measureIds: [], data: {}, notes: 'private SOAP text', summary: { percentIndependent: 80, scoredTrials: 10 } };
  assert.equal((await put('speech', 'savedSessions', 's1', s)).status, 200);
  const fam = (await alerts('parent')).find((n) => n.id === 'n-sess-s1');
  assert.equal(fam.description, 'Answers WH questions: 80%');
  assert.ok(!JSON.stringify(fam).includes('private SOAP'), 'no clinical note text reaches the family');
  assert.ok(await has('sup', 'n-sess-rev-s1'));
  await put('sup', 'savedSessions', 's1', { ...s, review: { status: 'signed', by: 'x', at: 'x' } });
  assert.ok(await has('speech', 'n-sess-dec-s1-signed'));
});

test('home tasks and chats reach the other side only', async () => {
  const task = { id: 'h1', childId: 'kid', title: 'Practise WH at dinner', instructions: '', frequency: 'daily', dueDate: '', assignedBy: 'N speech', done: false, doneAt: null, parentNote: '', createdAt: new Date().toISOString() };
  await put('speech', 'homeTasks', 'h1', task);
  assert.ok(await has('parent', 'n-task-h1'));
  await put('parent', 'homeTasks', 'h1', { ...task, done: true, doneAt: '2026-12-03T18:00:00.000Z', parentNote: 'She did great' });
  const done = (await alerts('speech')).find((n) => n.id.startsWith('n-done-h1'));
  assert.match(done.description, /She did great/);
  assert.ok(!(await has('ot', 'n-done-h1')), 'only the therapist who set it');

  await put('parent', 'messages', 'm1', { id: 'm1', contactId: 'contact-slp', contentEn: 'Question about homework' });
  assert.ok(await has('speech', 'n-in-m1'), 'the speech therapist gets the family message');
  assert.ok(!(await has('ot', 'n-in-m1')), 'the OT does not');
  await put('speech', 'messages', 'm2', { id: 'm2', contactId: 'contact-slp', contentEn: 'Sure, call me', contentAr: 'أكيد، اتصلي بي' });
  const reply = (await alerts('parent')).find((n) => n.id === 'n-in-m2');
  assert.equal(reply.contactId, 'contact-slp');
  assert.equal(reply.descriptionAr, 'أكيد، اتصلي بي');
  await put('speech', 'messages', 'm3', { id: 'm3', contactId: 'contact-ot', contentEn: 'OT, please check her grip' });
  assert.ok(await has('ot', 'n-in-m3'), 'a colleague note reaches the team');
  assert.ok(!(await has('parent', 'n-in-m3')), 'but never the family');
});

test('medical records: only the roles the parent shared with are told', async () => {
  const rec = { id: 'r1', childId: 'kid', title: 'Hearing test', category: 'doctor', date: '2026-11-01', files: [], sharing: { mode: 'private', roles: [] } };
  assert.equal((await put('parent', 'medicalRecords', 'r1', rec)).status, 200);
  assert.ok(!(await has('speech', 'n-med-r1')), 'private stays private');
  await put('parent', 'medicalRecords', 'r1', { ...rec, sharing: { mode: 'roles', roles: ['speech'] } });
  assert.ok(await has('speech', 'n-med-r1'));
  assert.ok(!(await has('ot', 'n-med-r1')));
});

test('a device takes its alerts over once, and new ones keep coming', async () => {
  const list = await alerts('parent');
  assert.ok(list.length > 0);
  assert.equal((await call('PUT', '/api/me/notifications', { notifications: list.map((n) => ({ ...n, read: true })) }, tok.parent)).status, 200);
  assert.equal((await User.findById(ids.parent).lean()).alerts.length, 0, 'nothing left waiting');
  assert.ok((await alerts('parent')).every((n) => n.read), 'read stays read');
  await put('speech', 'messages', 'm4', { id: 'm4', contactId: 'contact-slp', contentEn: 'One more thing' });
  assert.ok(await has('parent', 'n-in-m4'));
});

test('appointments: therapist, double booking, moving, cancelling, reminders, and who may see them', async () => {
  const at = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
  const book = (who, body) => call('POST', '/api/appointments', body, tok[who]);
  const r = await book('speech', { childId: 'kid', title: 'Speech session', startsAt: at(48), endsAt: at(48.75), location: 'Room 2' });
  assert.equal(r.status, 201);
  assert.equal(r.body.appointment.providerName, 'N speech', 'a therapist booking runs it themselves');
  assert.ok(await has('parent', `n-appt-booked-${r.body.appointment.id}`));

  assert.equal((await book('ot', { childId: 'kid', title: 'OT', startsAt: at(48.25) })).status, 409, 'the child is already booked then');
  assert.equal((await book('admin', { childId: 'kid', title: 'OT', startsAt: at(49), providerId: ids.otherSpeech })).status, 400, 'a therapist from another case cannot be booked');
  assert.equal((await book('parent', { childId: 'kid', title: 'x', startsAt: at(50) })).status, 403);

  const id = r.body.appointment.id;
  assert.equal((await call('PATCH', `/api/appointments/${id}`, { startsAt: at(72) }, tok.parent)).status, 403, 'families cannot move bookings');
  const moved = await call('PATCH', `/api/appointments/${id}`, { startsAt: at(72), endsAt: at(72.75) }, tok.speech);
  assert.equal(moved.status, 200);
  assert.ok((await alerts('parent')).some((n) => n.id.startsWith(`n-appt-moved-${id}`)));

  const mine = (await call('GET', '/api/appointments?mine=1', null, tok.speech)).body.appointments;
  assert.deepEqual(mine.map((a) => a.id), [id], 'the therapist sees their own schedule');
  assert.equal((await call('GET', '/api/appointments?childId=kid', null, tok.stranger)).status, 403);

  const soon = (await book('speech', { childId: 'kid', title: 'Tomorrow session', startsAt: at(20) })).body.appointment;
  await app.sendAppointmentReminders();
  await app.sendAppointmentReminders();
  const reminders = (await alerts('parent')).filter((n) => n.id.startsWith(`n-appt-reminder-${soon.id}`));
  assert.equal(reminders.length, 1, 'reminded once');
  assert.ok(!(await alerts('parent')).some((n) => n.id.startsWith(`n-appt-reminder-${id}`)), 'not three days early');

  assert.equal((await call('PATCH', `/api/appointments/${id}/cancel`, {}, tok.speech)).status, 200);
  assert.ok(await has('parent', `n-appt-cancelled-${id}`));
});

test('invoices: the family hears when one is issued', async () => {
  const inv = (await call('POST', '/api/admin/invoices', { description: 'December sessions', amount: 900, childId: 'kid' }, tok.admin)).body.invoice;
  assert.ok(inv, 'invoice created');
  assert.ok(!(await has('parent', `n-inv-${inv.id}`)), 'a draft is not announced');
  assert.equal((await call('PATCH', `/api/admin/invoices/${inv.id}`, { status: 'issued' }, tok.admin)).status, 200);
  assert.ok(await has('parent', `n-inv-${inv.id}`));
});

test('phone alerts: language, switch-off, quiet hours, and tokens belong to one account', async () => {
  const token = 'ExponentPushToken[abcdefghijklmnop]';
  assert.equal((await call('POST', '/api/me/push-token', { token: 'nonsense' }, tok.parent)).status, 400);
  assert.equal((await call('POST', '/api/me/push-token', { token }, tok.stranger)).status, 200);
  assert.equal((await call('POST', '/api/me/push-token', { token }, tok.parent)).status, 200);
  assert.deepEqual((await User.findById(ids.stranger).lean()).pushTokens, [], 'the phone moved to the parent who signed in last');
  assert.equal((await call('PUT', '/api/me/prefs', { language: 'ar' }, tok.parent)).status, 200);

  pushed.length = 0;
  await put('speech', 'messages', 'p1', { id: 'p1', contactId: 'contact-slp', contentEn: 'Hello', contentAr: 'مرحبا' });
  await settle();
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].to, token);
  assert.equal(pushed[0].body, 'مرحبا', 'in the language the parent uses');

  assert.equal((await call('PUT', '/api/me/prefs', { quietHours: { on: true, start: '00:00', end: '23:59', timeZone: 'Asia/Riyadh' } }, tok.parent)).status, 200);
  pushed.length = 0;
  await put('speech', 'messages', 'p2', { id: 'p2', contactId: 'contact-slp', contentEn: 'Late message' });
  await settle();
  assert.equal(pushed.length, 0, 'quiet hours hold the phone alert');
  assert.ok(await has('parent', 'n-in-p2'), 'but it is waiting in the app');

  assert.equal((await call('PUT', '/api/me/prefs', { quietHours: { on: true, start: '25:00', end: '07:00' } }, tok.parent)).status, 400);
  await call('PUT', '/api/me/prefs', { push: false, quietHours: { on: false, start: '21:00', end: '07:00' } }, tok.parent);
  pushed.length = 0;
  await put('speech', 'messages', 'p3', { id: 'p3', contactId: 'contact-slp', contentEn: 'x' });
  await settle();
  assert.equal(pushed.length, 0, 'switched off means off');
  const prefs = (await call('GET', '/api/me/prefs', null, tok.parent)).body.prefs;
  assert.equal(prefs.push, false);
  assert.equal(prefs.devices, 1);
});

test('quiet hours span midnight in the person\'s own time zone', () => {
  const q = (start, end) => ({ quietHours: { on: true, start, end, timeZone: 'Asia/Riyadh' } }); // UTC+3
  const utc = (h, m = 0) => new Date(Date.UTC(2026, 11, 22, h, m));
  assert.equal(inQuietHours(q('21:00', '07:00'), utc(19)), true, '22:00 in Riyadh');
  assert.equal(inQuietHours(q('21:00', '07:00'), utc(3)), true, '06:00 in Riyadh');
  assert.equal(inQuietHours(q('21:00', '07:00'), utc(5)), false, '08:00 in Riyadh');
  assert.equal(inQuietHours({ quietHours: { on: false, start: '00:00', end: '23:59' } }, utc(5)), false);
});

test('session note for the family: the parent gets it, the SOAP text and the admin do not', async () => {
  const sync = async (who) => (await call('GET', '/api/sync?since=0', null, tok[who])).body.records;
  const s = { id: 's-fam', childId: 'kid', role: 'speech', therapistName: 'N speech', targetId: 'g1', targetName: 'Answers WH questions', savedAt: '2026-12-05T10:00:00.000Z', procedureIds: [], measureIds: [], data: {}, notes: '[SOAP NOTE] private assessment', summary: { percentIndependent: 70 }, familyNote: 'We practised "where" questions with pictures. At home: ask where 3 toys are at bath time.' };
  assert.equal((await put('speech', 'savedSessions', 's-fam', s)).status, 200);
  const fam = (await sync('parent')).find((r) => r.rid === 's-fam').data;
  assert.match(fam.familyNote, /bath time/);
  assert.equal(fam.notes, '', 'the SOAP note stays with the team');
  assert.equal((await sync('admin')).find((r) => r.rid === 's-fam')?.data.familyNote, undefined, 'administrators get figures only');
  const alert = (await alerts('parent')).find((n) => n.id === 'n-sess-s-fam');
  assert.match(alert.description, /70%.*where/);

  // A note added after saving reaches the family too; an overlong one is cut.
  await put('speech', 'savedSessions', 's-fam', { ...s, familyNote: 'x'.repeat(900) });
  assert.equal((await sync('parent')).find((r) => r.rid === 's-fam').data.familyNote.length, 600);
  assert.ok((await alerts('parent')).some((n) => n.id.startsWith('n-sess-note-s-fam')));
});

test('home practice: one check-in per task per day, the therapist replies, nobody overwrites the other', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rid = `h1:${today}`;
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  const checkIn = { id: rid, taskId: 'h1', date: today, rating: 'help', note: 'Needed two prompts', photo };

  assert.equal((await put('parent', 'homePractice', `h1:2020-01-01`, { ...checkIn, date: '2020-01-01' })).status, 400, 'not years ago');
  assert.equal((await put('parent', 'homePractice', rid, { ...checkIn, date: '2026-01-01' })).status, 400, 'id and date must agree');
  assert.equal((await put('parent', 'homePractice', `nope:${today}`, { ...checkIn, taskId: 'nope' })).status, 404, 'only for a real task');
  assert.equal((await put('parent', 'homePractice', rid, { ...checkIn, rating: 'great' })).status, 400);
  assert.equal((await put('parent', 'homePractice', rid, { ...checkIn, photo: 'data:text/html;base64,PHNjcmlwdD4=' })).status, 400, 'pictures only');
  assert.equal((await put('speech', 'homePractice', rid, { reply: { text: 'early' } })).status, 404, 'staff cannot invent a check-in');

  assert.equal((await put('parent', 'homePractice', rid, checkIn)).status, 200);
  const logged = (await alerts('speech')).find((n) => n.id === `n-hp-${rid}`);
  assert.match(logged.description, /with help 📷 — “Needed two prompts”/);
  assert.ok(!(await has('ot', `n-hp-${rid}`)), 'only the therapist who set the task');

  // The therapist replies; an out-of-date copy cannot change what the parent reported.
  assert.equal((await put('speech', 'homePractice', rid, { ...checkIn, rating: 'independent', reply: { text: 'Great job, try one prompt tomorrow', by: 'Fake', at: '2000-01-01' } })).status, 200);
  const sync = async (who) => (await call('GET', '/api/sync?since=0', null, tok[who])).body.records;
  let rec = (await sync('parent')).find((r) => r.col === 'homePractice' && r.rid === rid).data;
  assert.equal(rec.rating, 'help', 'the rating is the parent\'s');
  assert.equal(rec.reply.by, 'N speech', 'the server stamps who replied');
  assert.notEqual(rec.reply.at, '2000-01-01');
  assert.ok((await alerts('parent')).some((n) => n.id.startsWith(`n-hp-reply-${rid}`)));

  // The parent updates the day (an old copy without the reply) and the reply stays.
  await put('parent', 'homePractice', rid, { ...checkIn, rating: 'independent', photo: '' });
  rec = (await sync('speech')).find((r) => r.col === 'homePractice' && r.rid === rid).data;
  assert.equal(rec.rating, 'independent');
  assert.equal(rec.photo, undefined);
  assert.equal(rec.reply.text, 'Great job, try one prompt tomorrow');
  assert.equal(rec.by, 'N parent');

  assert.ok(!(await sync('admin')).some((r) => r.col === 'homePractice'), 'administrators never see home practice');
  assert.ok(!(await sync('stranger')).some((r) => r.col === 'homePractice'), 'other families neither');
  assert.equal((await call('DELETE', `/api/records/homePractice/${rid}`, null, tok.speech)).status, 403, 'staff cannot delete a family check-in');
  assert.equal((await call('DELETE', `/api/records/homePractice/${rid}`, null, tok.parent)).status, 200);
});
