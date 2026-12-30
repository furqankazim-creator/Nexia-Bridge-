import crypto from 'node:crypto';
import { User } from './models.js';

/** Six-digit codes sent by email: short-lived, a few tries only, and stored only as a keyed hash. */
export const CODE_MINUTES = 10;
const TRIES = 5;
/** A welcome link must survive a weekend, unlike a sign-in code. */
export const INVITE_HOURS = 72;

const TEXT = {
  verify: ['Confirm your email', 'Your Nexia Bridge confirmation code is'],
  signin: ['Your sign-in code', 'Your Nexia Bridge sign-in code is'],
  reset: ['Reset your password', 'Your Nexia Bridge password reset code is'],
};

const ROLE_EN = { behavior: 'behaviour therapist', speech: 'speech therapist', ot: 'occupational therapist', remedial: 'remedial teacher', teacher: 'teacher', supervisor: 'clinical supervisor', admin: 'administrator' };
const ROLE_AR = { behavior: 'أخصائي سلوك', speech: 'أخصائي نطق', ot: 'أخصائي علاج وظيفي', remedial: 'معلم علاجي', teacher: 'معلم', supervisor: 'مشرف إكلينيكي', admin: 'مسؤول' };

/** The welcome message: who invited them, in which role, where, and one link to choose their own password. */
export function inviteText(user, link, { centre = '', children = [], by = '' } = {}) {
  const kids = children.length ? children.join(', ') : '';
  return [
    `Hello ${user.name},`,
    '',
    `${by ? `${by} has added you` : 'You have been added'} to Nexia Bridge as a ${ROLE_EN[user.role] ?? user.role}${user.title ? ` (${user.title})` : ''}${centre ? ` at ${centre}` : ''}.`,
    kids ? `Children you will work with: ${kids}.` : '',
    '',
    `Choose your own password here (one-time link, valid ${INVITE_HOURS} hours):`,
    link,
    '',
    `Then sign in with this email address: ${user.email}`,
    'Nobody else knows your password. Never share it.',
    '',
    '— — —',
    '',
    `مرحباً ${user.name}،`,
    '',
    `تمت إضافتك إلى نكسيا بريدج بصفة ${ROLE_AR[user.role] ?? user.role}${centre ? ` في ${centre}` : ''}.`,
    kids ? `الأطفال الذين ستعمل معهم: ${kids}.` : '',
    '',
    `اختر كلمة المرور بنفسك من هذا الرابط (يعمل مرة واحدة ولمدة ${INVITE_HOURS} ساعة):`,
    link,
    '',
    `ثم سجّل الدخول بهذا البريد: ${user.email}`,
    'لا أحد غيرك يعرف كلمة المرور. لا تشاركها مع أحد.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

export function createCodes({ secret, mailer, cooldownMs = 60_000 }) {
  const hash = (purpose, userId, code) => crypto.createHmac('sha256', secret).update(`${purpose}:${userId}:${code}`).digest('hex');
  return {
    /** Email a new code. Within the cooldown the earlier one stays valid, so tries cannot be topped up by asking again. */
    async send(user, purpose, setupLink, invite) {
      const was = user.codes?.[purpose];
      if (was?.sentAt && Date.now() - new Date(was.sentAt).getTime() < cooldownMs && was.tries < TRIES) return false;
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const key = `codes.${purpose}`;
      const codeHash = hash(purpose, user._id, code);
      await User.updateOne({ _id: user._id }, { $set: { [key]: { hash: codeHash, expires: new Date(Date.now() + (invite ? INVITE_HOURS * 3_600_000 : CODE_MINUTES * 60_000)), tries: 0, sentAt: new Date() } } });
      const [subject, lead] = TEXT[purpose];
      try {
        const message = invite
          ? inviteText(user, setupLink(code), invite)
          : setupLink
          ? `Choose your Nexia Bridge password: ${setupLink(code)}\nThis link works once and expires in ${CODE_MINUTES} minutes.`
          : `${lead} ${code}\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email.`;
        await mailer.send(user.email, invite ? 'Welcome to Nexia Bridge / مرحباً بك في نكسيا بريدج' : `Nexia Bridge: ${setupLink ? 'Set up your account' : subject}`, message);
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
