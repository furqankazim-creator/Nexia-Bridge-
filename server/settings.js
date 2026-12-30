import { z } from 'zod';
import { Center, Child, FIRST_OWNER_ID, Setting, User } from './models.js';

/** Currencies an administrator can pick for new invoices (ISO 4217). */
export const CURRENCIES = ['SAR', 'AED', 'QAR', 'KWD', 'BHD', 'OMR', 'EGP', 'JOD', 'PKR', 'INR', 'USD', 'EUR', 'GBP'];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const LOGO_MAX = 200_000; // characters of data URL, about 150 KB of image
export const validTimeZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

/** Day (0 = Sunday) and minutes since midnight of a moment, in a time zone. */
export function localTime(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((p) => [p.type, p.value]));
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Why a booking falls outside opening hours, or '' when it fits (or opening hours are off). */
export function outsideHours(settings, startsAt, endsAt) {
  const h = settings.hours;
  if (!h?.on) return '';
  const tz = settings.general.timeZone;
  const a = localTime(new Date(startsAt), tz), b = localTime(new Date(new Date(endsAt).getTime() - 1), tz);
  const open = toMinutes(h.start), close = toMinutes(h.end);
  const fits = h.days.includes(a.day) && a.day === b.day && a.minutes >= open && b.minutes < close;
  return fits ? '' : `The clinic is closed at that time. Opening hours: ${[...h.days].sort().map((d) => DAY_NAMES[d]).join(', ')}, ${h.start}–${h.end}.`;
}

/** VAT is kept as a percentage on each invoice; the amount stays the price before VAT. */
export const invoiceMoney = (i) => {
  const vatPercent = i.vatPercent ?? 0;
  const vatAmount = Math.round(i.amount * vatPercent) / 100;
  return { vatPercent, vatAmount, total: Math.round((i.amount + vatAmount) * 100) / 100 };
};

/**
 * The rules that apply inside one centre: its own opening hours, VAT and time zone where it has them,
 * otherwise the organisation's. Returns a settings object of the same shape, so callers need not care which.
 */
export function forCentre(settings, center) {
  if (!center) return settings;
  return {
    ...settings,
    hours: center.hours ? { ...settings.hours, ...center.hours } : settings.hours,
    general: {
      ...settings.general,
      timeZone: center.timeZone || settings.general.timeZone,
      vatPercent: center.vatPercent ?? settings.general.vatPercent,
    },
  };
}
export async function settingsForChild(childId) {
  const settings = await getSettings();
  const child = childId ? await Child.findById(childId, { centerId: 1 }).lean() : null;
  const center = child?.centerId ? await Center.findById(child.centerId).lean() : null;
  return forCentre(settings, center);
}
export const settingsForCentre = async (centerId) => forCentre(await getSettings(), centerId ? await Center.findById(centerId).lean() : null);

/** Organisation-wide settings. Stored as one document; anything missing falls back to these defaults. */
export const DEFAULTS = {
  name: 'Nexia Bridge',
  plan: { name: 'Clinic Multidisciplinary Pro', seats: 20, billingCycle: 'annual', billedOn: '2026-10', renewalDate: '2027-10-15', status: 'active' },
  access: { staffSelfRegistration: true, familySignup: true },
  policy: { requireGoalApproval: true, parentMessaging: true, integrityMin: 80, ioaMin: 80, observationDays: 30, stalledDays: 14 },
  general: {
    currency: 'SAR', appointmentMinutes: 45, invoiceDueDays: 14, phone: '', email: '',
    address: '', timeZone: 'Asia/Riyadh', defaultLanguage: 'en', reminderHours: 24,
    vatPercent: 0, taxNumber: '', invoicePrefix: 'INV-',
    logo: '', logoAt: 0, // a small PNG, JPEG or WebP as a data URL; logoAt changes with it so browsers fetch the new one
  },
  // Opening hours: when on, appointments outside these days and times are refused. Days: 0 = Sunday … 6 = Saturday.
  hours: { on: false, days: [0, 1, 2, 3, 4], start: '08:00', end: '18:00' },
  // Sign-in checks that need email. null = keep what the server was started with (.env).
  security: { emailVerification: null, twoStep: null },
  staffCode: null, // an override chosen by the administrator; null = the code the server was started with
};

