import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import crypto from 'node:crypto';
import { User, Child, Center, Invoice, Appointment, RecordDoc, AuditLog, MedicalFile, ChatFile, nextSeq, FIRST_OWNER_ID, ROLES } from './models.js';
import { createNotifier } from './notify.js';
import { registerAdminRoutes, childProfileFields, childDetailsSchema, childDateError } from './admin.js';
import { createCodes } from './codes.js';
import { getSettings, seatsUsed, publicOrg, outsideHours, invoiceMoney, settingsForChild, forCentre } from './settings.js';
import { POLICY, isStaff, isAdmin, isClinical, canRead, canSeeRecord, shapeData, accessMatrix, hasChild, normalizeSharing, MEDICAL_CATEGORIES, THREAD_OWNER, THREAD_IDS } from './policy.js';

// Record changes worth keeping in the audit trail (routine chat/practice sync is not).
const AUDITED_COLS = new Set(['targets', 'savedSessions', 'bips', 'teamRequests', 'templates', 'medicalRecords']);
const ORG_CHILD = 'org';

const MAX_DATA_BYTES = 256 * 1024;
const MAX_MEDICAL_FILE = 8 * 1024 * 1024;
const MAX_MEDICAL_FILES_PER_CHILD = 300;
const MEDICAL_MIMES = {
  'application/pdf': (b) => b.subarray(0, 4).toString('latin1') === '%PDF',
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b.subarray(1, 4).toString('latin1') === 'PNG',
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};
// Chat photos and documents: the same checks as medical files, plus Word, Excel and PowerPoint.
const MAX_CHAT_FILE = 10 * 1024 * 1024;
const MAX_CHAT_FILES_PER_CHILD = 2000;
const OFFICE_ZIP = (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const OFFICE_OLD = (b) => b.subarray(0, 4).toString('hex') === 'd0cf11e0';
const CHAT_MIMES = {
  ...MEDICAL_MIMES,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': OFFICE_ZIP,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': OFFICE_ZIP,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': OFFICE_ZIP,
  'application/msword': OFFICE_OLD,
  'application/vnd.ms-excel': OFFICE_OLD,
};
// How long the sender can still delete a message for everyone.
const UNSEND_WINDOW_MS = 24 * 60 * 60 * 1000;
// Compared against when an email is unknown, so the reply takes as long as for a wrong password.
const NO_ACCOUNT_HASH = bcrypt.hashSync('no-such-account', 12);
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

const PRACTICE_RATINGS = ['independent', 'help', 'not_yet'];
const PRACTICE_PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
/**
 * A home-practice check-in. The parent writes it (one per task per day, for a task that exists, in the last 60 days);
 * a therapist may only add, change or remove their reply. Who wrote what and when is the server's word.
 */
async function buildHomePractice({ rid, childId, data, was, user, staff }) {
  const now = new Date().toISOString();
  if (!staff) {
    const m = /^([\w-]{1,80}):(\d{4}-\d{2}-\d{2})$/.exec(rid);
    if (!m || data.taskId !== m[1] || data.date !== m[2]) return { error: 'Invalid id.' };
    const task = await RecordDoc.findOne({ col: 'homeTasks', rid: m[1], childId, deleted: false }, '_id');
    if (!task) return { error: 'That home task no longer exists.', status: 404 };
    const day = Date.parse(`${m[2]}T00:00:00Z`);
    if (Number.isNaN(day) || day > Date.now() + 36 * 3_600_000 || day < Date.now() - 60 * 86_400_000) return { error: 'Choose a day in the last 60 days.' };
    if (!PRACTICE_RATINGS.includes(data.rating)) return { error: 'Choose how it went.' };
    const photo = typeof data.photo === 'string' && data.photo ? data.photo : null;
    if (photo && (!PRACTICE_PHOTO.test(photo) || photo.length > 230_000)) return { error: 'That photo is too large or not a picture.' };
    return {
      next: {
        id: rid, childId, taskId: m[1], date: m[2], rating: data.rating, note: clip(data.note, 500),
        ...(photo ? { photo } : {}),
        by: user.name, byId: String(user._id), at: was?.at ?? now, updatedAt: now,
        ...(was?.reply ? { reply: was.reply } : {}),
      },
    };
  }
  if (!was) return { error: 'There is no check-in to reply to yet.', status: 404 };
  const text = clip(data.reply?.text, 500);
  const next = { ...was };
  if (text) next.reply = was.reply?.text === text ? was.reply : { text, by: user.name, byId: String(user._id), role: user.role, at: now };
  else delete next.reply;
  return { next };
}

/** Keep only the known fields of a medical record, in a known shape. Returns an error text if it cannot be saved. */
async function cleanMedicalRecord(data, childId) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || '')) ? data.date : null;
  if (!date) return { error: 'Choose the date of the report.' };
  const title = clip(data.title, 120);
  if (title.length < 2) return { error: 'Give the record a title.' };
  if (!MEDICAL_CATEGORIES.includes(data.category)) return { error: 'Choose a category.' };
  const files = [];
  for (const f of Array.isArray(data.files) ? data.files.slice(0, 5) : []) {
    if (!f || !/^[\w-]{6,64}$/.test(String(f.id))) return { error: 'One attached file is not valid.' };
    const doc = await MedicalFile.findOne({ _id: f.id, childId }, 'name mime size');
    if (!doc) return { error: 'One attached file was not uploaded.' };
    files.push({ id: doc._id, name: doc.name, mime: doc.mime, size: doc.size });
  }
  return {
    next: {
      id: data.id, childId, category: data.category, title, date,
      provider: clip(data.provider, 120), notes: clip(data.notes, 2000),
      sharing: normalizeSharing(data.sharing), files,
      createdAt: typeof data.createdAt === 'string' ? data.createdAt.slice(0, 40) : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES),
  code: z.string().trim().min(1).max(64),
});
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, childIds: u.childIds, centerId: u.centerId ?? null, scope: u.scope ?? 'assigned', title: u.title ?? '', phone: u.phone ?? '', avatar: u.avatar ?? '' });

/** What a supervisor reads before approving a goal. Changing any of it asks for approval again. */
const APPROVED_GOAL_FIELDS = ['name', 'domain', 'operationalDefinition', 'masteryCriterion', 'criterionThreshold', 'baseline'];

export const isDatabaseUnreachable = (err) => /^Mongo(ose)?(ServerSelection|Network|NetworkTimeout|NotConnected|PoolCleared)Error$/.test(err?.name ?? '') || /buffering timed out/.test(err?.message ?? '');

