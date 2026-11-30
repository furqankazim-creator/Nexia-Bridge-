import crypto from 'node:crypto';
import { User } from './models.js';

/** Six-digit codes sent by email: short-lived, a few tries only, and stored only as a keyed hash. */
export const CODE_MINUTES = 10;
const TRIES = 5;

const TEXT = {
  verify: ['Confirm your email', 'Your Nexia Bridge confirmation code is'],
  signin: ['Your sign-in code', 'Your Nexia Bridge sign-in code is'],
  reset: ['Reset your password', 'Your Nexia Bridge password reset code is'],
};

export function createCodes({ secret, mailer, cooldownMs = 60_000 }) {
  const hash = (purpose, userId, code) => crypto.createHmac('sha256', secret).update(`${purpose}:${userId}:${code}`).digest('hex');
  return {
    /** Email a new code. Within the cooldown the earlier one stays valid, so tries cannot be topped up by asking again. */
    async send(user, purpose, setupLink) {
      const was = user.codes?.[purpose];
      if (was?.sentAt && Date.now() - new Date(was.sentAt).getTime() < cooldownMs && was.tries < TRIES) return false;
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const key = `codes.${purpose}`;
      const codeHash = hash(purpose, user._id, code);
      await User.updateOne({ _id: user._id }, { $set: { [key]: { hash: codeHash, expires: new Date(Date.now() + CODE_MINUTES * 60_000), tries: 0, sentAt: new Date() } } });
      const [subject, lead] = TEXT[purpose];
      try {
        const message = setupLink
          ? `Choose your Nexia Bridge password: ${setupLink(code)}\nThis link works once and expires in ${CODE_MINUTES} minutes.`
          : `${lead} ${code}\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email.`;
        await mailer.send(user.email, `Nexia Bridge: ${setupLink ? 'Set up your account' : subject}`, message);
      } catch (error) {
        await User.updateOne({ _id: user._id, [`${key}.hash`]: codeHash }, { $unset: { [key]: 1 } });
        throw error;
      }
      return true;
    },
    /** True once, for the right code. Every attempt is counted first, so parallel guesses cannot slip past the limit. */
    async use(userId, purpose, code) {
      const user = await User.findOneAndUpdate(
        { _id: userId, [`codes.${purpose}.tries`]: { $lt: TRIES }, [`codes.${purpose}.expires`]: { $gt: new Date() } },
        { $inc: { [`codes.${purpose}.tries`]: 1 } },
        { returnDocument: 'after' }
      );
      if (!user) return false;
      const want = Buffer.from(user.codes[purpose].hash, 'hex');
      if (!crypto.timingSafeEqual(want, Buffer.from(hash(purpose, user._id, String(code || '').trim()), 'hex'))) return false;
      const taken = await User.updateOne({ _id: userId, [`codes.${purpose}.hash`]: user.codes[purpose].hash }, { $unset: { [`codes.${purpose}`]: 1 } });
      return taken.modifiedCount === 1;
    },
  };
}
