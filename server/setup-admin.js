import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog, Child, FIRST_OWNER_ID, User } from './models.js';

const input = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
  name: z.string().trim().min(2).max(80),
}).safeParse({ email: process.argv[2], name: process.argv[3] });

async function setup() {
  if (!input.success) throw new Error('Usage: npm run setup-admin -- owner@example.com "Owner Name"');
  if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI to the database where you want to set up the owner.');
  await mongoose.connect(process.env.MONGODB_URI);
  const { email, name } = input.data;
  if (await User.exists({ role: 'admin' })) throw new Error('An administrator already exists. Sign in with that account.');
  const password = crypto.randomBytes(18).toString('base64url');
  const children = await Child.find({}, '_id').lean();
  const user = await User.create({
    // This fixed ID also prevents concurrent setup commands from creating two first owners.
    _id: FIRST_OWNER_ID,
    email, name, role: 'admin', emailVerified: true,
    childIds: children.map((child) => child._id),
    passwordHash: await bcrypt.hash(password, 12),
  });
  console.log(`Administrator created for ${email}. Temporary password: ${password}`);
  await AuditLog.create({ userId: String(user._id), userName: name, role: 'admin', action: 'admin.setup_by_operator' });
}

try {
  await setup();
} catch (error) {
  console.error(error.code === 11000 ? 'An administrator was just created or this email is already in use.' : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
