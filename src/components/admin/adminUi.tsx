import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { tr, uiLocale } from '../../i18n/tr';
import { X, type LucideIcon } from 'lucide-react';
import type { AdminUser, AuthUser, CenterType } from '../../api/client';

export const CARD = 'bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] rounded-[22px] p-4 sm:p-5 shadow-card';
export const BTN = 'min-h-[42px] px-4 py-2 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-sm font-bold shadow-xs active:scale-[0.98] transition disabled:opacity-50';
export const BTN_GHOST = 'min-h-[42px] px-4 py-2 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] text-[#4F46E5] dark:text-[#A5B4FC] text-sm font-bold bg-white dark:bg-[#1B1833] hover:border-[#4F46E5]/50 hover:bg-[#EEF2FF]/60 dark:hover:bg-[#272252] active:scale-[0.98] transition disabled:opacity-50';
export const BTN_DANGER = 'min-h-[42px] px-4 py-2 rounded-2xl border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 text-sm font-bold bg-rose-50/60 dark:bg-rose-950/30 hover:bg-rose-100/70 active:scale-[0.98] transition disabled:opacity-50';
export const INPUT = 'w-full min-h-[44px] text-sm px-3.5 py-2.5 rounded-2xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-white outline-none transition focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#1B1833] focus:ring-2 focus:ring-[#4F46E5]/15';

export const ROLE_LABEL: Record<AuthUser['role'], string> = {
  parent: 'Parent', admin: 'Administrator', supervisor: 'Supervisor', teacher: 'Special-education teacher',
  behavior: 'Behavior therapist', speech: 'Speech therapist', ot: 'Occupational therapist', remedial: 'Remedial teacher',
};
export const STAFF_ROLES: AuthUser['role'][] = ['behavior', 'speech', 'ot', 'remedial', 'teacher', 'supervisor'];
export const CENTER_TYPE_LABEL: Record<CenterType, string> = { special_education: 'Special education', speech_therapy: 'Speech therapy', clinic: 'Clinic' };

export const roleName = (role: AuthUser['role']) => tr(ROLE_LABEL[role] ?? role);

