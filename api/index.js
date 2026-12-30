import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { splitRemedialThread } from '../server/migrations.js';
import { expoPushSender } from '../server/notify.js';
import { createMailer } from '../server/mail.js';

let dbReady = null;
let appPromise = null;

async function ensureDb() {
  if (mongoose.connection.readyState === 1) return;
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI environment variable is not set in Vercel.');
  }
  if (!dbReady) {
    dbReady = mongoose
      .connect(process.env.MONGODB_URI, { bufferCommands: true })
      .then(async () => {
        try {
          await splitRemedialThread();
        } catch {
          // ignore if already migrated
        }
      })
      .catch((err) => {
        dbReady = null;
        throw err;
      });
  }
  await dbReady;
}

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const jwtSecret = process.env.JWT_SECRET || 'nexia-vercel-fallback-change-me-32chars';
      const staffInviteCode = (process.env.STAFF_INVITE_CODE || 'NEXIA2026').trim().toUpperCase();
      const smtpUrl = process.env.SMTP_URL || '';
      const mailer = await createMailer({
        smtpUrl,
        from: process.env.MAIL_FROM,
        production: true,
      });
      const emailVerification = (process.env.EMAIL_VERIFICATION || 'off') === 'on';
      const twoStep = process.env.TWO_STEP || (smtpUrl ? 'staff' : 'off');
      const pushSender = process.env.PUSH === 'off' ? null : expoPushSender;
      const corsOrigin = process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
        : true;

      return createApp({
        pushSender,
        localOwnerSetup: false,
        staffSetupUrl: smtpUrl ? process.env.STAFF_SETUP_URL?.trim() : undefined,
        mailer,
        emailVerification,
        twoStep,
        jwtSecret,
        staffInviteCode,
        authLimit: Number(process.env.AUTH_LIMIT) || 30,
        corsOrigin,
        trustProxy: 1,
      });
    })();
  }
  return appPromise;
}

export default async function handler(req, res) {
  try {
    await ensureDb();
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error('Vercel API error:', err);
    res.status(500).json({ error: err?.message || 'Server initialization failed.' });
  }
}
