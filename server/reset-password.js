/**
 * Way back in when nobody can use the app to reset a password (for example the only administrator).
 * Run on the server, with the production database settings:  npm run reset-password -- admin@example.com
 * Add --enable to also switch a switched-off or waiting account on.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, AuditLog } from './models.js';

const email = process.argv.slice(2).find((a) => !a.startsWith('--'))?.trim().toLowerCase();
const enable = process.argv.includes('--enable');
const stop = async (message, code = 1) => {
  console.log(message);
  await mongoose.disconnect();
  process.exit(code);
};

if (!email) await stop('Usage: npm run reset-password -- someone@example.com [--enable]');
if (!process.env.MONGODB_URI) await stop('Set MONGODB_URI (in .env) to the database you want to change.');
await mongoose.connect(process.env.MONGODB_URI);
const user = await User.findOne({ email });
if (!user) await stop(`No account with the email ${email}.`);

const password = crypto.randomBytes(9).toString('base64url');
user.passwordHash = await bcrypt.hash(password, 12);
user.tokenVersion = (user.tokenVersion ?? 0) + 1;
user.emailVerified = true;
user.codes = undefined;
if (enable) {
  user.disabled = false;
  user.pending = false;
}
await user.save();
await AuditLog.create({ userId: String(user._id), userName: user.name, role: user.role, action: 'account.password_reset_by_operator', details: { enable } });
await stop(`\nTemporary password for ${email} (${user.role}): ${password}\nSign in, then change it under Settings.${user.disabled || user.pending ? '\nThis account is still switched off or waiting: run again with --enable.' : ''}`, 0);
