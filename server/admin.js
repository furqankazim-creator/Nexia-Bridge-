import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { User, Child, Center, Invoice, AuditLog, Counter, FIRST_OWNER_ID, ROLES, CENTER_TYPES, INVOICE_STATUSES, CHILD_GENDERS, CHILD_SUPPORT_LEVELS } from './models.js';
import { accessMatrix } from './policy.js';
import { getSettings, saveSettings, seatsUsed, settingsPatch, invoiceMoney, settingsForCentre, validTimeZone } from './settings.js';

export const userRow = (u) => ({
  id: String(u._id), name: u.name, email: u.email, role: u.role, childIds: u.childIds, disabled: !!u.disabled, pending: !!u.pending, mustChangePassword: !!u.mustChangePassword,
  centerId: u.centerId ?? null, scope: u.scope ?? 'assigned', title: u.title ?? '', phone: u.phone ?? '', avatar: u.avatar ?? '', createdAt: u.createdAt,
  specialty: u.specialty, registrationNumber: u.registrationNumber, registrationAuthority: u.registrationAuthority,
});
export const childProfileFields = (c) => ({
  preferredName: c.preferredName, dateOfBirth: c.dateOfBirth, enrolmentDate: c.enrolmentDate,
  gender: c.gender, nationalId: c.nationalId, primaryLanguage: c.primaryLanguage,
  diagnosis: c.diagnosis, supportLevel: c.supportLevel, medicalAlerts: c.medicalAlerts, intakeNotes: c.intakeNotes,
  guardianName: c.guardianName, guardianRelation: c.guardianRelation, guardianPhone: c.guardianPhone, emergencyContact: c.emergencyContact,
  school: c.school, classroom: c.classroom,
});
const childRow = (c) => ({
  id: c._id, name: c.name, inviteCode: c.inviteCode, centerId: c.centerId ?? null, archived: !!c.archived,
  ...childProfileFields(c),
});
const optionalDate = z.iso.date().or(z.literal('')).optional();
export const childDetailsSchema = z.object({
  preferredName: z.string().trim().max(80).optional(),
  dateOfBirth: optionalDate,
  enrolmentDate: optionalDate,
  gender: z.enum(CHILD_GENDERS).optional(),
  nationalId: z.string().trim().max(40).optional(),
  primaryLanguage: z.string().trim().max(60).optional(),
  diagnosis: z.string().trim().max(160).optional(),
  supportLevel: z.enum(CHILD_SUPPORT_LEVELS).optional(),
  medicalAlerts: z.string().trim().max(240).optional(),
  intakeNotes: z.string().trim().max(1000).optional(),
  guardianName: z.string().trim().max(80).optional(),
  guardianRelation: z.string().trim().max(40).optional(),
  guardianPhone: z.string().trim().max(40).optional(),
  emergencyContact: z.string().trim().max(120).optional(),
  school: z.string().trim().max(120).optional(),
  classroom: z.string().trim().max(80).optional(),
});
export const childDateError = (dateOfBirth, enrolmentDate) => {
  if (dateOfBirth && dateOfBirth > new Date().toISOString().slice(0, 10)) return 'Date of birth cannot be in the future.';
  if (dateOfBirth && enrolmentDate && enrolmentDate < dateOfBirth) return 'Enrolment date cannot be before the date of birth.';
  return '';
};
const centerRow = (c) => ({
  id: c._id, name: c.name, type: c.type, archived: !!c.archived,
  city: c.city, address: c.address,
  contactRole: c.contactRole, contactName: c.contactName, contactEmail: c.contactEmail, contactPhone: c.contactPhone,
  hours: c.hours ?? null, vatPercent: c.vatPercent ?? null, timeZone: c.timeZone ?? null,
});
const invoiceRow = (i) => ({
  id: String(i._id), number: i.number, centerId: i.centerId ?? null, childId: i.childId ?? null, description: i.description, amount: i.amount, ...invoiceMoney(i),
  currency: i.currency, status: i.status, dueDate: i.dueDate ?? null, issuedAt: i.issuedAt ?? null, paidAt: i.paidAt ?? null, createdAt: i.createdAt,
});

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'center';
const OID = /^[a-f0-9]{24}$/i;

/**
 * Keep the access lists of scope-driven accounts correct. An organisation-wide administrator reaches every
 * child, a centre administrator the children of that centre, and a staff member with centre-wide visibility
 * the children of their centre. Everything else is a hand-picked list that is left alone.
 */
export async function syncScopedAccess() {
  const kids = await Child.find();
  const users = await User.find({ $or: [{ role: 'admin' }, { role: 'supervisor', centerId: { $ne: null } }, { scope: { $in: ['center', 'all'] } }] });
  for (const u of users) {
    let ids;
    if (u.role === 'admin') ids = kids.filter((k) => !u.centerId || k.centerId === u.centerId).map((k) => k._id);
    else if (u.scope === 'all' && u.role === 'supervisor' && !u.centerId) ids = kids.filter((k) => !k.archived).map((k) => k._id);
    else if ((u.scope === 'center' || u.role === 'supervisor') && u.centerId) ids = kids.filter((k) => k.centerId === u.centerId && !k.archived).map((k) => k._id);
    else continue;
    if (ids.length !== u.childIds.length || ids.some((x) => !u.childIds.includes(x))) {
      u.childIds = ids;
      await u.save();
    }
  }
}

