/**
 * Sending sign-in codes. With SMTP_URL set, real email goes out. Without it, development prints the message to the
 * console so the flows can be tried; production has no mailer at all, and the email features stay off.
 */
export async function createMailer({ smtpUrl, from, production, log = console.log }) {
  if (smtpUrl) {
    const { createTransport } = await import('nodemailer');
    const transport = createTransport(smtpUrl);
    return { send: (to, subject, text) => transport.sendMail({ from: from || 'no-reply@localhost', to, subject, text }) };
  }
  if (production) return null;
  return { send: async (to, subject, text) => log(`\n----- email (not sent: SMTP_URL is empty) -----\nTo: ${to}\nSubject: ${subject}\n${text}\n-----------------------------------------------`) };
}
