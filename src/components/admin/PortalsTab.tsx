import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../../i18n/tr';
import { BadgeCheck, Building2, CircleCheck, Copy, KeyRound, Plus, RefreshCw, Search, Settings2, UserRound, Users } from 'lucide-react';
import { type AdminApi, getApiUrl, type AdminChild, type AdminUser, type AuthUser, type StaffScope } from '../../api/client';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { DAY, pendingGoals, pendingSessions } from '../../utils/org';
import type { AdminData } from './useAdminData';
import type { CaseFilter } from './workQueue';
import { CaseSheet, CasesTab } from './CasesTab';
import { ApprovalsCard } from './ApprovalsCard';
import { AccountStatus, BTN, BTN_DANGER, BTN_GHOST, CARD, Chip, Empty, Field, FormSection, INPUT, Pill, roleName, Sheet, SheetFooter, randomPassword } from './adminUi';

type Role = AuthUser['role'];
interface Group { id: string; label: string; roles: Role[]; discipline?: 'behavior' | 'speech' | 'ot' | 'remedial' | 'teacher' }
const GROUPS: Group[] = [
  { id: 'behavior', label: 'Behavior', roles: ['behavior'], discipline: 'behavior' },
  { id: 'speech', label: 'Speech', roles: ['speech'], discipline: 'speech' },
  { id: 'ot', label: 'OT', roles: ['ot'], discipline: 'ot' },
  { id: 'remedial', label: 'Remedial', roles: ['remedial'], discipline: 'remedial' },
  { id: 'teacher', label: 'Teacher', roles: ['teacher'], discipline: 'teacher' },
  { id: 'supervisor', label: 'Supervisor', roles: ['supervisor'] },
  { id: 'owner', label: 'Super Admins', roles: ['admin'] },
  { id: 'admin', label: 'Centre Admins', roles: ['admin'] },
  { id: 'parent', label: 'Parents', roles: ['parent'] },
];

/** Where to land when another screen sends the administrator here (a portal pill, optionally with the add form open). */
export interface PortalIntent { group: string; add?: boolean; caseFilter?: CaseFilter; childId?: string; userId?: string; centerId?: string; team?: boolean }
interface Props { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; intent?: PortalIntent | null; onIntentDone?: () => void }
interface Ctx extends Props { group: Group; setSheet: (s: SheetState | null) => void; setCreated: (c: Created | null) => void }
// groupId: which kind of account the sheet is for, when it is not the open tab (parents are managed from Families).
type SheetState = { kind: 'add'; childId?: string; centerId?: string; groupId?: string } | { kind: 'edit'; u: AdminUser; groupId?: string };
interface Created { text: string; note?: string; emailed?: boolean }

const DOT: Record<string, string> = { owner: 'bg-indigo-800', admin: 'bg-slate-600', behavior: 'bg-indigo-500', speech: 'bg-sky-500', ot: 'bg-amber-500', remedial: 'bg-violet-500', teacher: 'bg-emerald-500', supervisor: 'bg-slate-600', parent: 'bg-rose-400' };

const matches = (g: Group, u: AdminUser) => g.roles.includes(u.role) && (g.id === 'admin' ? !!u.centerId : g.id === 'owner' ? !u.centerId : true);

const sameSet = (a: string[], b: string[]) => a.slice().sort().join() === b.slice().sort().join();

/** Everything a new person needs to sign in, as one block the administrator can copy and hand over. */
const loginText = (u: { owner?: boolean; name: string; role: Role; title?: string; email: string; password?: string; centerName?: string; children?: string[] }) =>
  [`Nexia Bridge sign-in`, `Name: ${u.name}`, `Role: ${u.role === 'admin' ? (u.owner ? 'Super Admin' : 'Centre Admin') : roleName(u.role)}`, u.title ? `Title: ${u.title}` : '', u.centerName ? `Centre: ${u.centerName}` : '', u.children?.length ? `Children: ${u.children.join(', ')}` : '', `Server: ${getApiUrl() || '(set in the app)'}`, `Email: ${u.email}`, u.password ? `Password: ${u.password}` : ''].filter(Boolean).map((line) => tr(line)).join('\n');