const merge = (a, b) => ({
  ...a, ...b,
  plan: { ...a.plan, ...(b?.plan ?? {}) },
  access: { ...a.access, ...(b?.access ?? {}) },
  policy: { ...a.policy, ...(b?.policy ?? {}) },
  general: { ...a.general, ...(b?.general ?? {}) },
  hours: { ...a.hours, ...(b?.hours ?? {}) },
  security: { ...a.security, ...(b?.security ?? {}) },
});

export async function getSettings() {
  const doc = await Setting.findById('org');
  if (doc?.data?.name) return merge(DEFAULTS, doc.data);
  const owner = await User.findById(FIRST_OWNER_ID, 'setupOrganisationName').lean();
  return merge(DEFAULTS, { ...doc?.data, name: owner?.setupOrganisationName || DEFAULTS.name });
}
export async function saveSettings(next) {
  await Setting.findOneAndUpdate({ _id: 'org' }, { $set: { data: next } }, { upsert: true });
  return next;
}

/** Staff accounts that use a licence seat: clinical and teaching staff that are switched on. */
export const seatsUsed = () => User.countDocuments({ role: { $nin: ['parent', 'admin'] }, disabled: { $ne: true }, pending: { $ne: true } });

/** The part of the settings every signed-in person may see. */
export const publicOrg = (s) => ({ name: s.name, requireGoalApproval: s.policy.requireGoalApproval, parentMessaging: s.policy.parentMessaging, integrityMin: s.policy.integrityMin, ioaMin: s.policy.ioaMin, observationDays: s.policy.observationDays, stalledDays: s.policy.stalledDays, currency: s.general.currency, appointmentMinutes: s.general.appointmentMinutes, contactPhone: s.general.phone, contactEmail: s.general.email,
  contactAddress: s.general.address, timeZone: s.general.timeZone, defaultLanguage: s.general.defaultLanguage, logo: s.general.logo ? `/api/org/logo?v=${s.general.logoAt}` : '',
  hours: s.hours.on ? { days: s.hours.days, start: s.hours.start, end: s.hours.end } : null });

export const settingsPatch = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  plan: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    seats: z.number().int().min(1).max(10000).optional(),
    billingCycle: z.enum(['monthly', 'annual']).optional(),
    billedOn: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    renewalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }).optional(),
  access: z.object({ staffSelfRegistration: z.boolean().optional(), familySignup: z.boolean().optional() }).optional(),
  policy: z.object({
    requireGoalApproval: z.boolean().optional(),
    parentMessaging: z.boolean().optional(),
    integrityMin: z.number().int().min(0).max(100).optional(),
    ioaMin: z.number().int().min(0).max(100).optional(),
    observationDays: z.number().int().min(1).max(365).optional(),
    stalledDays: z.number().int().min(1).max(365).optional(),
  }).optional(),
  general: z.object({
    currency: z.enum(CURRENCIES).optional(),
    appointmentMinutes: z.number().int().min(10).max(240).optional(),
    invoiceDueDays: z.number().int().min(0).max(120).optional(),
    phone: z.string().trim().max(40).regex(/^[+\d\s()-]*$/).optional(),
    email: z.union([z.literal(''), z.email().max(120)]).optional(),
    address: z.string().trim().max(200).optional(),
    timeZone: z.string().max(60).refine(validTimeZone).optional(),
    defaultLanguage: z.enum(['en', 'ar']).optional(),
    reminderHours: z.number().int().min(1).max(72).optional(),
    vatPercent: z.number().min(0).max(30).refine((n) => Math.round(n * 100) === n * 100).optional(),
    taxNumber: z.string().trim().max(30).regex(/^[A-Za-z0-9 -]*$/).optional(),
    invoicePrefix: z.string().regex(/^[A-Z0-9]{1,6}-?$/).optional(),
    logo: z.union([z.literal(''), z.string().max(LOGO_MAX).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)]).optional(),
  }).optional(),
  hours: z.object({
    on: z.boolean().optional(),
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    start: z.string().regex(HHMM).optional(),
    end: z.string().regex(HHMM).optional(),
  }).optional(),
  security: z.object({
    emailVerification: z.boolean().nullable().optional(),
    twoStep: z.enum(['off', 'staff', 'all']).nullable().optional(),
  }).optional(),
});