export function registerAdminRoutes(app, { requireAuth, requireAdmin, wrap, audit, staffInviteCode, sendStaffSetup, notifier, emailReady = false, securityDefaults = { emailVerification: false, twoStep: 'off' } }) {
  const guard = [requireAuth, requireAdmin];
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

  // The centre an administrator is limited to (null = the whole organisation).
  const myCenter = (req) => req.user.centerId ?? null;
  const orgWide = (req) => !myCenter(req);
  const childInScope = (req, c) => orgWide(req) || c.centerId === myCenter(req);
  const userInScope = async (req, u) => {
    if (orgWide(req)) return true;
    if (u.role === 'parent') return (await Child.find({ _id: { $in: u.childIds } })).some((c) => c.centerId === myCenter(req));
    return u.centerId === myCenter(req);
  };
  // A centre administrator must not gain a way into a child of another centre through a shared account.
  const reachesOutside = async (req, u) => !orgWide(req) && !!(await Child.exists({ _id: { $in: u.childIds }, centerId: { $ne: myCenter(req) } }));
  const SHARED_ACCOUNT = 'This account is also linked to a child outside your centre. Ask an organisation-wide administrator.';
  // "All children" is for a supervisor of the whole organisation, and only the Super Admin can give it.
  const ALL_RULE = 'Only the Super Admin can give “All children”, and only to a supervisor without a centre.';
  const mayHaveAll = (req, role, centerId) => orgWide(req) && role === 'supervisor' && !centerId;
  const needOrgWide = (req, res) => (orgWide(req) ? false : (bad(res, 'Only an organisation-wide administrator can do this.', 403), true));

  /* ----- centres ----- */
  app.get('/api/admin/centers', ...guard, wrap(async (req, res) => {
    const all = await Center.find().sort({ createdAt: 1 });
    res.json({ centers: all.filter((c) => orgWide(req) || c._id === myCenter(req)).map(centerRow) });
  }));

  const centerDetails = z.object({
    city: z.string().trim().max(80).optional(),
    address: z.string().trim().max(240).optional(),
    contactRole: z.enum(['manager', 'supervisor']).optional(),
    contactName: z.string().trim().max(80).optional(),
    contactEmail: z.string().trim().max(160).pipe(z.email().or(z.literal(''))).optional(),
    contactPhone: z.string().trim().max(40).optional(),
    // null = use the organisation's (Settings)
    hours: z.object({
      on: z.boolean(),
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    }).refine((h) => h.end > h.start).nullable().optional(),
    vatPercent: z.number().min(0).max(30).nullable().optional(),
    timeZone: z.string().max(60).refine(validTimeZone).nullable().optional(),
  });
  // What a Centre Admin may change about their own centre. Name, type, archiving, VAT and time zone stay with the Super Admin.
  const CENTRE_ADMIN_FIELDS = ['city', 'address', 'contactRole', 'contactName', 'contactEmail', 'contactPhone', 'hours'];
  const centerBody = centerDetails.extend({ name: z.string().trim().min(2).max(80), type: z.enum(CENTER_TYPES) });
  const centerError = (res, result) => {
    const field = result.error.issues[0].path[0];
    return bad(res, field === 'name' || field === 'type' ? 'Give the centre a name and choose its type.'
      : field === 'contactEmail' ? 'Enter a valid manager email or leave it blank.'
      : field === 'hours' ? 'Check the opening hours: choose at least one day, and close after you open.'
      : field === 'vatPercent' ? 'VAT must be a number from 0 to 30.'
      : field === 'timeZone' ? 'Unknown time zone.' : 'Check the centre location and manager details.');
  };
  app.post('/api/admin/centers', ...guard, wrap(async (req, res) => {
    if (needOrgWide(req, res)) return;
    const p = centerBody.safeParse(req.body);
    if (!p.success) return centerError(res, p);
    let id = `center-${slug(p.data.name)}`;
    if (await Center.exists({ _id: id })) id = `${id}-${crypto.randomBytes(2).toString('hex')}`;
    const c = await Center.create({ _id: id, ...p.data });
    await audit(req.user, 'admin.create_center', { centerId: c._id, type: c.type });
    res.status(201).json({ center: centerRow(c) });
  }));

  app.patch('/api/admin/centers/:id', ...guard, wrap(async (req, res) => {
    const c = await Center.findById(req.params.id);
    if (!c || !(orgWide(req) || c._id === myCenter(req))) return bad(res, 'Centre not found.', 404);
    if (!orgWide(req) && Object.keys(req.body ?? {}).some((k) => !CENTRE_ADMIN_FIELDS.includes(k))) return bad(res, 'Only the Super Admin can change a centre’s name, type, VAT, time zone or archive it.', 403);
    const p = centerDetails.safeParse(req.body ?? {});
    if (!p.success) return centerError(res, p);
    const { name, type, archived } = req.body || {};
    if (name !== undefined) { if (typeof name !== 'string' || name.trim().length < 2) return bad(res, 'Give the centre a name.'); c.name = name.trim().slice(0, 80); }
    if (type !== undefined) { if (!CENTER_TYPES.includes(type)) return bad(res, 'Unknown centre type.'); c.type = type; }
    if (archived !== undefined) {
      if (typeof archived !== 'boolean') return bad(res, 'archived must be true or false.');
      if (archived && ((await Child.exists({ centerId: c._id, archived: { $ne: true } })) || (await User.exists({ centerId: c._id, disabled: { $ne: true } })))) {
        return bad(res, 'Move or switch off this centre’s active children, staff and Centre Admins first.');
      }
      c.archived = archived;
    }
    c.set(p.data);
    await c.save();
    await audit(req.user, 'admin.update_center', { centerId: c._id });
    res.json({ center: centerRow(c) });
  }));

  /* ----- users ----- */
  app.get('/api/admin/users', ...guard, wrap(async (req, res) => {
    const all = await User.find().sort({ createdAt: 1 });
    const out = [];
    for (const u of all) if (await userInScope(req, u)) out.push(userRow(u));
    res.json({ users: out });
  }));

  const staffProfile = z.object({
    specialty: z.string().trim().max(100).optional(),
    registrationNumber: z.string().trim().max(60).optional(),
    registrationAuthority: z.string().trim().max(100).optional(),
  });
  const createUser = staffProfile.extend({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(160),
    password: z.string().min(8).max(128),
    requirePasswordChange: z.boolean().optional(),
    role: z.enum(ROLES),
    title: z.string().trim().max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    centerId: z.string().nullable().optional(),
    scope: z.enum(['assigned', 'center', 'all']).optional(),
    childIds: z.array(z.string()).optional(),
  });

  // Staff may only be linked to children of their own centre (a staff member with no centre can work anywhere).
  const checkLinks = async (req, res, { role, centerId, childIds }) => {
    const kids = await Child.find({ _id: { $in: childIds } });
    if (kids.length !== new Set(childIds).size) { bad(res, 'Unknown child in the list.'); return false; }
    if (!kids.every((k) => childInScope(req, k))) { bad(res, 'That child is outside your scope.', 403); return false; }
    if (role !== 'parent' && centerId && kids.some((k) => k.centerId && k.centerId !== centerId)) { bad(res, 'Staff can only be linked to children of their own centre. Transfer the child first.'); return false; }
    return true;
  };

  app.post('/api/admin/users', ...guard, wrap(async (req, res) => {
    const p = createUser.safeParse(req.body);
    if (!p.success) {
      const f = p.error.issues[0].path[0];
      return bad(res, { email: 'Enter a valid email address.', password: 'The password must be at least 8 characters.', name: 'Enter a name (at least 2 letters).', role: 'Choose a role.' }[f] || 'Check the details.');
    }
    const d = p.data;
    if (d.role === 'admin' && !orgWide(req)) return bad(res, 'Only an organisation-wide administrator can create administrators.', 403);
    let centerId = d.centerId ?? null;
    if (!orgWide(req)) centerId = myCenter(req);
    if (centerId && !(await Center.exists({ _id: centerId, archived: { $ne: true } }))) return bad(res, 'Unknown or archived centre.');
    if (d.role === 'parent') centerId = null;
    const childIds = d.role === 'admin' ? [] : [...new Set(d.childIds ?? [])];
    if (d.role === 'parent' && childIds.length === 0) return bad(res, 'Link the parent to their child.');
    if (!(await checkLinks(req, res, { role: d.role, centerId, childIds }))) return;
    if (await User.exists({ email: d.email })) return bad(res, 'An account with this email already exists.', 409);
    if (d.role !== 'parent' && d.role !== 'admin' && (await seatsUsed()) >= (await getSettings()).plan.seats) return bad(res, 'All licence seats are in use. Add seats under Billing first.', 409);
    const defaultScope = d.role === 'supervisor' && centerId && !(d.childIds && d.childIds.length) ? 'center' : 'assigned';
    const scope = d.role === 'parent' || d.role === 'admin' ? 'assigned' : d.scope ?? defaultScope;
    if (scope === 'center' && !centerId) return bad(res, 'Centre-wide visibility needs a centre.');
    if (scope === 'all' && !mayHaveAll(req, d.role, centerId)) return bad(res, ALL_RULE);
    const u = await User.create({ name: d.name, email: d.email, role: d.role, title: d.title ?? '', phone: d.phone ?? '', centerId, scope, childIds, specialty: d.specialty, registrationNumber: d.registrationNumber, registrationAuthority: d.registrationAuthority, mustChangePassword: !!d.requirePasswordChange, passwordHash: await bcrypt.hash(d.password, 12) });
    await syncScopedAccess();
    await audit(req.user, 'admin.create_account', { target: String(u._id), targetName: u.name, role: u.role, centerId });
    res.status(201).json({ user: userRow(await User.findById(u._id)) });
  }));

  app.post('/api/admin/users/:id/setup-email', ...guard, wrap(async (req, res) => {
    if (!sendStaffSetup) return bad(res, 'Setup email is not configured.', 503);
    const user = OID.test(req.params.id) ? await User.findById(req.params.id) : null;
    if (!user || !(await userInScope(req, user))) return bad(res, 'Account not found.', 404);
    if (!user.mustChangePassword || user.pending || user.disabled || ['admin', 'parent'].includes(user.role)) {
      return bad(res, 'Only active staff awaiting their first password can receive a setup link.');
    }
    try {
      const kids = await Child.find({ _id: { $in: user.childIds ?? [] } }, 'name').lean();
      const centre = user.centerId ? (await Center.findById(user.centerId, 'name').lean())?.name ?? '' : '';
      if (!(await sendStaffSetup(user, { centre, children: kids.map((k) => k.name), by: req.user.name }))) return bad(res, 'A setup link was recently sent. Try again in a minute.', 429);
    } catch {
      return bad(res, 'Could not deliver the setup email. Try again or share the temporary password privately.', 502);
    }
    await audit(req.user, 'admin.send_staff_setup', { target: String(user._id) });
    res.json({ ok: true });
  }));

  app.patch('/api/admin/users/:id', ...guard, wrap(async (req, res) => {
    const target = OID.test(req.params.id) ? await User.findById(req.params.id) : null;
    if (!target) return bad(res, 'Account not found.', 404);
    if (!(await userInScope(req, target))) return bad(res, 'That account is outside your scope.', 403);
    const profile = staffProfile.safeParse(req.body ?? {});
    if (!profile.success) return bad(res, 'Check the specialty and professional registration fields.');
    target.set(profile.data);
    const self = String(target._id) === String(req.user._id);
    const { childIds, disabled, name, role, centerId, scope, title, phone, password, approved } = req.body || {};
    if ((target.role === 'parent' || password !== undefined) && (await reachesOutside(req, target))) return bad(res, SHARED_ACCOUNT, 403);
    if (approved !== undefined) {
      // Letting in someone who registered themselves. Turning them away is "remove account".
      if (approved !== true || !target.pending) return bad(res, 'This account is not waiting for approval.');
      if ((await seatsUsed()) >= (await getSettings()).plan.seats) return bad(res, 'All licence seats are in use. Add seats under Billing first.', 409);
      target.pending = false;
    }
    if (title !== undefined) { if (typeof title !== 'string' || title.length > 80) return bad(res, 'Title is too long.'); target.title = title.trim(); }
    if (phone !== undefined) { if (typeof phone !== 'string' || phone.length > 30) return bad(res, 'Phone is too long.'); target.phone = phone.trim(); }
    if (password !== undefined) {
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) return bad(res, 'The password must be at least 8 characters.');
      target.passwordHash = await bcrypt.hash(password, 12);
      // A password chosen by someone else is temporary: the owner replaces it at the next sign-in.
      if (!self) target.mustChangePassword = true;
      target.tokenVersion = (target.tokenVersion ?? 0) + 1;
    }
    if (name !== undefined) { if (typeof name !== 'string' || name.trim().length < 2) return bad(res, 'Enter a name (at least 2 letters).'); target.name = name.trim().slice(0, 80); }
    if (disabled !== undefined) {
      if (typeof disabled !== 'boolean') return bad(res, 'disabled must be true or false.');
      if (self && disabled) return bad(res, 'You cannot switch off your own account.');
      if (!disabled && target.disabled && target.role !== 'parent' && target.role !== 'admin' && (await seatsUsed()) >= (await getSettings()).plan.seats) return bad(res, 'All licence seats are in use. Add seats under Billing first.', 409);
      target.disabled = disabled;
    }
    if (role !== undefined) {
      if (!ROLES.includes(role)) return bad(res, 'Choose a role.');
      if (role !== target.role) {
        if (self) return bad(res, 'You cannot change your own role.');
        if ((role === 'admin' || target.role === 'admin') && !orgWide(req)) return bad(res, 'Only an organisation-wide administrator can change administrator roles.', 403);
        if ((role === 'parent') !== (target.role === 'parent')) return bad(res, 'A parent account cannot become staff or the other way round. Create a new account.');
        // Administrators use no licence seat, so becoming staff takes one.
        if (target.role === 'admin' && role !== 'admin' && !target.disabled && !target.pending && (await seatsUsed()) >= (await getSettings()).plan.seats) return bad(res, 'All licence seats are in use. Add seats under Billing first.', 409);
        if (role === 'admin') { target.scope = 'assigned'; }
        target.role = role;
      }
    }
    if (centerId !== undefined) {
      if (!orgWide(req)) return bad(res, 'Only an organisation-wide administrator can move people between centres.', 403);
      if (centerId !== null && !(await Center.exists({ _id: centerId, archived: { $ne: true } }))) return bad(res, 'Unknown or archived centre.');
      if (target.role === 'parent') return bad(res, 'Parents belong to their child’s centre.');
      if (self && centerId !== (target.centerId ?? null)) return bad(res, 'You cannot move your own account to another centre.');
      target.centerId = centerId;
      if (target.role !== 'admin') {
        // Moving to another centre drops links to children that stay behind.
        const kids = await Child.find({ _id: { $in: target.childIds } });
        target.childIds = target.childIds.filter((id) => { const k = kids.find((x) => x._id === id); return !centerId || !k?.centerId || k.centerId === centerId; });
        if (!centerId) target.scope = 'assigned';
      }
    }
    if (scope !== undefined) {
      if (!['assigned', 'center', 'all'].includes(scope)) return bad(res, 'Unknown visibility scope.');
      if (['parent', 'admin'].includes(target.role)) return bad(res, 'Visibility scopes apply to staff.');
      if (scope === 'center' && !target.centerId) return bad(res, 'Centre-wide visibility needs a centre.');
      if (scope === 'all' && !mayHaveAll(req, target.role, target.centerId)) return bad(res, ALL_RULE);
      target.scope = scope;
    }
    // Moving into a centre or out of the supervisor role ends organisation-wide visibility.
    if (target.scope === 'all' && (target.role !== 'supervisor' || target.centerId)) target.scope = 'assigned';
    if (childIds !== undefined) {
      if (!Array.isArray(childIds) || !childIds.every((c) => typeof c === 'string')) return bad(res, 'childIds must be a list of child ids.');
      if (target.role === 'parent' && childIds.length === 0) return bad(res, 'A parent must stay linked to at least one child. Switch the account off instead.');
      if (!(await checkLinks(req, res, { role: target.role, centerId: target.centerId, childIds }))) return;
      if (approved === true && await Child.exists({
        _id: { $in: childIds },
        $or: [{ archived: true }, ...(target.centerId ? [{ centerId: { $ne: target.centerId } }] : [])],
      })) return bad(res, 'Choose active children within the selected centre.');
      target.childIds = [...new Set(childIds)];
    }
    if (approved === true) target.$where = { pending: true };
    try {
      await target.save();
    } catch (error) {
      if (approved === true && error.name === 'DocumentNotFoundError') return bad(res, 'This account was already processed.', 409);
      throw error;
    }
    await syncScopedAccess();
    await audit(req.user, 'admin.update_account', {
      target: String(target._id), targetName: target.name,
      ...(childIds !== undefined ? { childIds: target.childIds } : {}), ...(disabled !== undefined ? { disabled } : {}),
      ...(role !== undefined ? { role } : {}), ...(approved !== undefined ? { approved } : {}), ...(password !== undefined ? { passwordReset: true } : {}), ...(centerId !== undefined ? { centerId } : {}), ...(scope !== undefined ? { scope } : {}),
    });
    res.json({ user: userRow(await User.findById(target._id)) });
  }));

  // Remove an account for good. Their records stay with the child; only the login goes.
  app.delete('/api/admin/users/:id', ...guard, wrap(async (req, res) => {
    const target = OID.test(req.params.id) ? await User.findById(req.params.id) : null;
    if (!target) return bad(res, 'Account not found.', 404);
    if (!(await userInScope(req, target))) return bad(res, 'That account is outside your scope.', 403);
    if (String(target._id) === String(req.user._id)) return bad(res, 'You cannot remove your own account.');
    if (target.role === 'admin' && !orgWide(req)) return bad(res, 'Only an organisation-wide administrator can remove administrators.', 403);
    if (target.role === 'admin' && !target.centerId && (await User.countDocuments({ role: 'admin', centerId: null, disabled: { $ne: true } })) <= 1) return bad(res, 'This is the last organisation-wide administrator.');
    if (target.role === 'parent' && (await reachesOutside(req, target))) return bad(res, SHARED_ACCOUNT, 403);
    // The organisation's name may still live on the first owner's account: keep it before that account goes.
    if (String(target._id) === FIRST_OWNER_ID) await saveSettings(await getSettings());
    await target.deleteOne();
    await audit(req.user, 'admin.remove_account', { target: String(target._id), targetName: target.name, role: target.role });
    res.json({ ok: true });
  }));

  /* ----- children / cases ----- */
  const childDetails = childDetailsSchema;

  app.get('/api/admin/children', ...guard, wrap(async (req, res) => {
    res.json({ children: (await Child.find()).filter((c) => childInScope(req, c)).map(childRow) });
  }));

  app.post('/api/admin/children', ...guard, wrap(async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2 || name.length > 80) return bad(res, 'Enter the child’s name.');
    const profile = childDetails.safeParse(req.body ?? {});
    if (!profile.success) return bad(res, 'Check the preferred name and dates.');
    const dateError = childDateError(profile.data.dateOfBirth, profile.data.enrolmentDate);
    if (dateError) return bad(res, dateError);
    let centerId = req.body?.centerId ?? null;
    if (centerId !== null && typeof centerId !== 'string') return bad(res, 'Unknown or archived centre.');
    if (!orgWide(req)) centerId = myCenter(req);
    if (centerId && !(await Center.exists({ _id: centerId, archived: { $ne: true } }))) return bad(res, 'Unknown or archived centre.');
    const c = await Child.create({ _id: `child-${crypto.randomBytes(4).toString('hex')}`, name, centerId, ...profile.data, inviteCode: crypto.randomBytes(4).toString('hex').toUpperCase() });
    await syncScopedAccess();
    await audit(req.user, 'admin.create_child', { childId: c._id, centerId });
    res.status(201).json({ child: childRow(c) });
  }));

  app.patch('/api/admin/children/:id', ...guard, wrap(async (req, res) => {
    const c = await Child.findById(req.params.id);
    if (!c) return bad(res, 'Child not found.', 404);
    if (!childInScope(req, c)) return bad(res, 'That child is outside your scope.', 403);
    const profile = childDetails.safeParse(req.body ?? {});
    if (!profile.success) return bad(res, 'Check the preferred name and dates.');
    const dateError = childDateError(profile.data.dateOfBirth ?? c.dateOfBirth, profile.data.enrolmentDate ?? c.enrolmentDate);
    if (dateError) return bad(res, dateError);
    c.set(profile.data);
    const { name, centerId, archived } = req.body || {};
    if (name !== undefined) { if (typeof name !== 'string' || name.trim().length < 2) return bad(res, 'Enter the child’s name.'); c.name = name.trim().slice(0, 80); }
    let transferred = false;
    if (centerId !== undefined && centerId !== (c.centerId ?? null)) {
      if (!orgWide(req)) return bad(res, 'Only an organisation-wide administrator can transfer a case to another centre.', 403);
      if (centerId !== null && !(await Center.exists({ _id: centerId, archived: { $ne: true } }))) return bad(res, 'Unknown or archived centre.');
      c.centerId = centerId;
      transferred = true;
    }
    if (archived !== undefined) {
      if (typeof archived !== 'boolean') return bad(res, 'archived must be true or false.');
      c.archived = archived;
      c.archivedAt = archived ? new Date() : undefined;
    }
    await c.save();
    if (transferred) {
      // Data separation: the previous centre's staff lose access to this child, parents keep theirs.
      const staff = await User.find({ childIds: c._id, role: { $nin: ['parent', 'admin'] } });
      for (const u of staff) if (u.centerId && u.centerId !== c.centerId) { u.childIds = u.childIds.filter((x) => x !== c._id); await u.save(); }
    }
    await syncScopedAccess();
    await audit(req.user, 'admin.update_child', { childId: c._id, ...(transferred ? { transferredTo: c.centerId } : {}), ...(archived !== undefined ? { archived } : {}) });
    res.json({ child: childRow(c) });
  }));

  // Who works with this child: the staff list is replaced as a whole ("reassign therapists").
  app.put('/api/admin/children/:id/staff', ...guard, wrap(async (req, res) => {
    const c = await Child.findById(req.params.id);
    if (!c) return bad(res, 'Child not found.', 404);
    if (!childInScope(req, c)) return bad(res, 'That child is outside your scope.', 403);
    const ids = req.body?.userIds;
    if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string' && OID.test(x))) return bad(res, 'userIds must be a list of account ids.');
    const picked = await User.find({ _id: { $in: ids } });
    if (picked.length !== new Set(ids).size) return bad(res, 'Unknown account in the list.');
    for (const u of picked) {
      if (u.role === 'parent' || u.role === 'admin') return bad(res, 'Only staff can be assigned to a child.');
      if (u.disabled) return bad(res, `${u.name} is switched off.`);
      if (u.pending) return bad(res, `${u.name} is still waiting for approval.`);
      if (u.centerId && c.centerId && u.centerId !== c.centerId) return bad(res, `${u.name} works in another centre.`);
      if (!(await userInScope(req, u))) return bad(res, `${u.name} is outside your scope.`, 403);
    }
    const want = new Set(ids);
    for (const u of await User.find({ role: { $nin: ['parent', 'admin'] } })) {
      if (u.scope === 'all' || ((u.scope === 'center' || u.role === 'supervisor') && u.centerId && u.centerId === c.centerId)) continue; // follows automatically
      if (u.role === 'supervisor' && !want.has(String(u._id))) continue; // therapist picker never unassigns supervisors
      if (!(await userInScope(req, u))) continue;
      const has = u.childIds.includes(c._id);
      if (want.has(String(u._id)) && !has) { u.childIds.push(c._id); await u.save(); }
      if (!want.has(String(u._id)) && has) { u.childIds = u.childIds.filter((x) => x !== c._id); await u.save(); }
    }
    await audit(req.user, 'admin.assign_team', { childId: c._id, count: ids.length });
    res.json({ ok: true });
  }));

  app.post('/api/admin/children/:id/regenerate-code', ...guard, wrap(async (req, res) => {
    const child = await Child.findById(req.params.id);
    if (!child) return bad(res, 'Child not found.', 404);
    if (!childInScope(req, child)) return bad(res, 'That child is outside your scope.', 403);
    child.inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    await child.save();
    await audit(req.user, 'admin.regenerate_family_code', { childId: child._id });
    res.json({ child: childRow(child) });
  }));

  /* ----- billing ----- */
  const invScope = (req, i) => orgWide(req) || i.centerId === myCenter(req);
  app.get('/api/admin/invoices', ...guard, wrap(async (req, res) => {
    const list = (await Invoice.find().sort({ createdAt: -1 })).filter((i) => invScope(req, i));
    const sum = (st) => Math.round(list.filter((i) => i.status === st).reduce((a, i) => a + invoiceMoney(i).total, 0) * 100) / 100;
    res.json({ invoices: list.map(invoiceRow), totals: { draft: sum('draft'), outstanding: sum('issued'), paid: sum('paid') } });
  }));

  const invoiceBody = z.object({
    description: z.string().trim().min(2).max(200),
    amount: z.number().positive().max(10_000_000),
    centerId: z.string().nullable().optional(),
    childId: z.string().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
  });
  app.post('/api/admin/invoices', ...guard, wrap(async (req, res) => {
    const p = invoiceBody.safeParse(req.body);
    if (!p.success) return bad(res, 'Give the invoice a description and an amount above zero.');
    const d = p.data;
    let centerId = d.centerId ?? null;
    const child = d.childId ? await Child.findById(d.childId) : null;
    if (d.childId && !child) return bad(res, 'Unknown child.');
    if (child) { if (!childInScope(req, child)) return bad(res, 'That child is outside your scope.', 403); centerId = child.centerId ?? centerId; }
    if (!orgWide(req)) centerId = myCenter(req);
    if (centerId && !(await Center.exists({ _id: centerId }))) return bad(res, 'Unknown centre.');
    // Currency and, when no due date was sent, the payment terms come from Settings → General.
    const { general } = await settingsForCentre(child?.centerId ?? centerId); // a centre's own VAT, if it has one
    const n = (await Counter.findOneAndUpdate({ _id: 'invoice' }, { $inc: { n: 1 } }, { upsert: true, returnDocument: 'after' })).n;
    const i = await Invoice.create({ number: `${general.invoicePrefix || 'INV-'}${String(n).padStart(4, '0')}`, vatPercent: general.vatPercent || 0, centerId, childId: child?._id ?? null, description: d.description, amount: Math.round(d.amount * 100) / 100, currency: general.currency, dueDate: d.dueDate === undefined && general.invoiceDueDays ? new Date(Date.now() + general.invoiceDueDays * 86_400_000).toISOString().slice(0, 10) : d.dueDate ?? undefined, createdBy: String(req.user._id) });
    await audit(req.user, 'admin.create_invoice', { number: i.number, amount: i.amount });
    res.status(201).json({ invoice: invoiceRow(i) });
  }));

  // draft -> issued -> paid; a draft or issued invoice can be voided. Paid invoices are final.
  const NEXT = { draft: ['issued', 'void'], issued: ['paid', 'void'], paid: [], void: [] };
  app.patch('/api/admin/invoices/:id', ...guard, wrap(async (req, res) => {
    const i = OID.test(req.params.id) ? await Invoice.findById(req.params.id) : null;
    if (!i || !invScope(req, i)) return bad(res, 'Invoice not found.', 404);
    const { status, description, amount, dueDate } = req.body || {};
    if ((description !== undefined || amount !== undefined || dueDate !== undefined) && i.status !== 'draft') return bad(res, 'Only a draft invoice can be edited.');
    if (description !== undefined) { if (typeof description !== 'string' || description.trim().length < 2) return bad(res, 'Give the invoice a description.'); i.description = description.trim().slice(0, 200); }
    if (amount !== undefined) { if (typeof amount !== 'number' || !(amount > 0) || amount > 10_000_000) return bad(res, 'Amount must be above zero.'); i.amount = Math.round(amount * 100) / 100; }
    if (dueDate !== undefined) { if (dueDate !== null && !z.iso.date().safeParse(dueDate).success) return bad(res, 'Use a date like 2026-12-31.'); i.dueDate = dueDate ?? undefined; }
    if (status !== undefined) {
      if (!INVOICE_STATUSES.includes(status) || !NEXT[i.status].includes(status)) return bad(res, `A ${i.status} invoice cannot become ${status}.`);
      i.status = status;
      if (status === 'issued') i.issuedAt = new Date();
      if (status === 'paid') i.paidAt = new Date();
    }
    const nowIssued = status === 'issued';
    await i.save();
    await audit(req.user, 'admin.update_invoice', { number: i.number, status: i.status });
    if (nowIssued) await notifier?.onInvoiceIssued(i, req.user);
    res.json({ invoice: invoiceRow(i) });
  }));

  /* ----- organisation settings and subscription ----- */
  app.get('/api/admin/settings', ...guard, wrap(async (req, res) => {
    const s = await getSettings();
    res.json({ settings: { ...s, staffCode: orgWide(req) ? s.staffCode || staffInviteCode : null }, seatsUsed: await seatsUsed(), canEdit: orgWide(req), staffSetupEmail: !!sendStaffSetup, emailReady, securityDefaults });
  }));

  app.patch('/api/admin/settings', ...guard, wrap(async (req, res) => {
    if (needOrgWide(req, res)) return;
    const p = settingsPatch.safeParse(req.body);
    if (!p.success) return bad(res, 'Check the settings: ' + (p.error.issues[0]?.path.join('.') || 'value') + ' is not valid.');
    const cur = await getSettings();
    const d = p.data;
    if (d.plan?.seats !== undefined && d.plan.seats < (await seatsUsed())) return bad(res, `${await seatsUsed()} seats are in use. Switch people off first, or keep at least that many seats.`);
    const next = { ...cur, name: d.name ?? cur.name, plan: { ...cur.plan, ...(d.plan ?? {}) }, access: { ...cur.access, ...(d.access ?? {}) }, policy: { ...cur.policy, ...(d.policy ?? {}) }, general: { ...cur.general, ...(d.general ?? {}) }, hours: { ...cur.hours, ...(d.hours ?? {}) }, security: { ...cur.security, ...(d.security ?? {}) } };
    if (next.hours.end <= next.hours.start) return bad(res, 'Closing time must be after opening time.');
    next.hours.days = [...new Set(next.hours.days)].sort();
    if (d.general?.logo !== undefined && d.general.logo !== cur.general.logo) next.general.logoAt = Date.now();
    if (d.security && !emailReady && (next.security.emailVerification || (next.security.twoStep && next.security.twoStep !== 'off'))) return bad(res, 'Email sending is not set up on the server, so sign-in codes cannot be sent.');
    await saveSettings(next);
    await audit(req.user, 'admin.update_settings', { changed: Object.keys(d) });
    res.json({ settings: { ...next, staffCode: next.staffCode || staffInviteCode }, seatsUsed: await seatsUsed(), canEdit: true, staffSetupEmail: !!sendStaffSetup, emailReady, securityDefaults });
  }));

  app.post('/api/admin/settings/staff-code', ...guard, wrap(async (req, res) => {
    if (needOrgWide(req, res)) return;
    const cur = await getSettings();
    const staffCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    await saveSettings({ ...cur, staffCode });
    await audit(req.user, 'admin.rotate_staff_code');
    res.json({ staffCode });
  }));

  /* ----- audit and access ----- */
  /**
   * A Centre Admin's trail: everything about their centre, whoever did it (the Super Admin included), and nothing
   * about another centre. What an entry is about decides; only an entry about nothing in particular (a sign-in)
   * goes by who did it.
   */
  const centreTrail = async (center) => {
    const kids = new Set((await Child.find({ centerId: center }, '_id')).map((c) => c._id));
    const people = new Set((await User.find({ $or: [{ centerId: center }, { role: 'parent', childIds: { $in: [...kids] } }] }, '_id')).map((u) => String(u._id)));
    const numbers = new Set((await Invoice.find({ centerId: center }, 'number')).map((i) => i.number));
    const concerns = (e) => {
      const d = e.details ?? {};
      if (d.childId) return kids.has(d.childId) || d.transferredTo === center;
      if (d.number) return numbers.has(d.number);
      if (d.target) return people.has(d.target) || d.centerId === center;
      if (d.centerId) return d.centerId === center;
      return !!e.userId && people.has(e.userId);
    };
    // Ids of children elsewhere (a parent with children in two centres) are left out.
    const trim = (d) => (Array.isArray(d?.childIds) ? { ...d, childIds: d.childIds.filter((id) => kids.has(id)) } : d);
    return { concerns, trim };
  };

  app.get('/api/admin/audit', ...guard, wrap(async (req, res) => {
    const limit = Math.min(500, Math.max(1, parseInt(String(req.query.limit ?? '100'), 10) || 100));
    let events = await AuditLog.find().sort({ at: -1 }).limit(orgWide(req) ? limit : 5000);
    let trim = (d) => d;
    if (!orgWide(req)) {
      const trail = await centreTrail(myCenter(req));
      events = events.filter(trail.concerns).slice(0, limit);
      trim = trail.trim;
    }
    res.json({ events: events.map((e) => ({ id: String(e._id), at: e.at, userName: e.userName ?? null, role: e.role ?? null, action: e.action, details: trim(e.details) })) });
  }));

  app.get('/api/admin/access', ...guard, (_req, res) => res.json({ matrix: accessMatrix() }));
}