export function createApp({
  jwtSecret, staffInviteCode, corsOrigin = true, authLimit = 30, trustProxy = false,
  staffApproval = true, // self-registered staff wait for an administrator
  mailer = null, // { send(to, subject, text) }; without one the email features are off
  emailVerification = false,
  twoStep = 'off', // 'off' | 'staff' (everyone but parents) | 'all'
  codeCooldownMs,
  localOwnerSetup = false,
  staffSetupUrl,
  pushSender = null, // sends phone alerts (see notify.js); off when not given
}) {
  if (!jwtSecret || jwtSecret.length < 16) throw new Error('JWT secret must be at least 16 characters');
  const app = express();
  const notifier = createNotifier({ pushSender });
  app.disable('x-powered-by');
  // Behind a load balancer the client address comes from X-Forwarded-For; without this every user shares one rate limit.
  if (trustProxy) app.set('trust proxy', trustProxy);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })); // the app is served from another origin than the API
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: authLimit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a few minutes.' } });

  const codes = mailer ? createCodes({ secret: jwtSecret, mailer, cooldownMs: codeCooldownMs }) : null;
  // Settings → Access can override what the server was started with; both need email, so they stay off without it.
  const security = async () => (await getSettings()).security ?? {};
  const isVerifyOn = async () => !!codes && ((await security()).emailVerification ?? emailVerification);
  const needsTwoStep = async (u) => {
    if (!codes) return false;
    const mode = (await security()).twoStep ?? twoStep;
    return mode === 'all' || (mode === 'staff' && u.role !== 'parent');
  };
  // Proof that the password step was passed. It opens nothing by itself.
  const challenge = (u, purpose) => jwt.sign({ sub: String(u._id), p: purpose, v: u.tokenVersion ?? 0 }, jwtSecret, { expiresIn: '10m' });

  /**
   * A change number must become visible in the order it was handed out, or a device that has already read a later
   * number never asks for the earlier one. With a replica set (Atlas) the number and the write share a transaction,
   * which orders them across any number of servers. A single local MongoDB has no transactions: there the queue
   * below keeps the order, for one server only.
   */
  let queue = Promise.resolve();
  let transactions = null;
  const canTransact = async () => {
    if (transactions === null) {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      transactions = !!hello.setName || hello.msg === 'isdbgrid';
    }
    return transactions;
  };
  const commit = (write) => {
    const run = queue.then(async () => {
      let n;
      if (await canTransact()) {
        await mongoose.connection.transaction(async (session) => {
          n = await nextSeq(session);
          await write(n, session);
        });
      } else {
        n = await nextSeq();
        await write(n);
      }
      return n;
    });
    queue = run.catch(() => {});
    return run;
  };

  const temporaryPasswordStep = (user) => ({
    step: 'password', role: user.role, centerId: user.centerId ?? null, challenge: challenge(user, 'password'),
  });
  const sendStaffSetup = codes && staffSetupUrl ? (user, invite) => codes.send(user, 'reset', (code) => {
    const url = new URL(staffSetupUrl);
    url.hash = new URLSearchParams({ setupEmail: user.email, setupCode: code }).toString();
    return url.toString();
  }, invite) : null;
  const sign = (u) => jwt.sign({ sub: String(u._id), v: u.tokenVersion ?? 0 }, jwtSecret, { expiresIn: '30d' });
  // Per account, on top of the per-address limit: guessing one password from many addresses is stopped too.
  const accountLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Math.min(authLimit, 10), skipSuccessfulRequests: true, standardHeaders: false, legacyHeaders: false, keyGenerator: (req) => String(req.body?.email || '').trim().toLowerCase().slice(0, 160), message: { error: 'Too many wrong attempts for this account. Try again in 15 minutes.' } });
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  const audit = async (user, action, details = {}) => {
    try {
      await AuditLog.create({ userId: user ? String(user._id) : undefined, userName: user?.name, role: user?.role, action, details });
    } catch (e) {
      console.error('audit write failed', e.message); // never block the request because the trail failed
    }
  };

  const requireAuth = wrap(async (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Sign in required.' });
    let payload;
    try {
      payload = jwt.verify(token, jwtSecret);
    } catch {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    if (payload.p) return res.status(401).json({ error: 'Finish signing in first.' });
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    if (user.pending) return res.status(401).json({ error: 'This account is waiting for approval.' });
    // A password change or reset ends every session that started before it.
    if ((payload.v ?? 0) !== (user.tokenVersion ?? 0)) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    if (user.disabled) return res.status(401).json({ error: 'This account has been switched off. Contact your administrator.' });
    req.user = user;
    next();
  });

  const requireAdmin = (req, res, next) => (isAdmin(req.user) ? next() : res.status(403).json({ error: 'Administrators only.' }));

  // Liveness for the host's health check; 503 while the database is not connected.
  app.get('/api/health', (_req, res) => (mongoose.connection.readyState === 1 ? res.json({ ok: true }) : res.status(503).json({ ok: false })));

  /* ---------------- auth ---------------- */
  const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Math.min(authLimit, 5), standardHeaders: false, legacyHeaders: false, keyGenerator: (req) => `forgot:${String(req.body?.email || '').trim().toLowerCase().slice(0, 160)}`, message: { error: 'Too many requests for this account. Try again in 15 minutes.' } });
  app.post('/api/auth/setup-owner', authLimiter, wrap(async (req, res) => {
    if (await User.exists({ role: 'admin' })) {
      return res.status(409).json({ error: 'An administrator already exists. Sign in with the existing administrator account.' });
    }
    // The operator enables this on a directly bound loopback API. Require a local browser origin as well.
    const loopback = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
    const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
    if (!localOwnerSetup || !['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      || !loopback.test(req.get('host') ?? '') || !localOrigin.test(req.get('origin') ?? '')) {
      return res.status(403).json({ error: 'Open this app from localhost on the server computer with local owner setup enabled.' });
    }
    const input = registerSchema.pick({ name: true, email: true, password: true }).safeParse({
      name: req.body?.organisationName, email: req.body?.email, password: req.body?.password,
    });
    if (!input.success) return res.status(400).json({ error: 'Enter an organisation name, a valid email, and a password of at least 8 characters.' });

    const { name, email, password } = input.data;
    const verifyOn = await isVerifyOn();
    const children = await Child.find({}, '_id').lean();
    try {
      const user = await User.create({
        _id: FIRST_OWNER_ID, name, email, role: 'admin',
        setupOrganisationName: name, emailVerified: !verifyOn,
        childIds: children.map((child) => child._id),
        passwordHash: await bcrypt.hash(password, 12),
      });
      await audit(user, 'admin.setup_by_operator');
    } catch (error) {
      if (error.code === 11000) {
        if (await User.exists({ role: 'admin' })) {
          return res.status(409).json({ error: 'An administrator already exists. Sign in with the existing administrator account.' });
        }
        return res.status(400).json({ error: 'This email is already in use. Enter a different email for the administrator.' });
      }
      throw error;
    }
    return res.status(201).json({ ok: true });
  }));

  app.post('/api/auth/register', authLimiter, wrap(async (req, res) => {
    if (req.body?.role === 'admin') return res.status(403).json({ error: 'Administrator accounts are set up by your Nexia Bridge operator or organisation administrator.' });
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const field = parsed.error.issues[0].path[0];
      const msg = { email: 'Enter a valid email address.', password: 'Password must be at least 8 characters.', name: 'Enter your name (at least 2 letters).', role: 'Choose a role.', code: 'Enter the invite code.' }[field];
      return res.status(400).json({ error: msg || 'Check your details and try again.' });
    }
    const { name, email, password, role, code } = parsed.data;

    let childIds;
    if (role === 'parent') {
      if (!(await getSettings()).access.familySignup) return res.status(403).json({ error: 'Family sign-up is switched off. Ask your administrator.' });
      const child = await Child.findOne({ inviteCode: code.toUpperCase(), archived: { $ne: true } });
      if (!child) return res.status(403).json({ error: 'That child invite code is not valid.' });
      childIds = [child._id];
    } else {
      const cfg = await getSettings();
      if (!cfg.access.staffSelfRegistration) return res.status(403).json({ error: 'Staff sign-up is switched off. Ask your administrator to create your account.' });
      if (code !== (cfg.staffCode || staffInviteCode)) return res.status(403).json({ error: 'That staff invite code is not valid.' });
      if ((await seatsUsed()) >= cfg.plan.seats) return res.status(409).json({ error: 'All licence seats are in use. Ask your administrator to add seats.' });
      // Children already placed in a centre are reached through that centre, not by a shared code.
      // With approval on, the administrator also chooses which children this person works with.
      childIds = staffApproval ? [] : (await Child.find({ centerId: null, archived: { $ne: true } }, '_id')).map((c) => c._id);
    }

    if (await User.exists({ email })) return res.status(409).json({ error: 'An account with this email already exists.' });
    const pending = staffApproval && role !== 'parent';
    const verifyOn = await isVerifyOn();
    const passwordHash = await bcrypt.hash(password, 12);
    const fields = { name, email, role, childIds, pending, emailVerified: !verifyOn, passwordHash };
    const user = await User.create(fields);
    await audit(user, 'account.register', { role });
    if (verifyOn) {
      await codes.send(user, 'verify');
      return res.status(202).json({ step: 'verify', role, challenge: challenge(user, 'verify') });
    }
    if (pending) return res.status(202).json({ step: 'pending', role });
    res.status(201).json({ token: sign(user), user: publicUser(user) });
  }));

  // The second step of signing in or registering: the code from the email.
  app.post('/api/auth/code', authLimiter, wrap(async (req, res) => {
    const expired = () => res.status(403).json({ error: 'That code is wrong or has expired.' });
    let claim;
    try {
      claim = jwt.verify(String(req.body?.challenge || ''), jwtSecret);
    } catch {
      return res.status(403).json({ error: 'That took too long. Sign in again.' });
    }
    if (!codes || !['verify', 'signin'].includes(claim.p)) return expired();
    const user = await User.findById(claim.sub);
    if (!user || user.disabled || claim.v !== (user.tokenVersion ?? 0)) return expired();
    if (!(await codes.use(user._id, claim.p, req.body?.code))) return expired();
    if (!user.emailVerified) await User.updateOne({ _id: user._id }, { $set: { emailVerified: true } });
    if (user.pending) return res.json({ step: 'pending', role: user.role });
    await audit(user, claim.p === 'verify' ? 'account.email_verified' : 'auth.login', claim.p === 'signin' ? { twoStep: true } : {});
    res.json(user.mustChangePassword ? temporaryPasswordStep(user) : { token: sign(user), user: publicUser(user) });
  }));

  app.get('/api/auth/options', wrap(async (_req, res) => res.json({ passwordReset: !!codes, ownerSetup: localOwnerSetup && !(await User.exists({ role: 'admin' })) })));

  // Always the same answer, so nobody can find out which emails have accounts.
  app.post('/api/auth/forgot', authLimiter, forgotLimiter, wrap(async (req, res) => {
    if (!codes) return res.status(503).json({ error: 'Password reset by email is not set up. Ask your administrator.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const user = email ? await User.findOne({ email }) : null;
    // Not awaited: the reply takes the same time whether or not the account exists.
    if (user && !user.disabled) codes.send(user, 'reset').catch((e) => console.error('reset email failed', e.message));
    res.json({ ok: true });
  }));

  app.post('/api/auth/reset', authLimiter, accountLimiter, wrap(async (req, res) => {
    if (!codes) return res.status(503).json({ error: 'Password reset by email is not set up. Ask your administrator.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) return res.status(400).json({ error: 'The new password must be at least 8 characters.' });
    if (Buffer.byteLength(password) > 72) return res.status(400).json({ error: 'Use a password no longer than 72 bytes.' });
    const user = email ? await User.findOne({ email }) : null;
    if (!user || user.disabled || !(await codes.use(user._id, 'reset', req.body?.code))) return res.status(403).json({ error: 'That code is wrong or has expired.' });
    const version = user.tokenVersion ?? 0;
    const updated = await User.updateOne(
      { _id: user._id, disabled: { $ne: true }, ...(version ? { tokenVersion: version } : { tokenVersion: { $in: [0, null] } }) },
      { $set: { passwordHash: await bcrypt.hash(password, 12), emailVerified: true, mustChangePassword: false }, $inc: { tokenVersion: 1 }, $unset: { codes: 1 } },
    );
    if (updated.modifiedCount !== 1) return res.status(403).json({ error: 'That code is wrong or has expired.' });
    await audit(user, 'account.password_reset_by_email');
    res.json({ ok: true });
  }));

  // Parents may join an additional child with that child's code.
  app.post('/api/me/children', authLimiter, requireAuth, wrap(async (req, res) => {
    if (req.user.role !== 'parent') return res.status(403).json({ error: 'Only parents can join with a code.' });
    if (!(await getSettings()).access.familySignup) return res.status(403).json({ error: 'Family sign-up is switched off. Ask your administrator.' });
    const child = await Child.findOne({ inviteCode: String(req.body?.code || '').trim().toUpperCase(), archived: { $ne: true } });
    if (!child) return res.status(403).json({ error: 'That child invite code is not valid.' });
    if (!req.user.childIds.includes(child._id)) {
      req.user.childIds.push(child._id);
      await req.user.save();
    }
    res.json({ user: publicUser(req.user) });
  }));

  // Families may only see invoices issued for children linked to their own account.
  app.get('/api/me/invoices', requireAuth, wrap(async (req, res) => {
    if (req.user.role !== 'parent') return res.status(403).json({ error: 'Only families can view family invoices.' });
    const invoices = await Invoice.find({ childId: { $in: req.user.childIds }, status: { $in: ['issued', 'paid'] } }).sort({ createdAt: -1 }).lean();
    res.json({ invoices: invoices.map((i) => ({ id: String(i._id), number: i.number, childId: i.childId, description: i.description, amount: i.amount, ...invoiceMoney(i), currency: i.currency, status: i.status, dueDate: i.dueDate ?? null, issuedAt: i.issuedAt ?? null, paidAt: i.paidAt ?? null })) });
  }));

  /* ---------------- appointments ---------------- */
  // A shared timetable: the care team books, moves and cancels; families see their child's bookings.
  // The family and the therapist running the session are told about every change, and reminded the day before.
  const appointmentRow = (a) => ({ id: String(a._id), childId: a.childId, title: a.title, startsAt: a.startsAt, endsAt: a.endsAt ?? null, location: a.location ?? '', status: a.status, providerId: a.providerId ?? null, providerName: a.providerName ?? '' });
  const DEFAULT_MINUTES = 45;
  const endOf = (a) => new Date(a.endsAt ?? new Date(new Date(a.startsAt).getTime() + DEFAULT_MINUTES * 60_000));
  const defaultEnd = async (startsAt) => new Date(new Date(startsAt).getTime() + (await getSettings()).general.appointmentMinutes * 60_000).toISOString();
  const canBook = (u) => isClinical(u) || isAdmin(u);
  /** The first booking that overlaps this time for the same child or the same therapist, if any. */
  const clash = async ({ childId, providerId, startsAt, endsAt, exceptId }) => {
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    const near = await Appointment.find({
      status: 'scheduled',
      ...(exceptId ? { _id: { $ne: exceptId } } : {}),
      $or: [{ childId }, ...(providerId ? [{ providerId }] : [])],
      startsAt: { $lt: end, $gt: new Date(start.getTime() - 24 * 3_600_000) },
    }).lean();
    return near.find((a) => endOf(a) > start) ?? null;
  };
  const appointmentBody = z.object({
    childId: z.string().min(1).max(120),
    title: z.string().trim().min(2).max(120),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime().optional(),
    location: z.string().trim().max(160).optional(),
    providerId: z.string().max(40).nullable().optional(),
  });
  /** The therapist must be an active clinical account that works with this child. */
  const providerFor = async (providerId, childId) => {
    if (!providerId) return { id: null, name: '' };
    const p = mongoose.isValidObjectId(providerId) ? await User.findById(providerId) : null;
    if (!p || p.disabled || p.pending || !isClinical(p) || !(p.childIds.includes(childId) || p.role === 'supervisor')) return null;
    return { id: String(p._id), name: p.name };
  };
  const checkTimes = (startsAt, endsAt) => {
    if (new Date(startsAt).getTime() <= Date.now()) return 'Appointment start time must be in the future.';
    if (endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) return 'End time must be after start time.';
    return null;
  };
  const clashMessage = (c, childId) => `This time overlaps another booking${c.childId === childId ? ' for this child' : ' for this therapist'}: ${c.title} at ${new Date(c.startsAt).toISOString()}.`;

  app.get('/api/appointments', requireAuth, wrap(async (req, res) => {
    // ?mine=1: the signed-in therapist's own upcoming bookings across all their children.
    if (req.query.mine) {
      if (!isClinical(req.user)) return res.status(403).json({ error: 'Only the care team has a schedule.' });
      const list = await Appointment.find({ providerId: String(req.user._id), status: 'scheduled', startsAt: { $gte: new Date(Date.now() - 12 * 3_600_000) } }).sort({ startsAt: 1 }).limit(200).lean();
      return res.json({ appointments: list.filter((a) => hasChild(req.user, a.childId) || req.user.role === 'supervisor').map(appointmentRow) });
    }
    const childId = String(req.query.childId || '');
    if (!childId || !hasChild(req.user, childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    const appointments = await Appointment.find({ childId }).sort({ startsAt: 1 }).lean();
    res.json({ appointments: appointments.map(appointmentRow) });
  }));
  app.post('/api/appointments', requireAuth, wrap(async (req, res) => {
    if (!canBook(req.user)) return res.status(403).json({ error: 'Only the care team can schedule sessions.' });
    const body = appointmentBody.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Enter a session name and valid start time.' });
    const d = body.data;
    if (!hasChild(req.user, d.childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    const timeError = checkTimes(d.startsAt, d.endsAt);
    if (timeError) return res.status(400).json({ error: timeError });
    // A therapist booking without naming anyone runs the session themselves.
    const provider = await providerFor(d.providerId === undefined && req.user.role !== 'supervisor' && isClinical(req.user) ? String(req.user._id) : d.providerId, d.childId);
    if (!provider) return res.status(400).json({ error: 'Choose a therapist who works with this child.' });
    // No end time: the session lasts the organisation's usual length (Settings → General).
    const endsAt = d.endsAt ?? await defaultEnd(d.startsAt);
    const closed = outsideHours(await settingsForChild(d.childId), d.startsAt, endsAt);
    if (closed) return res.status(400).json({ error: closed });
    const c = await clash({ childId: d.childId, providerId: provider.id, startsAt: d.startsAt, endsAt });
    if (c) return res.status(409).json({ error: clashMessage(c, d.childId) });
    const appointment = await Appointment.create({ childId: d.childId, title: d.title, location: d.location, startsAt: new Date(d.startsAt), endsAt: new Date(endsAt), providerId: provider.id, providerName: provider.name, createdBy: String(req.user._id) });
    await audit(req.user, 'appointment.create', { childId: d.childId, appointmentId: String(appointment._id) });
    await notifier.onAppointment('booked', appointment, req.user);
    res.status(201).json({ appointment: appointmentRow(appointment) });
  }));
  // Move a booking or change its details. A moved booking gets a fresh reminder.
  app.patch('/api/appointments/:id', requireAuth, wrap(async (req, res) => {
    if (!canBook(req.user)) return res.status(403).json({ error: 'Only the care team can change appointments.' });
    const appointment = mongoose.isValidObjectId(req.params.id) ? await Appointment.findById(req.params.id) : null;
    if (!appointment || !hasChild(req.user, appointment.childId)) return res.status(404).json({ error: 'Appointment not found.' });
    if (appointment.status !== 'scheduled') return res.status(409).json({ error: 'A cancelled appointment cannot be changed. Book a new one.' });
    const body = appointmentBody.partial().omit({ childId: true }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Check the session name and times.' });
    const d = body.data;
    const startsAt = d.startsAt ?? appointment.startsAt.toISOString();
    const endsAt = d.endsAt !== undefined ? d.endsAt : (!d.startsAt && appointment.endsAt ? appointment.endsAt.toISOString() : await defaultEnd(startsAt));
    const moved = !!d.startsAt && new Date(d.startsAt).getTime() !== appointment.startsAt.getTime();
    if (moved || d.endsAt) {
      const timeError = checkTimes(startsAt, endsAt);
      if (timeError) return res.status(400).json({ error: timeError });
    }
    const provider = d.providerId !== undefined ? await providerFor(d.providerId, appointment.childId) : { id: appointment.providerId, name: appointment.providerName };
    if (!provider) return res.status(400).json({ error: 'Choose a therapist who works with this child.' });
    if (moved || d.endsAt) {
      const closed = outsideHours(await settingsForChild(appointment.childId), startsAt, endsAt);
      if (closed) return res.status(400).json({ error: closed });
    }
    const c = await clash({ childId: appointment.childId, providerId: provider.id, startsAt, endsAt, exceptId: appointment._id });
    if (c) return res.status(409).json({ error: clashMessage(c, appointment.childId) });
    if (d.title) appointment.title = d.title;
    if (d.location !== undefined) appointment.location = d.location;
    appointment.startsAt = new Date(startsAt);
    appointment.endsAt = new Date(endsAt);
    appointment.providerId = provider.id;
    appointment.providerName = provider.name;
    if (moved) appointment.reminderSentAt = null;
    await appointment.save();
    await audit(req.user, 'appointment.update', { childId: appointment.childId, appointmentId: String(appointment._id) });
    if (moved) await notifier.onAppointment('moved', appointment, req.user);
    res.json({ appointment: appointmentRow(appointment) });
  }));
  app.patch('/api/appointments/:id/cancel', requireAuth, wrap(async (req, res) => {
    if (!canBook(req.user)) return res.status(403).json({ error: 'Only the care team can change appointments.' });
    const appointment = mongoose.isValidObjectId(req.params.id) ? await Appointment.findById(req.params.id) : null;
    if (!appointment || !hasChild(req.user, appointment.childId)) return res.status(404).json({ error: 'Appointment not found.' });
    const wasScheduled = appointment.status === 'scheduled';
    appointment.status = 'cancelled';
    await appointment.save();
    await audit(req.user, 'appointment.cancel', { childId: appointment.childId, appointmentId: String(appointment._id) });
    if (wasScheduled) await notifier.onAppointment('cancelled', appointment, req.user);
    res.json({ appointment: appointmentRow(appointment) });
  }));
  /** Reminders for bookings starting within the organisation's reminder time (Settings → General, 24 hours by default). Run every few minutes by index.js. */
  app.sendAppointmentReminders = async (now = new Date()) => {
    const hours = (await getSettings()).general.reminderHours || 24;
    const due = await Appointment.find({ status: 'scheduled', reminderSentAt: null, startsAt: { $gt: now, $lte: new Date(now.getTime() + hours * 3_600_000) } }).limit(500);
    for (const a of due) {
      const claimed = await Appointment.updateOne({ _id: a._id, reminderSentAt: null }, { $set: { reminderSentAt: now } });
      if (claimed.modifiedCount) await notifier.onAppointment('reminder', a, null);
    }
    return due.length;
  };

  app.post('/api/auth/login', authLimiter, accountLimiter, wrap(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your email and password.' });
    const user = await User.findOne({ email: parsed.data.email });
    // Same message for unknown email and wrong password, so accounts cannot be probed.
    const ok = (await bcrypt.compare(parsed.data.password, user?.passwordHash ?? NO_ACCOUNT_HASH)) && !!user;
    if (!ok) {
      await audit(user ?? null, 'auth.login_failed', { email: parsed.data.email });
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    if (user.disabled) return res.status(403).json({ error: 'This account has been switched off. Contact your administrator.' });
    if (!user.emailVerified && (await isVerifyOn())) {
      await codes.send(user, 'verify');
      return res.status(202).json({ step: 'verify', role: user.role, centerId: user.centerId ?? null, challenge: challenge(user, 'verify') });
    }
    if (user.pending) return res.status(403).json({ error: 'Your account is waiting for your administrator to approve it.' });
    if (await needsTwoStep(user)) {
      await codes.send(user, 'signin');
      return res.status(202).json({ step: 'signin', role: user.role, centerId: user.centerId ?? null, challenge: challenge(user, 'signin') });
    }
    await audit(user, 'auth.login');
    res.json(user.mustChangePassword ? temporaryPasswordStep(user) : { token: sign(user), user: publicUser(user) });
  }));

  app.post('/api/auth/change-temporary-password', authLimiter, wrap(async (req, res) => {
    const denied = () => res.status(403).json({ error: 'Sign in again with your temporary password.' });
    let claim;
    try {
      claim = jwt.verify(String(req.body?.challenge ?? ''), jwtSecret);
    } catch {
      return denied();
    }
    if (claim.p !== 'password') return denied();
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Choose a password of at least 8 characters and no more than 72 bytes.' });
    }
    const user = await User.findById(claim.sub);
    if (!user?.mustChangePassword || user.disabled || user.pending || claim.v !== user.tokenVersion) return denied();
    if (await bcrypt.compare(password, user.passwordHash)) return res.status(400).json({ error: 'Choose a different password from the temporary one.' });
    const updated = await User.findOneAndUpdate(
      { _id: user._id, mustChangePassword: true, tokenVersion: claim.v, disabled: { $ne: true }, pending: { $ne: true } },
      { $set: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: false }, $inc: { tokenVersion: 1 }, $unset: { codes: 1 } },
      { returnDocument: 'after' },
    );
    if (!updated) return denied();
    await audit(updated, 'account.password_change');
    res.json({ token: sign(updated), user: publicUser(updated) });
  }));

  // The clinic logo, for headers, reports and printed invoices. Public: an <img> cannot send a sign-in token, and a logo is not private.
  app.get('/api/org/logo', wrap(async (req, res) => {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec((await getSettings()).general.logo || '');
    if (!m) return res.status(404).json({ error: 'No logo.' });
    res.set('Cache-Control', 'public, max-age=86400').type(m[1]).send(Buffer.from(m[2], 'base64'));
  }));

  app.get('/api/me', requireAuth, wrap(async (req, res) => {
    if (req.user.role === 'supervisor') {
      let autoKids = null;
      if (req.user.centerId) autoKids = await Child.find({ centerId: req.user.centerId, archived: { $ne: true } }, '_id');
      else if (req.user.scope === 'all') autoKids = await Child.find({ archived: { $ne: true } }, '_id');
      if (autoKids) {
        const autoIds = autoKids.map((c) => c._id);
        if (autoIds.length !== req.user.childIds.length || autoIds.some((id) => !req.user.childIds.includes(id))) {
          req.user.childIds = autoIds;
          await req.user.save();
        }
      }
    }
    let children = await Child.find({ _id: { $in: req.user.childIds } });
    if (isStaff(req.user)) children = children.filter((c) => !c.archived); // closed cases leave the clinical team's lists
    const childIds = children.map((c) => c._id);
    const staffOn = await User.find({ childIds: { $in: childIds }, role: { $nin: ['parent', 'admin'] }, disabled: { $ne: true }, pending: { $ne: true } });
    const teamOf = (id) => staffOn.filter((u) => u.childIds.includes(id)).map((u) => ({ id: String(u._id), name: u.name, role: u.role, title: u.title || '' }));
    const center = req.user.centerId ? await Center.findById(req.user.centerId) : null;
    let staff;
    if (req.user.role === 'supervisor') {
      const staffFilter = req.user.centerId
        ? { $or: [{ centerId: req.user.centerId }, { childIds: { $in: childIds } }] }
        : req.user.scope === 'all'
        ? {}
        : { childIds: { $in: childIds } };
      const docs = await User.find({ ...staffFilter, role: { $nin: ['parent', 'admin', 'supervisor'] }, disabled: { $ne: true }, pending: { $ne: true } });
      const childSet = new Set(childIds);
      staff = docs.map((u) => ({ id: String(u._id), name: u.name, role: u.role, title: u.title || '', childIds: u.childIds.filter((id) => childSet.has(id)) }));
    }
    const ageOf = (dob) => {
      if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return undefined;
      const [y, m, d] = dob.split('-').map(Number);
      const now = new Date();
      let age = now.getFullYear() - y;
      if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
      return Math.max(0, age);
    };
    const clinicalChildFields = (c) => ({
      preferredName: c.preferredName,
      primaryLanguage: c.primaryLanguage,
      diagnosis: c.diagnosis,
      supportLevel: c.supportLevel,
      medicalAlerts: c.medicalAlerts,
      school: c.school,
      classroom: c.classroom,
      ...(ageOf(c.dateOfBirth) !== undefined ? { age: ageOf(c.dateOfBirth) } : {}),
    });
    // Each child's centre: its contact details and the opening hours and time zone that apply there (its own, or the organisation's).
    const settings = await getSettings();
    const centres = new Map((await Center.find({ _id: { $in: [...new Set(children.map((c) => c.centerId).filter(Boolean))] } }).lean()).map((c) => [c._id, c]));
    const centreOf = (c) => {
      const ce = centres.get(c.centerId);
      if (!ce) return null;
      const rules = forCentre(settings, ce);
      return { id: ce._id, name: ce.name, city: ce.city ?? '', address: ce.address ?? '', phone: ce.contactPhone ?? '', email: ce.contactEmail ?? '', timeZone: rules.general.timeZone, hours: rules.hours.on ? { days: rules.hours.days, start: rules.hours.start, end: rules.hours.end } : null };
    };
    res.json({
      user: { ...publicUser(req.user), centerName: center?.name ?? null },
      org: publicOrg(settings),
      ...(staff ? { staff } : {}),
      // Invite codes are for staff to hand to families; parents never see them.
      // Supervisors receive full case intake details; therapists/teachers receive non-PII clinical & safety details (never raw DOB or National ID).
      children: children.map((c) => ({
        id: c._id, name: c.name, team: teamOf(c._id), center: centreOf(c),
        ...(isStaff(req.user) ? { inviteCode: c.inviteCode } : {}),
        ...(req.user.role === 'supervisor'
          ? childProfileFields(c)
          : isClinical(req.user) || req.user.role === 'parent'
          ? clinicalChildFields(c)
          : {}),
      })),
    });
  }));

  app.patch('/api/supervisor/children/:id', requireAuth, wrap(async (req, res) => {
    if (req.user.role !== 'supervisor' && !isAdmin(req.user)) return res.status(403).json({ error: 'Supervisors only.' });
    const c = await Child.findById(req.params.id);
    if (!c || c.archived) return res.status(404).json({ error: 'Child not found.' });
    if (!hasChild(req.user, c._id)) return res.status(403).json({ error: 'That child is outside your scope.' });
    const profile = childDetailsSchema.safeParse(req.body ?? {});
    if (!profile.success) return res.status(400).json({ error: 'Check the preferred name and dates.' });
    const dateError = childDateError(profile.data.dateOfBirth ?? c.dateOfBirth, profile.data.enrolmentDate ?? c.enrolmentDate);
    if (dateError) return res.status(400).json({ error: dateError });
    const { name } = req.body || {};
    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2) return res.status(400).json({ error: 'Enter the child’s name.' });
      c.name = name.trim().slice(0, 80);
    }
    c.set(profile.data);
    await c.save();
    await audit(req.user, 'admin.update_child', { childId: c._id });
    res.json({ child: { id: c._id, name: c.name, ...childProfileFields(c) } });
  }));

  // Change your own password. Other devices are signed out; this one receives a new session.
  app.post('/api/me/password', authLimiter, requireAuth, wrap(async (req, res) => {
    const current = String(req.body?.current || '');
    const next = req.body?.next;
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) return res.status(400).json({ error: 'The new password must be at least 8 characters.' });
    if (!(await bcrypt.compare(current, req.user.passwordHash))) return res.status(403).json({ error: 'Your current password is incorrect.' });
    req.user.passwordHash = await bcrypt.hash(next, 12);
    req.user.tokenVersion = (req.user.tokenVersion ?? 0) + 1;
    await req.user.save();
    await audit(req.user, 'account.password_change');
    res.json({ token: sign(req.user) });
  }));

  // Update or remove your own profile photo (compressed PNG/JPEG/WebP data URL).
  app.patch('/api/me/avatar', requireAuth, wrap(async (req, res) => {
    const raw = typeof req.body?.avatar === 'string' ? req.body.avatar.trim() : '';
    if (raw && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) || raw.length > 220_000)) {
      return res.status(400).json({ error: 'Choose a PNG, JPG or WebP image under 160 KB.' });
    }
    req.user.avatar = raw;
    await req.user.save();
    res.json({ avatar: req.user.avatar, user: publicUser(req.user) });
  }));

  // Update your own profile details (name, phone, title/relation, and optional avatar).
  app.patch('/api/me/profile', requireAuth, wrap(async (req, res) => {
    const { name, phone, title, avatar } = req.body || {};
    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
        return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      }
      req.user.name = name.trim();
    }
    if (phone !== undefined) {
      const p = String(phone).trim();
      if (p.length > 30 || !/^[+\d\s()-]*$/.test(p)) {
        return res.status(400).json({ error: 'Enter a valid phone number.' });
      }
      req.user.phone = p;
    }
    if (title !== undefined) {
      const t = String(title).trim();
      if (t.length > 80) return res.status(400).json({ error: 'Title must be 80 characters or fewer.' });
      req.user.title = t;
    }
    if (avatar !== undefined) {
      const raw = typeof avatar === 'string' ? avatar.trim() : '';
      if (raw && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw) || raw.length > 220_000)) {
        return res.status(400).json({ error: 'Choose a PNG, JPG or WebP image under 160 KB.' });
      }
      req.user.avatar = raw;
    }
    await req.user.save();
    res.json({ user: publicUser(req.user) });
  }));

  /* ---------------- notifications ---------------- */
  // The person's saved list, with the server's new ones for them first (see notify.js).
  app.get('/api/me/notifications', requireAuth, wrap(async (req, res) => {
    const saved = req.user.notifications ?? [];
    const have = new Set(saved.map((n) => n.id));
    const fresh = (req.user.alerts ?? []).filter((n) => n && !have.has(n.id));
    res.json({ notifications: [...fresh, ...saved].slice(0, 100) });
  }));

  // The signed-in person's own list: only known fields are kept, nobody else can read or write it.
  app.put('/api/me/notifications', requireAuth, wrap(async (req, res) => {
    const list = req.body?.notifications;
    if (!Array.isArray(list) || list.length > 100) return res.status(400).json({ error: 'Send up to 100 notifications.' });
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const ids = new Set();
    const clean = list
      .filter((n) => n && typeof n.id === 'string' && n.id && !ids.has(n.id) && ids.add(n.id)) // one entry per id
      .map((n) => ({
        id: text(n.id, 160), title: text(n.title, 160), description: text(n.description, 300), timestamp: text(n.timestamp, 40),
        type: ['goal', 'message', 'session', 'consent', 'system'].includes(n.type) ? n.type : 'system', read: n.read === true,
        ...(n.at ? { at: text(n.at, 40) } : {}), ...(n.contactId ? { contactId: text(n.contactId, 40) } : {}),
        ...(n.childId ? { childId: text(n.childId, 120) } : {}),
        ...(n.titleAr ? { titleAr: text(n.titleAr, 160) } : {}), ...(n.descriptionAr ? { descriptionAr: text(n.descriptionAr, 300) } : {}),
      }));
    // What the device now holds leaves the waiting list; anything that arrived meanwhile stays for the next fetch.
    await User.updateOne({ _id: req.user._id }, { $set: { notifications: clean }, $pull: { alerts: { id: { $in: clean.map((n) => n.id) } } } });
    res.json({ ok: true });
  }));

  /* ---------------- phone alerts ---------------- */
  // The phone app registers its Expo push token after sign-in and removes it on sign-out.
  const PUSH_TOKEN = /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/;
  app.post('/api/me/push-token', requireAuth, wrap(async (req, res) => {
    const token = String(req.body?.token || '');
    if (!PUSH_TOKEN.test(token)) return res.status(400).json({ error: 'That is not a push token.' });
    // One phone belongs to one account: a token moves to whoever signed in last on that phone.
    await User.updateMany({ pushTokens: token, _id: { $ne: req.user._id } }, { $pull: { pushTokens: token } });
    const tokens = [...(req.user.pushTokens ?? []).filter((t) => t !== token), token].slice(-5);
    await User.updateOne({ _id: req.user._id }, { $set: { pushTokens: tokens } });
    res.json({ ok: true });
  }));
  app.delete('/api/me/push-token', requireAuth, wrap(async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $pull: { pushTokens: String(req.body?.token || '') } });
    res.json({ ok: true });
  }));
  const prefsRow = (u) => ({
    push: u.prefs?.push !== false,
    language: u.prefs?.language === 'ar' ? 'ar' : 'en',
    quietHours: { on: !!u.prefs?.quietHours?.on, start: u.prefs?.quietHours?.start || '21:00', end: u.prefs?.quietHours?.end || '07:00', timeZone: u.prefs?.quietHours?.timeZone || '' },
    devices: (u.pushTokens ?? []).length,
  });
  app.get('/api/me/prefs', requireAuth, wrap(async (req, res) => res.json({ prefs: prefsRow(req.user) })));
  app.put('/api/me/prefs', requireAuth, wrap(async (req, res) => {
    const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
    const body = z.object({
      push: z.boolean().optional(),
      language: z.enum(['en', 'ar']).optional(),
      quietHours: z.object({ on: z.boolean(), start: hhmm, end: hhmm, timeZone: z.string().max(60).optional() }).optional(),
    }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Use times like 21:00.' });
    const d = body.data;
    if (d.quietHours?.timeZone) {
      try { new Intl.DateTimeFormat('en', { timeZone: d.quietHours.timeZone }); } catch { return res.status(400).json({ error: 'Unknown time zone.' }); }
    }
    const set = {};
    if (d.push !== undefined) set['prefs.push'] = d.push;
    if (d.language) set['prefs.language'] = d.language;
    if (d.quietHours) set['prefs.quietHours'] = { on: d.quietHours.on, start: d.quietHours.start, end: d.quietHours.end, timeZone: d.quietHours.timeZone || '' };
    const u = await User.findByIdAndUpdate(req.user._id, { $set: set }, { returnDocument: 'after' });
    res.json({ prefs: prefsRow(u) });
  }));

  /* ---------------- your data ---------------- */
  // A copy of everything the signed-in person is allowed to see, and of what the trail holds about them.
  app.get('/api/me/export', requireAuth, wrap(async (req, res) => {
    const cols = Object.keys(POLICY).filter((c) => canRead(req.user, c));
    const docs = await RecordDoc.find({ col: { $in: cols }, deleted: { $ne: true }, childId: { $in: req.user.childIds } }).sort({ seq: 1 });
    const records = docs.filter((d) => canSeeRecord(req.user, d.col, d.data)).map((d) => ({ col: d.col, rid: d.rid, childId: d.childId, data: shapeData(req.user, d.col, d.data) }));
    const activity = await AuditLog.find({ userId: String(req.user._id) }).sort({ at: -1 }).limit(1000);
    await audit(req.user, 'account.export');
    res.set('Content-Disposition', 'attachment; filename="my-data.json"');
    res.json({ exportedAt: new Date().toISOString(), user: publicUser(req.user), notifications: req.user.notifications ?? [], records, activity: activity.map((a) => ({ at: a.at, action: a.action, details: a.details })) });
  }));

  // Parents may close their own account. Their child's clinical record belongs to the centre and stays there.
  app.delete('/api/me', authLimiter, requireAuth, wrap(async (req, res) => {
    if (req.user.role !== 'parent') return res.status(403).json({ error: 'Ask your administrator to close this account.' });
    if (!(await bcrypt.compare(String(req.body?.password || ''), req.user.passwordHash))) return res.status(403).json({ error: 'Password is incorrect.' });
    await audit(req.user, 'account.delete');
    await User.deleteOne({ _id: req.user._id });
    res.json({ ok: true });
  }));

  /* ---------------- sync ---------------- */
  app.get('/api/sync', requireAuth, wrap(async (req, res) => {
    const since = Math.max(0, parseInt(String(req.query.since ?? '0'), 10) || 0);
    const cols = Object.keys(POLICY).filter((c) => canRead(req.user, c));
    const orgCols = cols.filter((c) => POLICY[c].org);
    const docs = await RecordDoc.find({ seq: { $gt: since }, col: { $in: cols }, $or: [{ childId: { $in: req.user.childIds } }, { childId: ORG_CHILD, col: { $in: orgCols } }] }).sort({ seq: 1 }).limit(2000);
    const records = [];
    for (const d of docs) {
      const visible = !d.deleted && canSeeRecord(req.user, d.col, d.data);
      // Items whose visibility can change (e.g. a plan moved back to draft) are sent as a removal,
      // so they also disappear from a device that already had them. Messages never change
      // visibility, so a hidden message is omitted completely: its existence is not revealed.
      if (!visible && !d.deleted && POLICY[d.col].createOnly) continue;
      records.push({ col: d.col, rid: d.rid, childId: d.childId, data: visible ? shapeData(req.user, d.col, d.data) : null, deleted: !visible, seq: d.seq });
    }
    const latest = docs.length ? docs[docs.length - 1].seq : since;
    res.json({ records, latest, more: docs.length === 2000 });
  }));

  const validate = (req, res) => {
    const { col, rid } = req.params;
    if (!POLICY[col]) return res.status(400).json({ error: `Unknown collection "${col}".` });
    if (!/^[\w:.-]{1,120}$/.test(rid)) return res.status(400).json({ error: 'Invalid id.' });
    return null;
  };

  app.put('/api/records/:col/:rid', requireAuth, wrap(async (req, res) => {
    if (validate(req, res)) return;
    const { col, rid } = req.params;
    const policy = POLICY[col];
    const { childId, data } = req.body || {};
    if (isAdmin(req.user)) {
      // An administrator manages accounts, not clinical records. The one exception: answering a team-change request.
      if (!policy.adminFields) return res.status(403).json({ error: 'Administrators manage accounts, not records.' });
      if (typeof childId !== 'string' || !hasChild(req.user, childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
      const was = await RecordDoc.findOne({ col, rid });
      if (!was || was.deleted || was.childId !== childId) return res.status(404).json({ error: 'Request not found.' });
      const merged = { ...was.data };
      for (const f of policy.adminFields) if (f in (data || {})) merged[f] = data[f];
      if (!['open', 'done', 'declined'].includes(merged.status)) return res.status(400).json({ error: 'Unknown status.' });
      merged.resolvedBy = req.user.name;
      const aseq = await commit((n, session) => RecordDoc.updateOne({ _id: was._id }, { $set: { data: merged, seq: n, updatedBy: String(req.user._id), updatedAt: new Date() } }, { session }));
      if (AUDITED_COLS.has(col)) await audit(req.user, 'record.write', { col, rid, childId });
      await notifier.onRecord({ col, rid, childId, was: was.data, next: merged, actor: req.user });
      return res.json({ ok: true, seq: aseq });
    }
    if (policy.org ? childId !== ORG_CHILD : typeof childId !== 'string' || !hasChild(req.user, childId)) return res.status(403).json({ error: policy.org ? 'This belongs to the whole organisation (childId "org").' : 'You do not have access to this child.' });
    if (!data || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ error: 'data must be an object.' });
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_DATA_BYTES) return res.status(413).json({ error: 'That record is too large.' });

    if (childId !== ORG_CHILD && (await Child.exists({ _id: childId, archived: true })) && isClinical(req.user)) return res.status(409).json({ error: 'This case is archived and read-only.' });

    const staff = isStaff(req.user);
    const clinical = isClinical(req.user);
    if (policy.write === 'parent' && req.user.role !== 'parent') return res.status(403).json({ error: 'Only the parent can change this.' });
    const existing = await RecordDoc.findOne({ col, rid });
    if (existing && existing.childId !== childId) return res.status(409).json({ error: 'That id belongs to another child.' });

    let next = { ...data, childId };
    const supervises = req.user.role === 'supervisor';
    const was = existing && !existing.deleted ? existing.data : null;
    if (col === 'homePractice') {
      const built = await buildHomePractice({ rid, childId, data, was, user: req.user, staff });
      if (built.error) return res.status(built.status ?? 400).json({ error: built.error });
      next = built.next;
    }
    if (col === 'savedSessions') {
      const note = clip(next.familyNote, 600);
      if (note) next.familyNote = note;
      else delete next.familyNote;
    }
    // A new session needs an approved goal: the supervisor has not agreed to this goal yet otherwise.
    if (col === 'savedSessions' && !was && !supervises && typeof data.targetId === 'string') {
      const goal = await RecordDoc.findOne({ col: 'targets', rid: data.targetId, childId });
      const status = goal && !goal.deleted ? goal.data?.approvalStatus : undefined;
      if (status && status !== 'approved') return res.status(409).json({ error: 'This goal is not approved yet. Ask your supervisor to approve it before recording a session.' });
    }
    if (policy.write === 'supervisor' && !supervises) {
      // The one thing a therapist may do: mark feedback about their own work as read.
      if (col !== 'observations' || !was || !(was.therapistId ? was.therapistId === String(req.user.id) : was.therapistName === req.user.name)) return res.status(403).json({ error: 'Only a supervisor can change this.' });
      next = { ...was, ackAt: data.ackAt };
    }
    // A session's sign-off and the supervisor's comments belong to the supervisor. They are put back, not refused,
    // so a therapist's out-of-date copy cannot undo them. Marking the feedback as read is kept.
    if (col === 'savedSessions' && !supervises) {
      if (was?.review) next.review = data.review?.ackAt ? { ...was.review, ackAt: data.review.ackAt } : was.review;
      else delete next.review;
      if (was?.comments) next.comments = was.comments;
      else delete next.comments;
    }
    // Once signed off, a session is closed: a therapist can still mark the feedback as read, and nothing else.
    if (col === 'savedSessions' && !supervises && was?.review?.status === 'signed') {
      next = { ...was, review: next.review, ...(data.commentsAckAt ? { commentsAckAt: data.commentsAckAt } : {}) };
    }
    // Only a supervisor approves a template, and an approved one stays as approved until a supervisor changes it.
    if (col === 'templates' && !supervises) {
      if (was?.status === 'approved') next = { ...was };
      else if (next.status === 'approved') next.status = 'submitted';
    }
    // A signed report is final. A correction is a new report.
    if (col === 'reports' && was?.signedBy) next = { ...was };
    // The signature is the server's, not the device's: who signed, their credential on file and the time are
    // written here, so they cannot be typed in or backdated. A decision that is saved again keeps its first stamp.
    if (supervises) {
      const stamp = { by: req.user.name, byId: String(req.user._id), credential: req.user.title || '', at: new Date().toISOString() };
      if (col === 'savedSessions' && next.review) {
        const first = !was?.review || was.review.status !== next.review.status;
        next.review = first ? { ...next.review, ...stamp } : { ...next.review, by: was.review.by, byId: was.review.byId, credential: was.review.credential, at: was.review.at };
        if (!next.review.credential) delete next.review.credential;
        if (next.review.byId === undefined) delete next.review.byId;
      }
      if (col === 'observations') {
        // Who recorded the observation and when is the server's word too. An edit keeps the first stamp.
        Object.assign(next, was ? { observer: was.observer, observerId: was.observerId, observerCredential: was.observerCredential, at: was.at } : { observer: stamp.by, observerId: stamp.byId, observerCredential: stamp.credential, at: stamp.at });
        if (!next.observerCredential) delete next.observerCredential;
        if (!next.observerId) delete next.observerId;
      }
      if (col === 'reports' && !was?.signedBy) {
        delete next.signedById; delete next.signedCredential;
        if (next.signedBy && !was?.signedBy) Object.assign(next, { signedBy: stamp.by, signedById: stamp.byId, signedCredential: stamp.credential, signedAt: stamp.at });
        else if (!next.signedBy) delete next.signedAt;
      }
    }
    if (policy.write === 'staff' && !clinical) {
      // Parents may only change the allowed fields of a task that already exists.
      if (!policy.parentFields || !existing || existing.deleted) return res.status(403).json({ error: 'Only staff can change this.' });
      next = { ...existing.data };
      for (const f of policy.parentFields) if (f in data) next[f] = data[f];
    }
    // Remembered by the server, so that rewording an approved goal does not open the way to deleting it.
    if (col === 'targets') {
      if (was?.wasApproved || was?.approvalStatus === 'approved') next.wasApproved = true;
      else if (!supervises) delete next.wasApproved;
    }
    // Only a supervisor approves a goal. A goal that is already approved stays so while what was approved is unchanged,
    // and no one else can take the approval away. Anything else is saved as waiting (not refused), so a device with
    // an out-of-date setting loses nothing.
    if (col === 'targets' && !supervises && (next.approvalStatus === 'approved' || was?.approvalStatus === 'approved') && (await getSettings()).policy.requireGoalApproval) {
      const unchanged = !!was && APPROVED_GOAL_FIELDS.every((f) => (was[f] ?? (f === 'baseline' ? 0 : '')) === (next[f] ?? (f === 'baseline' ? 0 : '')));
      if (was?.approvalStatus === 'approved' && unchanged) next.approvalStatus = 'approved';
      else if (next.approvalStatus === 'approved') next.approvalStatus = 'awaiting_approval';
    }
    if (col === 'medicalRecords') {
      const cleaned = await cleanMedicalRecord({ ...data, id: rid }, childId);
      if (cleaned.error) return res.status(400).json({ error: cleaned.error });
      next = cleaned.next;
      // Files taken off the record are removed for good.
      const keep = new Set(next.files.map((f) => f.id));
      const dropped = ((existing && !existing.deleted && existing.data?.files) || []).filter((f) => !keep.has(f.id)).map((f) => f.id);
      if (dropped.length) await MedicalFile.deleteMany({ _id: { $in: dropped }, childId });
    }
    if (col === 'messages' && !staff && !(await getSettings()).policy.parentMessaging) return res.status(403).json({ error: 'Messaging for families is switched off by your administrator.' });
    if (col === 'readMarks') {
      // A mark belongs to the person who made it: the id, the owner and the time it points at are fixed here.
      const at = typeof data.at === 'string' && !Number.isNaN(Date.parse(data.at)) ? new Date(data.at).toISOString() : new Date().toISOString();
      const contactId = String(data.contactId || '');
      if (!THREAD_IDS.includes(contactId)) return res.status(400).json({ error: 'Unknown chat.' });
      if (rid !== `${req.user._id}:${contactId}:${childId}`) return res.status(400).json({ error: 'Invalid id.' });
      next = { id: rid, childId, userId: String(req.user._id), contactId, at };
    }
    if (col === 'messages') {
      if (!THREAD_IDS.includes(next.contactId)) return res.status(400).json({ error: 'Choose which chat this message belongs to.' });
      next.contentEn = clip(next.contentEn, 4000);
      next.contentAr = typeof next.contentAr === 'string' ? clip(next.contentAr, 4000) : next.contentEn;
      if (!next.contentEn && !next.attachment) return res.status(400).json({ error: 'A message needs some text or a voice note.' });
      // A therapist writes to the family only in their own chat. Anything they put in another chat is a note to colleagues.
      if (staff && THREAD_OWNER[req.user.role] !== next.contactId) next.audience = 'staff';
    }
    if (col === 'messages' && next.attachment !== undefined) {
      const at = next.attachment;
      if (at && typeof at === 'object' && typeof at.fileId === 'string' && ['image', 'file'].includes(at.kind)) {
        // A photo or document uploaded first (PUT /api/chat-files): only one this person sent to this chat counts,
        // and what the message says about it (name, type, size) is read from the file itself.
        const file = await ChatFile.findOne({ _id: at.fileId, childId, contactId: next.contactId, uploadedBy: String(req.user._id) }, 'name mime size');
        if (!file) return res.status(400).json({ error: 'That file has not been uploaded to this chat.' });
        if (at.kind === 'image' && !file.mime.startsWith('image/')) return res.status(400).json({ error: 'That file is not a photo.' });
        next.attachment = { kind: at.kind, fileId: file._id, name: file.name, mime: file.mime, size: file.size };
      } else {
        // A small photo or voice note travels inside the message. Keep it to a small, real media data URL.
        const okKind = at && typeof at === 'object' && ['image', 'audio'].includes(at.kind);
        const okSrc = okKind && typeof at.src === 'string' && new RegExp(`^data:${at.kind}/[\\w.+-]+(;[\\w=.+-]+)*;base64,`).test(at.src) && at.src.length <= 230_000;
        if (!okSrc) return res.status(400).json({ error: 'That attachment is not a small photo or voice note.' });
        next.attachment = { kind: at.kind, src: at.src, ...(Number.isFinite(at.seconds) ? { seconds: Math.max(0, Math.min(600, Math.round(at.seconds))) } : {}) };
      }
    }
    if (col === 'messages' && !existing) {
      delete next.unsent; delete next.unsentAt;
      // A reply quotes a message from the same chat that this person can see. The quote is copied from it here.
      const to = next.replyTo && typeof next.replyTo === 'object' && typeof next.replyTo.id === 'string' ? next.replyTo.id : null;
      delete next.replyTo;
      const orig = to && /^[\w:.-]{1,128}$/.test(to) ? await RecordDoc.findOne({ col: 'messages', rid: to, childId, deleted: false }).lean() : null;
      if (orig && orig.data?.contactId === next.contactId && !orig.data.unsent && canSeeRecord(req.user, 'messages', orig.data)) {
        const oa = orig.data.attachment;
        next.replyTo = {
          id: to,
          senderName: clip(orig.data.senderName, 80) || 'Care team',
          text: clip(orig.data.contentEn, 160),
          ...(oa ? { kind: oa.kind, ...(oa.name ? { name: clip(oa.name, 160) } : {}) } : {}),
        };
      }
    }
    if (policy.createOnly) {
      if (existing && !existing.deleted) return res.json({ ok: true, seq: existing.seq, duplicate: true }); // retry-safe
      next.senderId = String(req.user._id); // cannot be forged
      next.senderRole = req.user.role;
      next.senderName = req.user.name;
      // Only staff may mark a message staff-only; parents' messages are always family-visible.
      if (!staff) next.audience = 'family';
      if (!next.createdAt) next.createdAt = new Date().toISOString();
    }

    const seq = await commit((n, session) =>
      RecordDoc.updateOne({ col, rid }, { $set: { childId, data: next, deleted: false, seq: n, updatedBy: String(req.user._id), updatedAt: new Date() } }, { upsert: true, session })
    );
    if (AUDITED_COLS.has(col)) await audit(req.user, 'record.write', { col, rid, childId });
    await notifier.onRecord({ col, rid, childId, was, next, actor: req.user });
    res.json({ ok: true, seq });
  }));

  app.delete('/api/records/:col/:rid', requireAuth, wrap(async (req, res) => {
    if (validate(req, res)) return;
    const { col, rid } = req.params;
    const policy = POLICY[col];
    const allowed = col === 'homePractice' ? req.user.role === 'parent' // a parent may take back a check-in; staff only reply
      : policy.write === 'parent' ? req.user.role === 'parent' : policy.write === 'supervisor' ? req.user.role === 'supervisor' : isClinical(req.user);
    if (!allowed || policy.createOnly) return res.status(403).json({ error: 'You cannot delete this.' });
    const existing = await RecordDoc.findOne({ col, rid });
    if (!existing) return res.json({ ok: true });
    if (col === 'reports' && !existing.deleted && existing.data?.signedBy) return res.status(403).json({ error: 'A signed report cannot be deleted.' });
    // What a supervisor has approved or signed off cannot be removed by anyone else.
    if (req.user.role !== 'supervisor' && !existing.deleted) {
      if (col === 'savedSessions' && existing.data?.review) return res.status(403).json({ error: 'A supervisor has reviewed this session. Only a supervisor can delete it.' });
      if (col === 'templates' && existing.data?.status === 'approved') return res.status(403).json({ error: 'This template is approved. Only a supervisor can delete it.' });
      if (col === 'targets' && (existing.data?.approvalStatus === 'approved' || existing.data?.wasApproved) && (await getSettings()).policy.requireGoalApproval) return res.status(403).json({ error: 'This goal is approved. Only a supervisor can delete it.' });
    }
    if (col === 'medicalRecords' && existing.data?.files?.length) {
      if (!hasChild(req.user, existing.childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
      await MedicalFile.deleteMany({ _id: { $in: existing.data.files.map((f) => f.id) }, childId: existing.childId });
    }
    if (!(policy.org && existing.childId === ORG_CHILD) && !hasChild(req.user, existing.childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    if (policy.write !== 'parent' && existing.childId !== ORG_CHILD && (await Child.exists({ _id: existing.childId, archived: true }))) return res.status(409).json({ error: 'This case is archived and read-only.' });
    const seq = await commit((n, session) => RecordDoc.updateOne({ _id: existing._id }, { $set: { data: null, deleted: true, seq: n, updatedBy: String(req.user._id), updatedAt: new Date() } }, { session }));
    if (AUDITED_COLS.has(col)) await audit(req.user, 'record.delete', { col, rid, childId: existing.childId });
    res.json({ ok: true, seq });
  }));

  /* ---------------- medical files ---------------- */
  const fileId = (req, res) => (/^[\w-]{6,64}$/.test(req.params.id) ? true : (res.status(400).json({ error: 'Invalid id.' }), false));

  app.put('/api/medical-files/:id', requireAuth, express.raw({ type: () => true, limit: MAX_MEDICAL_FILE }), wrap(async (req, res) => {
    if (!fileId(req, res)) return;
    if (req.user.role !== 'parent') return res.status(403).json({ error: 'Only the parent can add medical files.' });
    const childId = String(req.query.childId || '');
    if (!hasChild(req.user, childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const body = req.body;
    if (!MEDICAL_MIMES[mime]) return res.status(415).json({ error: 'Only PDF, JPG, PNG or WebP files can be saved.' });
    if (!Buffer.isBuffer(body) || body.length < 16) return res.status(400).json({ error: 'That file is empty.' });
    if (!MEDICAL_MIMES[mime](body)) return res.status(415).json({ error: 'That file does not look like a real ' + mime.split('/')[1].toUpperCase() + '.' });
    const was = await MedicalFile.findById(req.params.id, 'childId');
    if (was && was.childId !== childId) return res.status(409).json({ error: 'That id belongs to another child.' });
    if (!was && (await MedicalFile.countDocuments({ childId })) >= MAX_MEDICAL_FILES_PER_CHILD) return res.status(409).json({ error: 'This child has reached the file limit.' });
    const name = clip(String(req.query.name || 'report'), 160) || 'report';
    await MedicalFile.findOneAndUpdate({ _id: req.params.id }, { $set: { childId, uploadedBy: String(req.user._id), name, mime, size: body.length, data: body } }, { upsert: true });
    res.json({ ok: true, id: req.params.id, name, mime, size: body.length });
  }));

  app.get('/api/medical-files/:id', requireAuth, wrap(async (req, res) => {
    if (!fileId(req, res)) return;
    if (isAdmin(req.user)) return res.status(403).json({ error: 'Administrators cannot open medical files.' });
    const file = await MedicalFile.findById(req.params.id);
    if (!file || !hasChild(req.user, file.childId)) return res.status(404).json({ error: 'File not found.' });
    if (req.user.role !== 'parent') {
      // Staff open a file only while a record that the parent shared with them still points to it.
      const rec = await RecordDoc.findOne({ col: 'medicalRecords', childId: file.childId, deleted: false, 'data.files.id': file._id });
      if (!rec || !canSeeRecord(req.user, 'medicalRecords', rec.data)) return res.status(404).json({ error: 'File not found.' });
      await audit(req.user, 'medical.view', { childId: file.childId, rid: rec.rid });
    }
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    res.send(file.data);
  }));

  app.delete('/api/medical-files/:id', requireAuth, wrap(async (req, res) => {
    if (!fileId(req, res)) return;
    if (req.user.role !== 'parent') return res.status(403).json({ error: 'Only the parent can remove medical files.' });
    const file = await MedicalFile.findById(req.params.id, 'childId');
    if (!file) return res.json({ ok: true });
    if (!hasChild(req.user, file.childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    if (await RecordDoc.exists({ col: 'medicalRecords', childId: file.childId, deleted: false, 'data.files.id': file._id })) return res.status(409).json({ error: 'Remove the file from its record first.' });
    await MedicalFile.deleteOne({ _id: file._id });
    res.json({ ok: true });
  }));

  /* ---------------- chat photos and documents ---------------- */
  // Uploaded first, then sent: the message carries only the file's id. Who can open it follows the message:
  // whoever can see the message in the chat (a parent never sees a team-only note) and the person who sent it.
  app.put('/api/chat-files/:id', requireAuth, express.raw({ type: () => true, limit: MAX_CHAT_FILE }), wrap(async (req, res) => {
    if (!fileId(req, res)) return;
    if (isAdmin(req.user)) return res.status(403).json({ error: 'Administrators manage accounts, not chats.' });
    const childId = String(req.query.childId || '');
    const contactId = String(req.query.contactId || '');
    if (!hasChild(req.user, childId)) return res.status(403).json({ error: 'You do not have access to this child.' });
    if (!THREAD_IDS.includes(contactId)) return res.status(400).json({ error: 'Choose which chat this file belongs to.' });
    if (!isStaff(req.user) && !(await getSettings()).policy.parentMessaging) return res.status(403).json({ error: 'Messaging for families is switched off by your administrator.' });
    if (isClinical(req.user) && (await Child.exists({ _id: childId, archived: true }))) return res.status(409).json({ error: 'This case is archived and read-only.' });
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const body = req.body;
    if (!CHAT_MIMES[mime]) return res.status(415).json({ error: 'Send a photo (JPG, PNG, WebP), a PDF, or a Word, Excel or PowerPoint file.' });
    if (!Buffer.isBuffer(body) || body.length < 16) return res.status(400).json({ error: 'That file is empty.' });
    if (!CHAT_MIMES[mime](body)) return res.status(415).json({ error: 'That file is not what its name says.' });
    const was = await ChatFile.findById(req.params.id, 'childId uploadedBy');
    if (was && (was.childId !== childId || was.uploadedBy !== String(req.user._id))) return res.status(409).json({ error: 'That id is already used.' });
    if (!was && (await ChatFile.countDocuments({ childId })) >= MAX_CHAT_FILES_PER_CHILD) return res.status(409).json({ error: 'This child’s chats have reached the file limit.' });
    const name = clip(String(req.query.name || 'file'), 160) || 'file';
    await ChatFile.findOneAndUpdate({ _id: req.params.id }, { $set: { childId, contactId, uploadedBy: String(req.user._id), name, mime, size: body.length, data: body } }, { upsert: true });
    res.json({ ok: true, id: req.params.id, name, mime, size: body.length });
  }));

  app.get('/api/chat-files/:id', requireAuth, wrap(async (req, res) => {
    if (!fileId(req, res)) return;
    const file = await ChatFile.findById(req.params.id);
    if (!file || !hasChild(req.user, file.childId)) return res.status(404).json({ error: 'File not found.' });
    if (file.uploadedBy !== String(req.user._id)) {
      const msg = await RecordDoc.findOne({ col: 'messages', childId: file.childId, deleted: false, 'data.attachment.fileId': file._id }).lean();
      if (!msg || !canSeeRecord(req.user, 'messages', msg.data)) return res.status(404).json({ error: 'File not found.' });
    }
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=86400',
    });
    res.send(file.data);
  }));

  // Delete for everyone: only the sender, within a day. The message stays in the chat as "deleted", without its words or file.
  app.post('/api/messages/:rid/unsend', requireAuth, wrap(async (req, res) => {
    const rid = String(req.params.rid);
    const existing = await RecordDoc.findOne({ col: 'messages', rid });
    if (!existing || existing.deleted || !hasChild(req.user, existing.childId)) return res.status(404).json({ error: 'Message not found.' });
    const d = existing.data || {};
    if (d.senderId !== String(req.user._id)) return res.status(403).json({ error: 'You can only delete your own messages.' });
    if (d.unsent) return res.json({ ok: true, seq: existing.seq });
    if (Date.now() - Date.parse(d.createdAt || 0) > UNSEND_WINDOW_MS) return res.status(409).json({ error: 'Messages can be deleted for everyone only within 24 hours.' });
    const keep = { id: d.id, childId: d.childId, contactId: d.contactId, senderId: d.senderId, senderRole: d.senderRole, senderName: d.senderName, audience: d.audience, createdAt: d.createdAt, contentEn: '', contentAr: '', unsent: true, unsentAt: new Date().toISOString() };
    const seq = await commit((n, session) => RecordDoc.updateOne({ _id: existing._id }, { $set: { data: keep, seq: n, updatedBy: String(req.user._id), updatedAt: new Date() } }, { session }));
    if (d.attachment?.fileId) await ChatFile.deleteOne({ _id: d.attachment.fileId, childId: existing.childId });
    // Its alert goes too, so the words do not stay behind in anyone's bell.
    const alertId = `n-in-${rid}`;
    await User.updateMany({ childIds: existing.childId }, { $pull: { alerts: { id: alertId }, notifications: { id: alertId } } });
    res.json({ ok: true, seq });
  }));

  registerAdminRoutes(app, { requireAuth, requireAdmin, wrap, audit, staffInviteCode, sendStaffSetup, notifier, emailReady: !!codes, securityDefaults: { emailVerification, twoStep } });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large.' });
    if (err.code === 11000) return res.status(409).json({ error: 'That already exists.' }); // two identical requests at once
    // A dropped network is not a fault in the app: one line in the log, and 503 so the device tries again later.
    if (isDatabaseUnreachable(err)) {
      console.error(`database unreachable (${err.name}): check the internet connection`);
      return res.status(503).json({ error: 'The database cannot be reached. Check the internet connection and try again.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return app;
}