export const money = (n: number, cur = 'SAR') => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(uiLocale('en-GB'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

/**
 * A bottom sheet on mobile (<768px) and centred modal dialog on desktop web (>=768px).
 * The title stays put and only the body scrolls, without a visible scrollbar, so the rounded corners stay clean.
 */
/** `ownWords`: the title is something a person typed (a goal's name), so it is shown as written. */
export const Sheet: React.FC<{ title: string; ownWords?: boolean; onClose: () => void; children: React.ReactNode }> = ({ title, ownWords, onClose, children }) => {
  const heading = ownWords ? title : tr(title);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const dialog = (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#14122B]/60 backdrop-blur-sm md:items-center md:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={heading}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[92%] w-full flex-col overflow-hidden rounded-t-[1.75rem] bg-white shadow-float animate-in slide-in-from-bottom-4 md:max-w-xl md:rounded-[1.75rem] dark:bg-[#1F1B3A]">
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-gray-300 md:hidden dark:bg-[#38325E]" />
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E8E2D9] px-5 py-3 md:px-6 md:py-4 dark:border-[#38325E]">
          <h4 className="min-w-0 break-words font-heading text-lg font-bold tracking-tight md:text-xl">{heading}</h4>
          <button type="button" onClick={onClose} aria-label={tr("Close")} className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 transition hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:bg-indigo-400/15 dark:text-indigo-200"><X className="h-5 w-5" /></button>
        </header>
        <div className="no-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:px-6">{children}</div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

/** The actions of a form inside a Sheet: they stay in reach at the bottom while the form scrolls. */
export const SheetFooter: React.FC<{ error?: string; children: React.ReactNode }> = ({ error, children }) => (
  <div className="sticky bottom-[calc(-1.25rem-env(safe-area-inset-bottom))] z-10 -mx-5 [form:last-child>&:last-child]:-mb-[calc(env(safe-area-inset-bottom)+1.25rem)] space-y-2 border-t border-[#E8E2D9] bg-white/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] backdrop-blur md:-mx-6 md:px-6 dark:border-[#38325E] dark:bg-[#1F1B3A]/95">
    {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">{tr(error)}</p>}
    <div className="grid grid-flow-col auto-cols-fr gap-3">{children}</div>
  </div>
);

/** A titled card that groups related fields of a long form. */
export const FormSection: React.FC<{ title: string; icon: LucideIcon; note?: string; children: React.ReactNode }> = ({ title, icon: Icon, note, children }) => (
  <section className="space-y-3 rounded-2xl border border-[#E8E2D9] p-3.5 sm:p-4 dark:border-[#38325E]">
    <h5 className="flex items-center gap-2.5 font-heading text-sm font-semibold">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200"><Icon className="size-4" aria-hidden="true" /></span>
      {tr(title)}
      {note && <span className="ms-auto rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-[#6B6785] dark:bg-[#252044] dark:text-indigo-200">{tr(note)}</span>}
    </h5>
    {children}
  </section>
);

/** Chips, pills and empty notes translate plain text themselves; anything else is left as built. */
const translated = (children: React.ReactNode) => (typeof children === 'string' ? tr(children) : children);

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block"><span className="mb-1.5 block text-sm font-semibold">{tr(label)}</span>{children}{hint && <span className="mt-1.5 block text-xs text-[#6B6785] dark:text-indigo-200">{tr(hint)}</span>}</label>
);

export const Chip: React.FC<{ on: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }> = ({ on, onClick, disabled, children }) => (
  <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap shrink-0 ${on ? 'bg-[#4F46E5] text-white border-[#4F46E5]' : 'bg-white dark:bg-transparent text-[#6B6785] border-[#E8E2D9] dark:border-[#38325E]'}`}>{translated(children)}</button>
);

export const Pill: React.FC<{ tone?: 'green' | 'amber' | 'red' | 'grey' | 'indigo'; children: React.ReactNode }> = ({ tone = 'grey', children }) => {
  const c = { green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-rose-100 text-rose-700', grey: 'bg-gray-100 text-gray-600', indigo: 'bg-indigo-100 text-indigo-800' }[tone];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none ${c}`}>{translated(children)}</span>;
};

export function AccountStatus({ user }: { user: Pick<AdminUser, 'disabled' | 'pending' | 'mustChangePassword'> }) {
  if (user.disabled) return <Pill tone="red">{tr("Deactivated")}</Pill>;
  if (user.pending) return <Pill tone="amber">{tr("Pending approval")}</Pill>;
  if (user.mustChangePassword) return <Pill tone="amber">{tr("Password setup required")}</Pill>;
  return <Pill tone="green">{tr("Active")}</Pill>;
}

export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className={`${CARD} border-dashed bg-white/70 py-7 dark:bg-[#1F1B3A]`}><p className="text-sm text-[#6B6785] dark:text-indigo-200">{translated(children)}</p></div>;

export const randomPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join('');
};

/** Plain-language line for an audit entry, e.g. "Created account". */
const ACTION_TITLE: Record<string, string> = {
  'account.register': 'Account Registered', 'auth.login': 'Signed In', 'auth.login_failed': 'Failed Sign-in Attempt',
  'record.write': 'Updated Clinical Record', 'record.delete': 'Removed Clinical Record',
  'admin.create_account': 'Created Account', 'admin.update_account': 'Updated Account', 'admin.remove_account': 'Removed Account',
  'admin.create_center': 'Created Centre', 'admin.update_center': 'Updated Centre', 'admin.create_child': 'Added Child',
  'admin.update_child': 'Updated Case', 'admin.assign_team': 'Reassigned Care Team', 'admin.regenerate_family_code': 'Replaced Family Code',
  'admin.create_invoice': 'Created Invoice', 'admin.update_invoice': 'Updated Invoice', 'admin.update_settings': 'Changed Organisation Settings',
  'admin.rotate_staff_code': 'Replaced Staff Invite Code',
  'admin.send_staff_setup': 'Sent Setup Email', 'admin.setup_by_operator': 'Administrator Set Up',
  'account.password_change': 'Changed Own Password', 'account.password_reset_by_email': 'Password Reset by Email',
  'account.password_reset_by_operator': 'Password Reset by Operator', 'account.email_verified': 'Email Verified',
  'account.export': 'Downloaded Own Data', 'account.delete': 'Closed Own Account', 'medical.view': 'Opened Medical File',
};
export const eventTitle = (action: string) => tr(ACTION_TITLE[action] ?? action);
const COL_WORD: Record<string, string> = { targets: 'goal', savedSessions: 'session note', bips: 'behavior plan', teamRequests: 'team change request', templates: 'template', medicalRecords: 'medical record' };
export const eventDetail = (e: { userName: string | null; role: string | null; action: string; details?: Record<string, unknown> }) => {
  const who = e.userName ?? 'System';
  const d = e.details ?? {};
  const what = typeof d.targetName === 'string' ? d.targetName : typeof d.col === 'string' ? COL_WORD[d.col] ?? d.col : typeof d.number === 'string' ? d.number : '';
  return [who, e.role ? ROLE_LABEL[e.role as AuthUser['role']] ?? e.role : '', what].filter(Boolean).map((part) => tr(part)).join(' · ');
};

/** "Today, 11:42 AM" / "Yesterday, ..." / "12 Oct, ...". */
export const friendlyTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = d.toLocaleTimeString(uiLocale('en-US'), { hour: 'numeric', minute: '2-digit' });
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  return `${days === 0 ? tr('Today') : days === 1 ? tr('Yesterday') : d.toLocaleDateString(uiLocale('en-GB'), { day: 'numeric', month: 'short' })}, ${time}`;
};
export const longDate = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(uiLocale('en-US'), { month: 'long', day: 'numeric', year: 'numeric' }); };
export const monthYear = (ym: string) => { const d = new Date(`${ym}-01T00:00:00`); return Number.isNaN(d.getTime()) ? ym : d.toLocaleDateString(uiLocale('en-US'), { month: 'long', year: 'numeric' }); };

export const TIME_ZONES = ['Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Bahrain', 'Asia/Muscat', 'Asia/Amman', 'Africa/Cairo', 'Asia/Karachi', 'Asia/Kolkata', 'Europe/London', 'Europe/Paris', 'America/New_York', 'UTC'];
/** 0 = Sunday, as the server counts days. */
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
