import React, { useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/tr';
import { Activity, ArrowUpRight, Building2, CalendarDays, ClipboardList, FileText, House, Loader2, LogIn, RefreshCw, ShieldCheck, UserPlus, Users, Wallet, Plus, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../api/client';
import { DISCIPLINE_LABEL, monthlyAuditText, orgStats } from '../../utils/org';
import { demoAdminApi } from './demoAdmin';
import { useAdminData } from './useAdminData';
import { PortalsTab, type PortalIntent } from './PortalsTab';
import { isOverdue, matchesCaseFilter } from './workQueue';
import { ApprovalsCard } from './ApprovalsCard';
import { CentersTab } from './CentersTab';
import { BillingTab } from './BillingTab';
import { SettingsTab } from './SettingsTab';
import { NoteDialog } from '../supervisor/ui';
import { BTN, BTN_GHOST, CARD, Empty, roleName, AccountStatus, Sheet, eventDetail, eventTitle, friendlyTime, longDate, monthYear, money } from './adminUi';

const COLLECTION_LABEL: Record<string, string> = {
  targets: 'Goals', savedSessions: 'Sessions and SOAP notes', bips: 'Behavior plans', homeTasks: 'Home tasks', messages: 'Messages', abcRecords: 'ABC records', reinforcers: 'Reinforcers',
  weeklyQuestions: 'Weekly questions', sentenceTasks: 'Sentence tasks', articulationLogs: 'Articulation logs', audioClips: 'Audio clips', otChecklist: 'OT checklists', otTasks: 'OT task analyses', otSensory: 'Sensory diet',
  sessionPlans: 'Session datasheet setup', caseNotes: 'Supervision case notes', observations: 'Therapist observations', teamRequests: 'Team change requests', templates: 'Templates', reports: 'Saved reports', medicalRecords: 'Medical records', classroomNotes: 'Classroom notes', readMarks: 'Chat read markers',
};
const ACCESS_WORD: Record<string, string> = { yes: 'Yes', no: 'No', some: 'Some', limited: 'Limited', summary: 'Summary' };
const ACCESS_CLS: Record<string, string> = { yes: 'bg-emerald-100 text-emerald-800', no: 'bg-gray-100 text-gray-500', some: 'bg-amber-100 text-amber-800', limited: 'bg-amber-100 text-amber-800', summary: 'bg-indigo-100 text-indigo-800' };
const INVITE_PORTALS: [string, string][] = [['behavior', 'Behavior'], ['speech', 'Speech'], ['ot', 'Occupational therapy'], ['remedial', 'Remedial'], ['teacher', 'Teacher'], ['supervisor', 'Supervisor']];
const GROUP_OF: Record<string, string> = { behavior: 'behavior', speech: 'speech', ot: 'ot', remedial: 'remedial', teacher: 'teacher', supervisor: 'supervisor' };

export const AdminPortal: React.FC = () => {
  const { activeTab, setActiveTab, isServerMode, childrenList, targets, savedSessions, homeTasks, bips, orgName, showNotification, teamRequests, resolveTeamRequest } = useApp();
  const { user } = useAuth();
  const tab = activeTab.toLowerCase();
  const myCenterId = isServerMode ? user?.centerId ?? null : null;
  const orgWide = !myCenterId;

  const data = useAdminData(isServerMode ? adminApi : demoAdminApi, showNotification);
  const { users, kids, centers, events, matrix, loading, error, refresh, settings, seatsUsed } = data;

  const [report, setReport] = useState(false);
  const [section, setSection] = useState<'audit' | 'roles' | null>(null);
  const [invite, setInvite] = useState(false);
  const [queueDetails, setQueueDetails] = useState<'setup' | 'approvals' | null>(null);
  const [addCentre, setAddCentre] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const approvals = useRef<HTMLDivElement>(null);
  const requests = useRef<HTMLElement>(null);
  const [intent, setIntent] = useState<PortalIntent | null>(null);
  const [answer, setAnswer] = useState<{ id: string; status: 'done' | 'declined' } | null>(null);

  const org = useMemo(() => orgStats({ children: childrenList, targets, sessions: savedSessions, homeTasks, bips }), [childrenList, targets, savedSessions, homeTasks, bips]);
  const auditText = useMemo(() => monthlyAuditText({ orgName, children: childrenList, targets, sessions: savedSessions, homeTasks, bips }), [orgName, childrenList, targets, savedSessions, homeTasks, bips]);

  // Built on every render so that it follows the language.
  const summaryText = auditText.split('\n').map((line) => tr(line.replace(/\b(Behavior|Speech|OT|Remedial|Classroom)(?= \d+%)/g, (word) => tr(word)))).join('\n');
  const myCenterName = centers.find((c) => c.id === myCenterId)?.name;
  const goto = (t: string, i?: PortalIntent) => { setSection(null); setIntent(i ?? null); setAddCentre(false); setOverdueOnly(false); setActiveTab(t); };
  const staff = users.filter((u) => u.role !== 'parent' && u.role !== 'admin');
  const activeChildren = kids.filter((child) => !child.archived);
  const noTherapist = activeChildren.filter((child) => matchesCaseFilter(child, users, 'no-therapist'));
  const noParent = activeChildren.filter((child) => matchesCaseFilter(child, users, 'no-parent'));
  const waiting = staff.filter((user) => user.pending);
  const needsSetup = staff.filter((user) => !user.disabled && !user.pending && user.mustChangePassword);
  const overdue = data.invoices.filter((invoice) => isOverdue(invoice));
  const availableSeats = settings ? Math.max(0, settings.plan.seats - seatsUsed) : null;
  const openRequests = teamRequests.filter((r) => r.status === 'open');
  // True when the care team does not yet show what the supervisor asked for.
  const teamUnchanged = (r: (typeof teamRequests)[number]) => {
    const team = staff.filter((u) => !u.disabled && !u.pending && u.childIds.includes(r.childId));
    const named = team.some((u) => u.name === r.staffName);
    const hasRole = team.some((u) => u.role === r.role && u.name !== r.staffName);
    return r.kind === 'add' ? !team.some((u) => u.role === r.role) : r.kind === 'remove' ? named : named || !hasRole;
  };

  const Back = () => <button type="button" className="text-xs text-[#4F46E5] font-bold" onClick={() => setSection(null)}>{tr("← Back")}</button>;

  const renderSection = () => {
    if (section === 'audit') {
      return (
        <div className="space-y-3 pb-28 md:pb-12 animate-in fade-in">
          <h2 className="font-heading text-2xl font-bold">{tr("Audit log")}</h2>
          <p className="text-sm text-[#6B6785]">{isServerMode ? tr('Recorded by the server') : tr('Demo data on this device')}</p>
          <Back />
          {events.length === 0 && <Empty>{tr("Nothing recorded yet.")}</Empty>}
          <div className="space-y-2 md:space-y-0 md:grid md:grid-cols-2 md:gap-3" data-testid="audit-list">
            {events.map((e) => <div key={e.id} className={`${CARD} !p-3 text-xs`} data-testid="audit-row" data-action={e.action}><div className="flex justify-between gap-2"><b>{eventTitle(e.action)}</b><span className="text-[#6B6785] shrink-0">{friendlyTime(e.at)}</span></div><p className="text-[#6B6785]">{eventDetail(e)}</p></div>)}
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-3 pb-28 md:pb-12 animate-in fade-in">
        <h2 className="font-heading text-2xl font-bold">{tr("Roles and permissions")}</h2>
        <Back />
        <div className="space-y-2 md:space-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-3" data-testid="access-matrix">
          {matrix.map((r) => (
            <div key={r.col} className={`${CARD} !p-3 text-xs space-y-1.5`} data-testid="access-row" data-col={r.col}>
              <b>{tr(COLLECTION_LABEL[r.col] ?? r.col)}</b>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                {[['Family', `${tr(ACCESS_WORD[r.parentRead] ?? r.parentRead)} / ${tr(ACCESS_WORD[r.parentWrite] ?? r.parentWrite)}`, r.parentRead], ['Clinical team', `${tr(ACCESS_WORD[r.clinicalRead] ?? r.clinicalRead)} / ${tr(ACCESS_WORD[r.clinicalWrite] ?? r.clinicalWrite)}`, r.clinicalRead], ['Admin', `${tr(ACCESS_WORD[r.adminRead] ?? r.adminRead)} / ${tr(ACCESS_WORD[r.adminWrite] ?? r.adminWrite)}`, r.adminRead]].map(([l, v, k]) => (
                  <div key={l} className={`rounded-lg py-1.5 ${ACCESS_CLS[k] ?? ACCESS_CLS.no}`}><span className="block opacity-70">{tr(l)}</span><b>{v}</b></div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#6B6785]">{tr("Each cell reads: can view / can change. Staff also only reach the children they are linked to, within their centre.")}</p>
      </div>
    );
  };

  /** Each overview tile opens the screen that explains it. */
  const tileGo = (label: string) => {
    if (label === 'Children') goto('Portals', { group: 'children' });
    else if (label === 'Centers') goto('Centers');
    else if (label === 'Outstanding') goto('Billing');
    else setReport(true); // sessions, performance and home practice are all explained in the monthly summary
  };

  const renderHome = () => {
    const plan = settings?.plan;
    const figures: [string, string | number, LucideIcon][] = [
      ['Children', kids.filter((k) => !k.archived).length, Users],
      ['Centers', centers.filter((c) => !c.archived).length, Building2],
      ['Outstanding', money(data.totals.outstanding, settings?.general?.currency).replace(/\.00$/, ''), Wallet],
      ['Sessions (30 days)', org.sessions30d, CalendarDays],
      ['Average performance', org.avgPerformance === null ? '—' : `${org.avgPerformance}%`, Activity],
      ['Home practice done', org.homeTasks.percent === null ? '—' : `${org.homeTasks.percent}%`, House],
    ];
    const attention = ([
      ['Needs a therapist', noTherapist.length, () => goto('Portals', { group: 'children', caseFilter: 'no-therapist' })],
      ['Needs a parent', noParent.length, () => goto('Portals', { group: 'children', caseFilter: 'no-parent' })],
      ['Staff awaiting approval', waiting.length, () => { setQueueDetails('approvals'); requestAnimationFrame(() => approvals.current?.focus()); }],
      ['Password setup required', needsSetup.length, () => setQueueDetails(queueDetails === 'setup' ? null : 'setup')],
      ['Team change requests', openRequests.length, () => { requests.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); requests.current?.focus({ preventScroll: true }); }],
      ['Overdue invoices', overdue.length, () => { goto('Billing'); setOverdueOnly(true); }],
    ] as const).filter(([, count]) => count > 0);
    const recent = events.slice(0, 4);
    return (
      <div className="space-y-6 pb-28 md:space-y-8 md:pb-12 animate-in fade-in">
        <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] p-5 sm:p-7 text-white shadow-md">
          <div className="pointer-events-none absolute -top-12 -end-12 w-44 h-44 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold tracking-wide backdrop-blur-xs" data-testid="scope-line">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                {isServerMode && !orgWide ? myCenterName ?? tr('Centre administration') : tr('Organisation administration')}
              </span>
              <h2 className="break-words font-heading text-[24px] sm:text-3xl font-extrabold tracking-tight leading-tight" data-testid="org-title">{orgName}</h2>
            </div>
            <button type="button" onClick={() => void refresh()} disabled={loading} aria-label={tr("Refresh dashboard")} className="grid size-10 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/12 text-white transition hover:bg-white/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
            </button>
          </div>
          <div className="relative mt-5 grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <button type="button" onClick={() => setInvite(true)} className="col-span-2 sm:col-span-1 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2 text-xs sm:text-sm font-bold text-[#4338CA] shadow-xs transition hover:bg-indigo-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" data-testid="invite-specialist">
              <UserPlus className="size-4 shrink-0" aria-hidden="true" /><span>{tr("Add specialist")}</span>
            </button>
            <button type="button" onClick={() => goto('Portals', { group: 'children' })} className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <span>{tr("Manage children")}</span><ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
            <button type="button" className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.98]" onClick={() => goto('Portals', { group: 'children', add: true })}>
              <Plus className="size-3.5 shrink-0" aria-hidden="true" /><span>{tr("Add child")}</span>
            </button>
            <button type="button" className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.98]" onClick={() => goto('Portals', { group: 'parent', add: true })}>
              <Plus className="size-3.5 shrink-0" aria-hidden="true" /><span>{tr("Add parent")}</span>
            </button>
            {orgWide && (
              <button type="button" className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.98]" onClick={() => { goto('Centers'); setAddCentre(true); }}>
                <Plus className="size-3.5 shrink-0" aria-hidden="true" /><span>{tr("Add centre")}</span>
              </button>
            )}
          </div>
        </section>
        {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
        {!isServerMode && (
          <div className={`${CARD} border-amber-300`} data-testid="demo-note">
            <p className="text-xs"><b>{tr("Offline demo.")}</b>{tr(" These people, centres, cases and invoices are dummy data stored on this device. Everything works: add, edit, remove, reassign, archive and bill. Sign-in logins only work on the real server. Reset it under Settings.")}</p>
          </div>
        )}

        {!loading && !error && (
          <section className={CARD} aria-label={tr("Needs attention")}>
            <h3 className="font-heading text-lg font-bold tracking-tight">{tr("Needs attention")}</h3>
            {attention.length ? (
              <ul className="mt-2 divide-y divide-[#E8E2D9] dark:divide-[#38325E]">
                {attention.map(([label, count, action]) => (
                  <li key={label}>
                    <button type="button" onClick={action} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-start text-sm font-medium hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:bg-indigo-400/10" data-testid="work-queue-card" data-label={label}>
                      <span className="flex-1">{tr(label)}</span>
                      <b className="rounded-full bg-amber-100 px-2.5 py-1 text-xs tabular-nums text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">{count}</b>
                      <ArrowUpRight className="size-4 shrink-0 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-1 text-sm text-[#6B6785] dark:text-indigo-200">{tr("Nothing needs your attention right now.")}</p>}
          </section>
        )}
        {queueDetails === 'setup' && <section className={`${CARD} space-y-2`}>
          <h3 className="font-heading text-sm font-semibold">{tr("Staff who still need to choose a password")}</h3>
          {needsSetup.length ? needsSetup.map((person) => <button key={person.id} type="button" className={`${BTN_GHOST} me-2`} onClick={() => goto('Portals', { group: person.role, userId: person.id })}>{person.name} · {roleName(person.role)}</button>) : <p className="text-sm">{tr("No staff are waiting to set up a password.")}</p>}
        </section>}

        {queueDetails === 'approvals' && waiting.length > 0 && (
          <div ref={approvals} tabIndex={-1} aria-label={tr("Staff approvals")}><ApprovalsCard data={data} /></div>
        )}

        <section className={`${CARD} space-y-4`} aria-label={tr("Overview")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-heading text-lg font-extrabold text-[#17152B] dark:text-white tracking-tight">
              <span className="w-7 h-7 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
              {tr("Overview")}
            </h3>
            <button type="button" onClick={() => setReport(true)} className={`${BTN_GHOST} !min-h-[36px] !px-3.5 !py-1.5 !text-xs`}>{tr("Generate monthly summary")}</button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6" data-testid="admin-figures">
            {figures.map(([label, value, Icon]) => (
              <button key={label} type="button" onClick={() => tileGo(label)} className="group flex min-w-0 flex-col items-start gap-1.5 rounded-2xl border border-[#EFECE6] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] p-3 text-start transition hover:border-[#4F46E5]/40 hover:bg-[#EEF2FF]/50 dark:hover:bg-[#272252] focus-visible:outline-2 focus-visible:outline-[#4F46E5]" data-testid="figure-tile" data-label={label}>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold leading-snug text-[#6B6785] dark:text-[#A9A5C7]">
                  <Icon className="size-3.5 shrink-0 text-[#4F46E5] dark:text-[#A5B4FC]" aria-hidden="true" />
                  <span className="truncate">{tr(label)}</span>
                </span>
                <b className="max-w-full break-words font-heading text-xl font-extrabold tabular-nums text-[#17152B] dark:text-white group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC]">{loading || error ? '—' : value}</b>
              </button>
            ))}
          </div>
          {org.byDiscipline.length > 0 && (
            <div className="space-y-1.5 border-t border-[#E8E2D9] pt-4 dark:border-[#38325E]">
              <p className="text-xs font-bold">{tr("By discipline")}</p>
              {org.byDiscipline.map((d) => <button key={d.role} type="button" onClick={() => goto('Portals', { group: d.role })} className="flex w-full justify-between gap-2 py-1 text-start text-xs hover:text-indigo-700 dark:hover:text-indigo-300" data-testid="discipline-row"><span>{tr(DISCIPLINE_LABEL[d.role]?.en ?? d.role)} ›</span><b className="tabular-nums">{d.sessions}{tr(" sessions · ")}{d.goals}{tr(" goals")}</b></button>)}
            </div>
          )}
        </section>

        <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-5 items-start">
          {/* Billing & subscription */}
          <section className={`${CARD} space-y-3`} data-testid="billing-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-heading text-lg font-bold tracking-tight">{tr("Billing & Subscription")}</h3>
                <p className="mt-2 text-sm font-semibold" data-testid="home-plan">{plan?.name ?? '—'}</p>
                <p className="text-xs text-[#6B6785]">{orgName}</p>
              </div>
              {plan && <span className={`px-3 py-1 rounded-full text-xs font-bold border shrink-0 ${plan.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>{plan.status === 'active' ? tr('Active Plan') : tr('Paused')}</span>}
            </div>
            <div className="grid grid-cols-3 gap-3 rounded-2xl bg-indigo-50/65 p-3 dark:bg-indigo-400/10">
              <div><p className="text-[11px] text-[#6B6785]">{tr("Seats used")}</p><b dir="ltr" className="inline-block text-base text-[#4F46E5] tabular-nums" data-testid="home-seats">{seatsUsed} / {plan?.seats ?? '—'}</b>{availableSeats !== null && <p className="text-xs text-[#6B6785] dark:text-indigo-200">{availableSeats}{tr(" available")}</p>}</div>
              <div><p className="text-[11px] text-[#6B6785]">{tr("Billing Cycle")}</p><b className="text-sm leading-tight block">{plan ? tr(`${plan.billingCycle === 'annual' ? 'Annual' : 'Monthly'} (Billed ${monthYear(plan.billedOn)})`) : '—'}</b></div>
              <div><p className="text-[11px] text-[#6B6785]">{tr("Renewal")}</p><b className="text-sm leading-tight block">{plan ? longDate(plan.renewalDate) : '—'}</b></div>
            </div>
            <button type="button" onClick={() => goto('Billing')} className="w-full py-2.5 rounded-2xl border border-[#4F46E5]/30 bg-[#EEF2FF]/70 dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#EEF2FF] active:scale-[0.99] transition" data-testid="manage-seats"><FileText className="w-4 h-4" />{tr("Manage Seats & Invoices")}</button>
          </section>

          {/* Staff accounts */}
          <section className={`${CARD} space-y-3`} data-testid="staff-card">
            <div>
              <h3 className="font-heading text-lg font-bold tracking-tight">{tr("Staff Accounts")}</h3>
              <p className="text-sm text-[#6B6785]" data-testid="licensed-count">{seatsUsed}{tr(" licensed clinical staff")}</p>
            </div>
            <div className="space-y-2">
              {staff.slice(0, 3).map((u) => (
                <button key={u.id} type="button" onClick={() => goto('Portals', { group: GROUP_OF[u.role] })} className="w-full text-start rounded-2xl border border-[#EFECE6] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] hover:border-[#4F46E5]/40 p-3 flex items-center justify-between gap-2 transition" data-testid="home-staff-row">
                  <span className="min-w-0"><b className="block text-sm font-bold text-[#17152B] dark:text-white truncate">{u.name}</b><span className="block text-xs font-semibold text-[#4F46E5] dark:text-[#A5B4FC] truncate">{u.title || roleName(u.role)}</span></span>
                  <AccountStatus user={u} />
                </button>
              ))}
              {staff.length === 0 && <p className="text-xs text-[#6B6785]">{tr("No staff yet. Use Add specialist to create a login.")}</p>}
            </div>
            <button type="button" onClick={() => goto('Portals')} className="w-full text-center text-xs font-bold text-[#4F46E5]" data-testid="view-directory">{tr("View all staff directory & permissions →")}</button>
          </section>

          {/* Team-change requests from supervisors */}
          <section ref={requests} tabIndex={-1} className={`${CARD} space-y-2`} data-testid="requests-card">
            <div>
              <h3 className="font-heading text-lg font-bold tracking-tight">{tr("Team Change Requests")}</h3>
              <p className="text-sm text-[#6B6785]" data-testid="open-requests">{openRequests.length}{tr(" waiting for you")}</p>
            </div>
            {openRequests.length === 0 && <p className="text-xs text-[#6B6785]">{tr("Supervisors’ requests to add, remove or swap a therapist appear here.")}</p>}
            {openRequests.slice(0, 5).map((r) => (
              <div key={r.id} className="rounded-xl border border-[#E8E2D9] dark:border-[#38325E] bg-[#FAF6F0]/60 dark:bg-[#252044] p-3 space-y-1.5" data-testid="request-row">
                <p className="text-sm font-bold">{r.kind === 'add' ? tr(`Add a ${DISCIPLINE_LABEL[r.role]?.en ?? r.role} therapist`) : `${tr(r.kind === 'remove' ? 'Remove' : 'Swap')} ${r.staffName}`} · {childrenList.find((c) => c.id === r.childId)?.name ?? tr('child')}</p>
                <p className="text-xs text-[#6B6785]" dir="auto">{r.note}</p>
                <p className="text-[11px] text-[#6B6785]">{tr("From ")}{r.requestedBy} · {friendlyTime(r.at)}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BTN_GHOST} onClick={() => goto('Portals', { group: 'children', childId: r.childId, team: true })} data-testid="request-team">{tr("Change team")}</button>
                  <button type="button" className={BTN} onClick={() => { if (!teamUnchanged(r) || window.confirm(tr('The team does not show this change yet. Mark the request done anyway?'))) setAnswer({ id: r.id, status: 'done' }); }} data-testid="request-done">{tr("Mark done")}</button>
                  <button type="button" className={BTN_GHOST} onClick={() => setAnswer({ id: r.id, status: 'declined' })}>{tr("Decline")}</button>
                </div>
              </div>
            ))}
          </section>

          {/* Audit log */}
          <section className={`${CARD} space-y-2`} data-testid="audit-card">
            <div>
              <h3 className="font-heading text-lg font-bold tracking-tight">{tr("Audit Log (PDPL Compliance)")}</h3>
            </div>
            <div className="divide-y divide-[#E8E2D9]/60 dark:divide-[#38325E]">
              {recent.length === 0 && <p className="text-xs text-[#6B6785] py-2">{tr("Nothing recorded yet.")}</p>}
              {recent.map((e) => (
                <div key={e.id} className="flex items-start gap-3 py-2.5" data-testid="home-audit-row">
                  <ClipboardList className="w-5 h-5 text-[#1B9E6B] shrink-0 mt-0.5" />
                  <div className="min-w-0"><p className="text-sm font-bold">{eventTitle(e.action)}</p><p className="text-xs text-[#6B6785]">{eventDetail(e)} • {friendlyTime(e.at)}</p></div>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setSection('audit')} className="w-full text-center text-xs font-bold text-[#4F46E5]" data-testid="view-audit">{tr("View full audit log →")}</button>
          </section>
        </div>

        <p className="text-[11px] text-[#6B6785]">{tr("Administrators manage accounts, centres, cases and billing. Clinical notes, ABC data and messages are not shared with this role.")}</p>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 md:pt-7" data-testid="admin-portal">
      {section ? renderSection() : (
        <>
          {tab === 'home' && renderHome()}
          {tab === 'portals' && <PortalsTab data={data} orgWide={orgWide} myCenterId={myCenterId} notify={showNotification} intent={intent} onIntentDone={() => setIntent(null)} />}
          {tab === 'centers' && <CentersTab data={data} orgWide={orgWide} startAdding={addCentre} onAddPerson={(group, centerId) => goto('Portals', { group, add: true, centerId })} onOpenPerson={(group, userId) => goto('Portals', { group, userId })} />}
          {tab === 'billing' && <BillingTab data={data} startOverdue={overdueOnly} orgWide={orgWide} myCenterId={myCenterId} notify={showNotification} />}
          {tab === 'settings' && <SettingsTab data={data} isServerMode={isServerMode} notify={showNotification} onOpen={setSection} onBilling={() => goto('Billing')} />}
        </>
      )}

      {answer && (
        <NoteDialog
          title={answer.status === 'done' ? tr('Mark request done') : tr('Decline request')}
          prompt={answer.status === 'done' ? 'What did you change? (the supervisor sees this)' : 'Why is it declined? (the supervisor sees this)'}
          confirm={answer.status === 'done' ? 'Mark done' : 'Decline'}
          required={answer.status === 'declined'}
          onClose={() => setAnswer(null)}
          onConfirm={(v) => { resolveTeamRequest(answer.id, answer.status, v); setAnswer(null); }}
        />
      )}

      {invite && (
        <Sheet title={tr("Add a specialist")} onClose={() => setInvite(false)}>
          <p className="text-xs text-[#6B6785]">{tr("Which portal will they work in? You will enter their details and create their login next.")}</p>
          <div className="grid grid-cols-1 gap-2" data-testid="invite-portals">
            {INVITE_PORTALS.map(([id, label]) => <button key={id} type="button" className={`${BTN_GHOST} !py-3 text-start flex items-center gap-2`} onClick={() => { setInvite(false); goto('Portals', { group: id, add: true }); }}><LogIn className="w-4 h-4" /> {tr(label)}</button>)}
          </div>
        </Sheet>
      )}

      {report && (
        <Sheet title={tr("Monthly summary")} onClose={() => setReport(false)}>
          <pre data-testid="audit-text" className="text-xs whitespace-pre-wrap font-sans leading-relaxed bg-[#FAF6F0] dark:bg-[#252044] rounded-2xl p-3.5 border border-[#E8E2D9] dark:border-[#38325E]">{summaryText}</pre>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={BTN_GHOST} onClick={() => setReport(false)}>{tr("Close")}</button>
            <button type="button" className={BTN} onClick={async () => { try { await navigator.clipboard.writeText(summaryText); showNotification(tr('Summary copied.')); } catch { showNotification(tr('Copy is not available here.')); } }}>{tr("Copy text")}</button>
          </div>
        </Sheet>
      )}
    </div>
  );
};
