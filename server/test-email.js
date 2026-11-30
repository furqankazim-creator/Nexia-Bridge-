/**
 * Sends one test message with the email settings in .env, so a wrong setting is found before anyone depends on it:
 *   npm run test-email -- you@example.com
 */
import 'dotenv/config';
import { createMailer } from './mail.js';

const to = process.argv[2];
const smtpUrl = process.env.SMTP_URL || '';

if (!to || !to.includes('@')) {
  console.error('Usage: npm run test-email -- you@example.com');
  process.exitCode = 1;
} else if (!smtpUrl) {
  console.error('SMTP_URL is empty in .env, so no email can be sent. See "Setting up email" in server/README.md.');
  process.exitCode = 1;
} else {
  try {
    const mailer = await createMailer({ smtpUrl, from: process.env.MAIL_FROM, production: true });
    await mailer.send(to, 'Nexia Bridge test email', 'Email from Nexia Bridge works.');
    console.log(`Sent. Check the inbox (and the spam folder) of ${to}.`);
  } catch (error) {
    // The address of the mail server holds the password: never print it.
    console.error(`Not sent: ${String(error.message).split(smtpUrl).join('(SMTP_URL)')}`);
    process.exitCode = 1;
  }
}