const AccountSheet: React.FC<{ ctx: Ctx; u?: AdminUser; childId?: string; presetCentre?: string }> = ({ ctx, u, childId, presetCentre }) => {
  const { data, orgWide, myCenterId, notify, group, setSheet, setCreated } = ctx;
  const { kids, centers, run, busy } = data;
  const isParent = group.id === 'parent';
  const isOwner = group.id === 'owner';
  const isCentreAdmin = group.id === 'admin';
  const isAdmin = isOwner || isCentreAdmin;
  const isStaff = !isParent && !isAdmin;
  const { user: me } = useAuth();
  const isSelf = !!u && u.id === me?.id;
  const [name, setName] = useState(u?.name ?? '');
  const [email, setEmail] = useState(u?.email ?? '');
  const [title, setTitle] = useState(u?.title ?? '');
  const [phone, setPhone] = useState(u?.phone ?? '');
  const [specialty, setSpecialty] = useState(u?.specialty ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(u?.registrationNumber ?? '');
  const [registrationAuthority, setRegistrationAuthority] = useState(u?.registrationAuthority ?? '');
  const [password, setPassword] = useState(randomPassword());
  const [emailSetup, setEmailSetup] = useState(isStaff && data.staffSetupEmail);
  const [role, setRole] = useState<Role>(u?.role ?? group.roles[0]);
  const initialCentre = u ? u.centerId ?? '' : presetCentre ?? myCenterId ?? '';
  const [centerId, setCenterId] = useState(initialCentre);
  const normalizedExistingScope = u ? (u.role === 'supervisor' && u.centerId && u.scope === 'assigned' ? 'center' : u.scope) : undefined;
  const [scope, setScope] = useState<StaffScope>(normalizedExistingScope ?? (group.id === 'supervisor' ? (initialCentre ? 'center' : orgWide ? 'all' : 'assigned') : 'assigned'));
  const [childIds, setChildIds] = useState<string[]>(u?.childIds ?? (isParent && childId ? [childId] : []));
  const [tried, setTried] = useState(false);
  const close = () => setSheet(null);
  const eligible = kids.filter((k) => !k.archived && (isParent || !centerId || !k.centerId || k.centerId === centerId));
  const byCenter = !isAdmin && !isParent && scope === 'center';
  const canSeeAll = orgWide && role === 'supervisor' && !centerId;
  const seesAll = canSeeAll && scope === 'all';
  const showCentre = centers.some((c) => !c.archived) || !!u?.centerId;
  const err = name.trim().length < 2 ? 'Enter a name.' : !u && !/^\S+@\S+\.\S+$/.test(email) ? 'Enter a valid email.' : !u && password.length < 8 ? 'Password needs 8 or more characters.' : isParent && childIds.length === 0 ? 'Choose the parent’s child.' : isCentreAdmin && !centerId ? 'Choose a centre.' : byCenter && !centerId ? 'Whole-centre visibility needs a centre.' : '';
  const centerName = centers.find((c) => c.id === centerId)?.name;
  const toggle = (id: string) => setChildIds(childIds.includes(id) ? childIds.filter((x) => x !== id) : [...childIds, id]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (err) return;
    const staffProfile = isStaff ? { specialty: specialty.trim(), registrationNumber: registrationNumber.trim(), registrationAuthority: registrationAuthority.trim() } : {};
    if (!u) {
      let emailed = false;
      let deliveryError = '';
      const ok = await run(async () => {
        const account = await data.api.createUser({
          ...staffProfile, name: name.trim(), email: email.trim(), password, role, title: title.trim(), phone: phone.trim(),
          centerId: isParent ? null : centerId || null, scope: isParent ? undefined : scope === 'all' && !canSeeAll ? 'assigned' : scope,
          childIds: byCenter || seesAll ? [] : childIds, requirePasswordChange: true,
        });
        if (emailSetup && data.staffSetupEmail) {
          try {
            await data.api.sendStaffSetup(account.id);
            emailed = true;
          } catch (error) {
            deliveryError = error instanceof Error ? error.message : 'Could not deliver the setup email.';
          }
        }
      }, tr(`${name.trim()} added.`));
      if (ok) {
        const kidNames = isAdmin ? [] : byCenter ? ['Every child in the centre'] : seesAll ? ['All children'] : childIds.map((id) => kids.find((k) => k.id === id)?.name ?? id);
        const info = { name: name.trim(), role, owner: isOwner, title: title.trim(), email: email.trim(), password: emailed ? undefined : password, centerName, children: kidNames };
        setCreated({
          text: loginText(info),
          emailed,
          note: emailed ? tr('The staff member can open the emailed link to set their own password.')
            : [deliveryError, 'Share the temporary password privately. It must be replaced at first sign-in.'].filter(Boolean).map((line) => tr(line)).join(' '),
        });
        close();
      }
      return;
    }
    const body: Parameters<AdminApi['patchUser']>[1] = {};
    if (name.trim() !== u.name) body.name = name.trim();
    if (title.trim() !== (u.title ?? '')) body.title = title.trim();
    if (phone.trim() !== (u.phone ?? '')) body.phone = phone.trim();
    if (staffProfile.specialty !== undefined && staffProfile.specialty !== (u.specialty ?? '')) body.specialty = staffProfile.specialty;
    if (staffProfile.registrationNumber !== undefined && staffProfile.registrationNumber !== (u.registrationNumber ?? '')) body.registrationNumber = staffProfile.registrationNumber;
    if (staffProfile.registrationAuthority !== undefined && staffProfile.registrationAuthority !== (u.registrationAuthority ?? '')) body.registrationAuthority = staffProfile.registrationAuthority;
    if (role !== u.role) body.role = role;
    if (!isParent && orgWide && (centerId || null) !== u.centerId) body.centerId = centerId || null;
    if (!isParent && scope !== u.scope) body.scope = scope;
    if (!isAdmin && !byCenter && !seesAll && !sameSet(childIds, u.childIds)) body.childIds = childIds;
    if (Object.keys(body).length === 0) return close();
    if (await run(() => data.api.patchUser(u.id, body), tr(`${name.trim()} updated.`))) close();
  };

  return (
    <Sheet title={u ? tr(`${u.name} · settings`) : isParent ? tr('Add a parent') : isOwner ? tr('Add Super Admin') : isCentreAdmin ? tr('Add Centre Admin') : group.id === 'supervisor' ? tr('Add Supervisor') : tr(`Add ${tr(group.label).toLowerCase()} staff`)} onClose={close}>
      <form noValidate className="space-y-4" onSubmit={save}>
        <FormSection title={isStaff ? tr('Staff contact details') : tr('Contact details')} icon={UserRound}>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label={tr("Full name")}><input aria-label={tr("Full name")} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className={INPUT} dir="auto" /></Field>
            <Field label={tr("Email (their sign-in)")}><input aria-label={tr("Email")} type="email" inputMode="email" autoComplete="off" readOnly={!!u} value={email} onChange={(event) => setEmail(event.target.value)} maxLength={160} required className={`${INPUT} ${u ? 'opacity-70' : ''}`} /></Field>
            <Field label={tr("Phone (optional)")}><input aria-label={tr("Phone")} type="tel" autoComplete="off" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} className={INPUT} /></Field>
            {isParent && <Field label={tr("Relationship (optional)")}><input aria-label={tr("Relationship")} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} placeholder={tr("e.g. Mother, Father, Guardian")} className={INPUT} dir="auto" /></Field>}
            {!isParent && !isStaff && <Field label={tr("Job title (optional)")}><input aria-label={tr("Title")} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>}
          </div>
        </FormSection>
        {isStaff && (
          <FormSection title={tr("Professional details")} icon={BadgeCheck} note={tr("Optional")}>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label={tr("Job title or qualification")}><input aria-label={tr("Title")} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>
              <Field label={tr("Specialty or focus area")}><input aria-label={tr("Specialty")} value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={100} className={INPUT} dir="auto" /></Field>
              <Field label={tr("Registration number")}><input aria-label={tr("Registration number")} value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={60} className={INPUT} dir="auto" /></Field>
              <Field label={tr("Registration authority")}><input aria-label={tr("Registration authority")} value={registrationAuthority} onChange={(event) => setRegistrationAuthority(event.target.value)} maxLength={100} className={INPUT} dir="auto" /></Field>
            </div>
          </FormSection>
        )}
        {(!u || group.roles.length > 1) && (
          <FormSection title={u ? tr('Role') : tr('Sign-in setup')} icon={KeyRound}>
            {!u && isStaff && data.staffSetupEmail && (
              <label className="flex items-start gap-2 rounded-xl bg-indigo-50 p-3 text-sm dark:bg-indigo-400/10">
                <input type="checkbox" checked={emailSetup} onChange={(event) => setEmailSetup(event.target.checked)} className="mt-1 size-4 accent-indigo-600" />
                <span><b className="block">{tr("Send a setup email")}</b>{tr("The staff member chooses a password using a one-time link.")}</span>
              </label>
            )}
            {!u && !(emailSetup && data.staffSetupEmail) && (
              <Field label={tr("Temporary password")} hint={tr("Share it privately. They must change it at their first sign-in.")}>
                <div className="flex gap-2"><input aria-label={tr("Temporary password")} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className={`${INPUT} min-w-0 font-mono tracking-wide`} /><button type="button" className={`${BTN_GHOST} inline-flex shrink-0 items-center gap-1.5`} onClick={() => setPassword(randomPassword())}><RefreshCw className="size-4" aria-hidden="true" />{tr(" New")}</button></div>
              </Field>
            )}
            {group.roles.length > 1 && <Field label={tr("Role")}><select aria-label={tr("Role")} value={role} onChange={(e) => setRole(e.target.value as Role)} className={INPUT}>{group.roles.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</select></Field>}
          </FormSection>
        )}
        {isOwner && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{tr("A Super Admin can manage everything, including other Super Admins. Give this only to someone you fully trust.")}</p>}
        {!isOwner && <FormSection title={isParent ? tr('Their children') : isAdmin ? tr('Centre') : showCentre ? tr('Centre and access') : tr('Access')} icon={isParent || (!showCentre && !isAdmin) ? Users : Building2}>
          {!isParent && (showCentre || isAdmin) && <Field label={tr("Centre")}><select aria-label={tr("Centre")} disabled={!orgWide} value={centerId} onChange={(e) => { const next = e.target.value; setCenterId(next); setChildIds([]); if (role === 'supervisor') setScope(next ? 'center' : orgWide ? 'all' : 'assigned'); else if (!next || scope === 'all') setScope('assigned'); }} className={INPUT}><option value="">{isAdmin ? tr('Choose a centre') : tr('No centre')}</option>{centers.filter((c) => !c.archived || c.id === u?.centerId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          {isStaff && (showCentre || canSeeAll) && (
            <div role="group" aria-label={tr("Visibility")}>
              <span className="mb-1.5 block text-sm font-semibold">{tr("Visibility")}</span>
              <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-gray-100 p-1 dark:bg-[#252044]">
                {([['assigned', 'Assigned children'], ...(showCentre ? [['center', 'Whole centre'] as const] : []), ...(canSeeAll ? [['all', 'All children'] as const] : [])] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={scope === value} disabled={value === 'center' && !centerId} onClick={() => setScope(value)} className={`min-h-10 rounded-lg px-2 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-40 sm:text-sm ${scope === value ? 'bg-white text-indigo-700 shadow-card dark:bg-[#4F46E5] dark:text-white' : 'text-[#6B6785] dark:text-indigo-200'}`}>{tr(label)}</button>
                ))}
              </div>
              <span className="mt-1.5 block text-xs text-[#6B6785] dark:text-indigo-200">{seesAll ? tr('Sees every child in the organisation, now and in future.') : byCenter ? tr('Sees every child in the centre, now and in future.') : centerId || canSeeAll ? tr('Sees only the children chosen below.') : tr('Sees only the children chosen below. Choose a centre to allow whole-centre access.')}</span>
            </div>
          )}
          {!isAdmin && !byCenter && !seesAll && (
            <div role="group" aria-label={isParent ? tr('Their children') : tr('Children they work with')}>
              <span className="mb-1.5 block text-xs text-[#6B6785] dark:text-indigo-200">{isParent ? tr('Select one or more children for this parent account.') : tr('Children they work with')}</span>
              <div className="flex flex-wrap gap-2" data-testid="child-chips">{eligible.length === 0 ? <span className="text-xs text-[#6B6785]">{tr("No children yet.")}</span> : eligible.map((k) => <Chip key={k.id} on={childIds.includes(k.id)} onClick={() => toggle(k.id)}>{k.name}</Chip>)}</div>
            </div>
          )}
        </FormSection>}
        <SheetFooter error={tried ? err : ''}><button type="button" onClick={close} className={BTN_GHOST}>{tr("Cancel")}</button><button type="submit" disabled={busy} className={BTN}>{u ? tr('Save changes') : tr('Create login')}</button></SheetFooter>
      </form>

      {isSelf && <p className="border-t border-[#E8E2D9] pt-3 text-sm text-[#6B6785] dark:border-[#38325E] dark:text-indigo-200">{tr("This is your own account. Change your password under Settings.")}</p>}
      {u && !isSelf && (
        <div className="space-y-2 pt-3 border-t border-[#E8E2D9] dark:border-[#38325E]" data-testid="account-actions">
          <p className="text-xs font-bold">{tr("Account")}</p>
          {isStaff && u.mustChangePassword && !u.pending && !u.disabled && data.staffSetupEmail && (
            <button type="button" disabled={busy} className={BTN_GHOST} onClick={() => void run(() => data.api.sendStaffSetup(u.id), tr('Setup email sent.'))}>{tr("Send setup email")}</button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} className={BTN_GHOST} onClick={async () => {
              const pw = randomPassword();
              if (!window.confirm(tr(`Reset the password for ${u.name}? Their current password stops working, and they must choose a new one when they next sign in.`))) return;
              if (await run(() => data.api.patchUser(u.id, { password: pw }), tr(`${u.name}: password reset.`))) {
                setCreated({ text: loginText({ name: u.name, role: u.role, owner: isOwner, title: u.title, email: u.email, password: pw }), note: tr('Share this temporary password privately. It must be replaced at the next sign-in.') });
                close();
              }
            }}>{tr("Reset password")}</button>
            <button type="button" disabled={busy} className={u.disabled ? BTN_GHOST : BTN_DANGER} onClick={async () => { if (await run(() => data.api.patchUser(u.id, { disabled: !u.disabled }), u.disabled ? tr(`${u.name} switched on.`) : tr(`${u.name} switched off.`))) close(); }}>{u.disabled ? tr('Switch on') : tr('Deactivate')}</button>
          </div>
          <button type="button" disabled={busy} className={`${BTN_DANGER} w-full`} onClick={async () => { if (window.confirm(tr(`Remove ${u.name} for good? Their login is deleted. Records they wrote stay with the child.`)) && await run(() => data.api.deleteUser(u.id), tr(`${u.name} removed.`))) close(); }}>{tr("Remove account")}</button>
          <button type="button" className={`${BTN_GHOST} w-full flex items-center justify-center gap-1`} onClick={async () => { try { await navigator.clipboard.writeText(loginText({ name: u.name, role: u.role, owner: isOwner, title: u.title, email: u.email, centerName: centers.find((c) => c.id === u.centerId)?.name })); notify(tr('Sign-in details copied.')); } catch { notify(tr('Copy is not available here.')); } }}><Copy className="w-3.5 h-3.5" />{tr(" Copy sign-in details")}</button>
        </div>
      )}
    </Sheet>
  );
};

export const PortalsTab: React.FC<Props> = (props) => {
  const { data, orgWide, myCenterId, notify } = props;
  const { users, kids, centers, loading, error } = data;
  const { targets, savedSessions } = useApp();
  const [pick, setPick] = useState<string>('children');
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [openCase, setOpenCase] = useState<AdminChild | null>(null);
  const [openTeam, setOpenTeam] = useState(false);
  const [q, setQ] = useState('');
  const [caseFilter, setCaseFilter] = useState<CaseFilter>('all');
  const [addChild, setAddChild] = useState(false);
  useEffect(() => {
    if (!props.intent) return;
    const { add, caseFilter, childId, userId, centerId, team } = props.intent;
    // Parents have no tab of their own: they are managed with their children under Families.
    const isParentIntent = props.intent.group === 'parent';
    const group = isParentIntent ? 'children' : props.intent.group;
    setPick(group);
    setQ('');
    setCaseFilter(caseFilter ?? 'all');
    if (group === 'children' && !isParentIntent) {
      setAddChild(!!add);
      const child = childId ? kids.find((k) => k.id === childId) : undefined;
      if (child) { setOpenTeam(!!team); setOpenCase(child); }
    }
    if (isParentIntent && add) setSheet({ kind: 'add', childId, groupId: 'parent' });
    else if (group !== 'children' && add) setSheet({ kind: 'add', childId, centerId });
    else if (userId) {
      const account = users.find((person) => person.id === userId);
      if (account) setSheet({ kind: 'edit', u: account, groupId: account.role === 'parent' ? 'parent' : undefined });
    }
    props.onIntentDone?.();
  }, [props.intent, props.onIntentDone, users, kids]);
  // A parent login is added and managed from the child's family card; the Families tab stays open.
  const addParent = (childId: string) => {
    setOpenCase(null);
    setSheet({ kind: 'add', childId, groupId: 'parent' });
  };
  const editParent = (u: AdminUser) => {
    setOpenCase(null);
    setSheet({ kind: 'edit', u, groupId: 'parent' });
  };
  const groups = GROUPS.filter((g) => g.id !== 'parent' && (props.orgWide || (g.id !== 'admin' && g.id !== 'owner')));
  const group = groups.find((g) => g.id === pick);
  const ctx: Ctx = { ...props, group: group ?? GROUPS[0], setSheet, setCreated };
  const sheetCtx: Ctx = { ...ctx, group: GROUPS.find((g) => g.id === sheet?.groupId) ?? ctx.group };
  const hasCentres = centers.some((c) => !c.archived);
  const needsCentre = group?.id === 'admin' && !hasCentres;

  const members = useMemo(() => (group ? users.filter((u) => matches(group, u)) : []), [users, group]);
  const shown = members.filter((u) => { const s = q.trim().toLowerCase(); return !s || u.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s); });
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name ?? 'No centre';
  const childName = (id: string) => kids.find((k) => k.id === id)?.name ?? id;
  const myKidIds = new Set(kids.map((k) => k.id));

  // Figures an administrator may see: counts only, never notes.
  const figs = useMemo(() => {
    if (!group) return [];
    const active = members.filter((u) => !u.disabled && !u.pending).length;
    if (group.id === 'admin' || group.id === 'owner') return [['Active', active]];
    if (group.id === 'parent') return [['Families', members.length], ['Switched off', members.filter((u) => u.disabled).length]];
    const served = new Set(members.flatMap((u) => u.childIds).filter((id) => myKidIds.has(id))).size;
    if (group.id === 'supervisor') return [['Active', active], ['Goals waiting', pendingGoals(targets).filter((g) => myKidIds.has(g.childId)).length], ['Sessions waiting', pendingSessions(savedSessions).filter((s) => myKidIds.has(s.childId)).length]];
    const goals = targets.filter((t) => t.discipline === group.discipline && myKidIds.has(t.childId));
    const sess30 = savedSessions.filter((s) => s.role === group.discipline && myKidIds.has(s.childId) && Date.now() - new Date(s.savedAt).getTime() <= 30 * DAY).length;
    return [['Active staff', active], ['Children', served], ['Goals', goals.length], ['Sessions (30d)', sess30]];
  }, [group, members, targets, savedSessions, kids]);

  const served = group && group.id !== 'parent' && group.id !== 'owner' ? kids.filter((k) => !k.archived && members.some((u) => u.childIds.includes(k.id))) : [];

  return (
    <div className="space-y-6 pb-28 md:pb-12 animate-in fade-in">
      <div>
        <h2 className="font-heading text-3xl font-bold tracking-tight">{tr("Portals")}</h2>
        <p className="text-sm text-[#6B6785]">{tr("Manage each portal’s people, children and settings")}</p>
      </div>
      <div className="flex flex-wrap gap-2 rounded-2xl border border-indigo-100 bg-white/75 p-2.5 dark:border-[#38325E] dark:bg-[#1F1B3A]" data-testid="portal-strip" role="tablist" aria-label={tr("Portals")}>
        {[{ id: 'children', label: 'Families', dot: 'bg-rose-400', n: kids.filter((k) => !k.archived).length }, ...groups.map((g) => ({ id: g.id, label: g.label, dot: DOT[g.id], n: users.filter((u) => matches(g, u)).length }))].map((x) => {
          const on = pick === x.id;
          return (
            <button key={x.id} type="button" role="tab" aria-selected={on} data-pill={x.id} onClick={() => { setPick(x.id); setQ(''); setCaseFilter('all'); setAddChild(false); }}
              className={`min-h-10 rounded-xl border px-3 text-sm font-semibold flex items-center gap-2 transition hover:border-indigo-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${on ? 'bg-[#4F46E5] text-white border-[#4F46E5] shadow-card' : 'bg-white dark:bg-[#1F1B3A] text-[#1F1B3A] dark:text-gray-200 border-[#E8E2D9] dark:border-[#38325E]'}`}>
              <span className={`w-2 h-2 rounded-full ${on ? 'bg-white' : x.dot}`} />
              {tr(x.label)}
              <span className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] flex items-center justify-center ${on ? 'bg-white/25 text-white' : 'bg-gray-100 dark:bg-[#252044] text-[#6B6785]'}`}>{x.n}</span>
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
      <ApprovalsCard data={data} />

      {created && (
        <div className={`${CARD} space-y-3 border-emerald-300 dark:border-emerald-700`} data-testid="created-note">
          <p className="flex items-center gap-2 font-heading text-lg font-bold"><CircleCheck className="size-5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />{created.emailed ? tr('Setup email sent') : tr('Login ready')}</p>
          <pre className="text-xs whitespace-pre-wrap font-sans leading-relaxed bg-[#FAF6F0] dark:bg-[#252044] rounded-xl p-3" data-testid="login-details">{created.text}</pre>
          <p className="text-[11px] text-[#6B6785]">{created.note ?? tr('The password is shown once. Share it privately.')}</p>
          <div className="flex gap-2">
            <button type="button" className={`${BTN} flex items-center gap-1`} onClick={async () => { try { await navigator.clipboard.writeText(created.text); notify(tr('Sign-in details copied.')); } catch { notify(tr('Copy is not available here.')); } }}><Copy className="w-3.5 h-3.5" />{tr(" Copy")}</button>
            <button type="button" className={BTN_GHOST} onClick={() => setCreated(null)}>{tr("Done")}</button>
          </div>
        </div>
      )}

      {pick === 'children' && <CasesTab {...props} filter={caseFilter} onFilterChange={setCaseFilter} adding={addChild} onAddingChange={setAddChild} onAddParent={addParent} onEditParent={editParent} />}

      {group && (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-xl font-bold tracking-tight">{group.id === 'parent' || group.id === 'admin' || group.id === 'owner' ? tr(group.label) : tr(`${group.label} portal`)}</h3>
            <button type="button" disabled={needsCentre} onClick={() => setSheet({ kind: 'add' })} className={`${BTN} flex items-center gap-1`} data-testid="add-person"><Plus className="w-4 h-4" />{tr(" Add ")}{group.id === 'parent' ? tr('parent') : group.id === 'admin' ? tr('Centre Admin') : group.id === 'owner' ? tr('Super Admin') : tr('staff')}</button>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="portal-figures">
            {figs.map(([l, v]) => <div key={String(l)} className={`${CARD} !p-3 sm:!p-4 text-start`}><b className="block font-heading text-xl font-bold tabular-nums">{v}</b><span className="mt-1 block text-xs leading-tight text-[#6B6785] dark:text-indigo-200">{tr(String(l))}</span></div>)}
          </div>
          {members.length > 4 && (
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-500" aria-hidden="true" />
              <input aria-label={tr("Search people")} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search name or email")} className={`${INPUT} ps-10`} />
            </div>
          )}
          {shown.length === 0 && !loading && <Empty>{needsCentre ? tr('A Centre Admin manages one centre. Create a centre under Centers first. Without centres, the Super Admin manages everything.') : members.length ? tr('No one matches.') : tr(`No ${group.id === 'parent' ? 'parents' : 'staff'} in this portal yet. Add the first one.`)}</Empty>}
          <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-4">
          {shown.map((u) => (
            <div key={u.id} className={`${CARD} flex min-w-0 items-start gap-3 transition hover:border-indigo-300 ${u.disabled ? 'opacity-75' : ''}`} data-testid="person" data-role={u.role} data-disabled={u.disabled ? 'true' : 'false'}>
              <span className={`size-11 rounded-xl overflow-hidden grid place-items-center font-heading font-bold text-base shrink-0 text-white ${DOT[group?.id ?? 'parent'] ?? 'bg-slate-500'}`} aria-hidden="true">
                {u.avatar ? (
                  <img src={u.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  u.name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, '').trim().charAt(0).toUpperCase()
                )}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate font-heading text-base font-semibold tracking-tight">{u.name}</b>
                <span className="mt-1 block truncate text-sm text-[#6B6785] dark:text-indigo-200">{u.role === 'parent' ? u.childIds.map(childName).join(', ') : [u.title || (u.role === 'admin' ? (u.centerId ? 'Centre Admin' : 'Super Admin') : roleName(u.role)), u.role !== 'admin' && (hasCentres || u.centerId) || u.centerId ? centerName(u.centerId) : ''].filter(Boolean).join(' · ')}</span>
                {u.specialty && <span className="mt-1 block truncate text-xs text-[#6B6785] dark:text-indigo-200">{u.specialty}</span>}
                <span className="mt-2.5 flex flex-wrap gap-1.5">
                  <AccountStatus user={u} />
                  {u.role !== 'parent' && !(u.role === 'admin' && !u.centerId) && <Pill tone="indigo">{u.scope === 'all' ? tr('All children') : (u.scope === 'center' || (u.role === 'supervisor' && !!u.centerId)) ? tr('Whole centre') : `${u.childIds.length} ${u.childIds.length === 1 ? 'child' : 'children'}`}</Pill>}
                </span>
              </span>
              <button type="button" aria-label={tr(`Settings for ${u.name}`)} onClick={() => setSheet({ kind: 'edit', u })} className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 transition hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:bg-indigo-400/15 dark:text-indigo-200" data-testid="person-settings"><Settings2 className="w-4 h-4" /></button>
            </div>
          ))}
          </div>
          {served.length > 0 && (
            <div className={`${CARD} space-y-2`} data-testid="served-children">
              <p className="text-xs font-bold">{tr("Children in this portal")}</p>
              <div className="flex flex-wrap gap-2">{served.map((k) => <Chip key={k.id} on={false} onClick={() => { setOpenTeam(false); setOpenCase(k); }}>{k.name}</Chip>)}</div>
            </div>
          )}
        </>
      )}

      {sheet?.kind === 'add' && <AccountSheet ctx={sheetCtx} childId={sheet.childId} presetCentre={sheet.centerId} />}
      {sheet?.kind === 'edit' && <AccountSheet ctx={sheetCtx} u={sheet.u} />}
      {openCase && <CaseSheet key={openCase.id} ctx={{ data, orgWide, myCenterId, notify, onAddParent: addParent, onEditParent: editParent, setOpen: (k) => setOpenCase(k) }} k={kids.find((x) => x.id === openCase.id) ?? openCase} editTeam={openTeam} />}
    </div>
  );
};
