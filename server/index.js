import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { splitRemedialThread } from './migrations.js';
import { expoPushSender } from './notify.js';
import { createMailer } from './mail.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PROD = process.env.NODE_ENV === 'production';
const LOCAL_DB = process.argv.includes('--local');
const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || (PROD ? '0.0.0.0' : '127.0.0.1');
const MONGO_PORT = 27018;
if (PROD && LOCAL_DB) throw new Error('The bundled local database is available in development only.');

function portInUse(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', (error) => {
      if (error.code === 'ECONNREFUSED') resolve(false);
      else reject(error);
    });
  });
}

async function checkApiPort() {
  if (PORT === 0) return;
  const address = HOST === '0.0.0.0' ? '127.0.0.1' : HOST === '::' ? '::1' : HOST;
  if (!(await portInUse(address, PORT))) return;
  const apiHost = net.isIPv6(address) ? `[${address}]` : address;
  const apiUrl = `http://${apiHost}:${PORT}`;
  const healthy = await fetch(`${apiUrl}/api/health`, { signal: AbortSignal.timeout(1500) })
    .then(async (response) => response.ok && (await response.json()).ok === true)
    .catch(() => false);
  if (healthy && !PROD) {
    console.log(`Nexia Bridge API is already running at ${apiUrl}. Use the running API.`);
    process.exit(0);
  }
  console.error(`API address ${apiUrl} is already in use. Stop the existing listener or choose another PORT.`);
  process.exit(1);
}

async function checkLocalDatabasePort() {
  if (!(await portInUse('127.0.0.1', MONGO_PORT))) return;
  console.error(`Local MongoDB port ${MONGO_PORT} is already in use. Stop the process using that port before starting another local API.`);
  process.exit(1);
}

function secret(name, devFile, bytes) {
  if (process.env[name]) return process.env[name];
  if (PROD) throw new Error(`${name} must be set when NODE_ENV=production`);
  // Development only: generate once and keep it, so sessions survive restarts.
  const f = path.join(here, '.data', devFile);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(bytes).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(f, 'utf8').trim();
}

async function connect() {
  if (!LOCAL_DB && process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB: connected to MONGODB_URI');
    return null;
  }
  if (PROD) throw new Error('MONGODB_URI must be set when NODE_ENV=production');
  await checkLocalDatabasePort();
  // Development: a real MongoDB 7 process with data kept in server/.data/db.
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.join(here, '.data', 'db');
  fs.mkdirSync(dbPath, { recursive: true });
  process.env.MONGOMS_DOWNLOAD_DIR ||= path.join(here, '.mongodb-binaries');
  const mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' }, instance: { dbPath, port: MONGO_PORT, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongod.getUri('nexia'));
  console.log('MongoDB: development database at server/.data/db (set MONGODB_URI to use your own)');
  return mongod;
}

let mongod;
await checkApiPort();
try {
  mongod = await connect();
} catch (error) {
  if (LOCAL_DB || !process.env.MONGODB_URI) throw error;
  console.error(`MongoDB connection failed (${error.name ?? 'Error'}). Verify the configured database, its network access and TLS connectivity.`);
  if (!PROD) console.error('For local development with the bundled database, run npm run server:local.');
  process.exit(1);
}

// One-time data moves for older databases, before any request is served.
const movedToRemedial = await splitRemedialThread();
if (movedToRemedial) console.log(`Chats: moved ${movedToRemedial} remedial-teacher message(s) into their own chat.`);

// The driver reconnects by itself; say when the connection drops and when it is back.
mongoose.connection.on('disconnected', () => console.warn(`${new Date().toLocaleTimeString()} MongoDB: connection lost, retrying…`));
mongoose.connection.on('reconnected', () => console.log(`${new Date().toLocaleTimeString()} MongoDB: connected again`));

const jwtSecret = secret('JWT_SECRET', 'jwt-secret', 32);
const staffInviteCode = process.env.STAFF_INVITE_CODE || (PROD ? null : secret('STAFF_INVITE_CODE', 'staff-code', 4).toUpperCase());
if (!staffInviteCode) throw new Error('STAFF_INVITE_CODE must be set when NODE_ENV=production');
if (!PROD) console.log(`\nStaff invite code (therapists, teachers, supervisors): ${staffInviteCode}`);

if (PROD && !process.env.CORS_ORIGIN) throw new Error('CORS_ORIGIN must be set when NODE_ENV=production (the address of the web app)');
if (PROD && jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');

// Email: with SMTP_URL, verification and two-step sign-in are on unless switched off. Without it they stay off
// (development prints reset codes on this console; turn the others on with EMAIL_VERIFICATION=on / TWO_STEP=staff).
const smtpUrl = process.env.SMTP_URL || '';
const mailer = await createMailer({ smtpUrl, from: process.env.MAIL_FROM, production: PROD });
const emailVerification = (process.env.EMAIL_VERIFICATION || (smtpUrl ? 'on' : 'off')) === 'on';
const twoStep = process.env.TWO_STEP || (smtpUrl ? 'staff' : 'off');
if (!['off', 'staff', 'all'].includes(twoStep)) throw new Error('TWO_STEP must be off, staff or all');
if (PROD && !mailer) console.warn('WARNING: SMTP_URL is not set. Password reset by email, email verification and two-step sign-in are OFF.');

// Real setup email requires both SMTP and an app URL the recipient can open.
const staffSetupUrl = smtpUrl ? process.env.STAFF_SETUP_URL?.trim() : undefined;
if (staffSetupUrl) {
  const url = new URL(staffSetupUrl);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('STAFF_SETUP_URL must be an HTTPS app URL.');
  }
}
const localOwnerSetup = process.env.LOCAL_OWNER_SETUP === 'on';
if (localOwnerSetup && (HOST !== '127.0.0.1' || process.env.TRUST_PROXY)) {
  throw new Error('LOCAL_OWNER_SETUP requires HOST=127.0.0.1 and a direct connection without a reverse proxy.');
}
// Phone alerts go through Expo's push service (no key needed). PUSH=off keeps them in the app only.
const pushSender = process.env.PUSH === 'off' ? null : expoPushSender;
const app = createApp({ pushSender, localOwnerSetup, staffSetupUrl, mailer, emailVerification, twoStep, jwtSecret, staffInviteCode, authLimit: Number(process.env.AUTH_LIMIT) || 30, corsOrigin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()) : true, trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : false });
// Day-before appointment reminders: checked every five minutes.
const reminders = setInterval(() => app.sendAppointmentReminders().catch((e) => console.warn(`Reminders: ${e.message}`)), 5 * 60_000);
reminders.unref();
const server = app.listen(PORT, HOST, () => {
  console.log(`\nNexia Bridge API listening on http://${HOST}:${PORT}`);
  console.log(`Staff need administrator approval · email verification ${emailVerification && mailer ? 'on' : 'off'} · two-step sign-in ${mailer ? twoStep : 'off'}`);
});
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`API port ${PORT} on ${HOST} was taken during startup. Stop the existing listener or choose another PORT.`);
  void shutdown(1);
});

process.on('unhandledRejection', (e) => console.error('unhandled rejection', e));
process.on('uncaughtException', (e) => { console.error('uncaught exception', e); process.exit(1); }); // the host restarts the process

const shutdown = async (exitCode = 0) => {
  server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop({ doCleanup: false });
  process.exit(exitCode);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
