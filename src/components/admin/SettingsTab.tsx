import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { ArrowUpRight, Building2, ClipboardList, Copy, Globe, HeartPulse, KeyRound, LogOut, Monitor, Settings2, ShieldCheck, SlidersHorizontal, Wallet, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getApiUrl, type OrgSettings, type SettingsPatch } from '../../api/client';
import { demoOrg, resetDemoAdmin } from './demoAdmin';
import { ChangePassword } from '../common/ChangePassword';
import type { AdminData } from './useAdminData';
import { BTN, BTN_DANGER, BTN_GHOST, CARD, Field, INPUT } from './adminUi';

interface Props { data: AdminData; isServerMode: boolean; notify: (m: string) => void; onOpen: (s: 'audit' | 'roles') => void; onBilling: () => void }

const DESCRIPTION = 'text-sm leading-relaxed text-[#6B6785] dark:text-indigo-200';
const DIVIDERS = 'divide-y divide-[#E8E2D9] dark:divide-[#38325E]';

const Toggle: React.FC<{ on: boolean; label: string; hint: string; disabled?: boolean; onChange: (v: boolean) => void; id: string }> = ({ on, label, hint, disabled, onChange, id }) => (
  <div className="flex items-start justify-between gap-4 py-3.5">
    <div className="min-w-0">
      <p className="text-sm font-semibold">{label}</p>
      <p id={`${id}-hint`} className={`mt-1 ${DESCRIPTION}`}>{hint}</p>
    </div>
    <button type="button" role="switch" aria-checked={on} aria-label={label} aria-describedby={`${id}-hint`} data-testid={id} disabled={disabled} onClick={() => onChange(!on)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-70 ${on ? 'text-indigo-700 dark:text-indigo-200' : 'text-[#6B6785] dark:text-indigo-200'}`}>
      <span aria-hidden="true">{on ? tr('On') : tr('Off')}</span>
      <span aria-hidden="true" className={`relative h-6 w-11 rounded-full transition ${on ? 'bg-[#4F46E5]' : 'bg-slate-400 dark:bg-slate-600'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  </div>
);

const NumberRow: React.FC<{ label: string; hint: string; unit: string; value: number; min: number; max: number; disabled?: boolean; id: string; onSave: (n: number) => void }> = ({ label, hint, unit, value, min, max, disabled, id, onSave }) => {
  const [v, setV] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setV(String(value)); }
  const n = Number(v);
  const bad = v.trim() === '' || !Number.isInteger(n) || n < min || n > max;
  return (
    <form noValidate className="space-y-1.5 py-3.5" onSubmit={(e) => { e.preventDefault(); if (!bad && n !== value) onSave(n); }}>
      <label className="text-sm font-semibold block" htmlFor={id}>{label}</label>
      <p id={`${id}-hint`} className={DESCRIPTION}>{hint}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input id={id} aria-describedby={`${id}-hint`} aria-invalid={bad} data-testid={id} inputMode="numeric" disabled={disabled} value={v} onChange={(e) => setV(e.target.value)} className={`${INPUT} !w-24`} />
        <span className="text-sm text-[#6B6785] dark:text-indigo-200">{tr(unit)}</span>
        <button type="submit" disabled={disabled || bad || n === value} className={BTN}>{tr("Save")}</button>
      </div>
      {bad && <p role="alert" className="text-[11px] text-rose-700">{tr("Enter a whole number from ")}{min}{tr(" to ")}{max}.</p>}
    </form>
  );
};

const Section: React.FC<{ title: string; icon: LucideIcon; sub?: string; children: React.ReactNode }> = ({ title, icon: Icon, sub, children }) => (
  <section className={`${CARD} min-w-0 space-y-4`}>
    <header className="flex items-start gap-3 border-b border-[#E8E2D9] pb-4 dark:border-[#38325E]">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200"><Icon className="size-5" aria-hidden="true" /></span>
      <div>
        <h3 className="font-heading text-lg font-semibold tracking-tight">{title}</h3>
        {sub && <p className={`mt-0.5 ${DESCRIPTION}`}>{sub}</p>}
      </div>
    </header>
    {children}
  </section>
);

/** Organisation policy and administrator account preferences. */
export const SettingsTab: React.FC<Props> = ({ data, isServerMode, notify, onOpen, onBilling }) => {
  const { settings, canEditSettings, run, busy, api } = data;
  const { language, toggleLanguage, darkMode, toggleDarkMode, setOrgSettings, logout } = useApp();
  const [name, setName] = useState('');
  const [nameFor, setNameFor] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);

  if (!settings) return (
    <div className={`${CARD} space-y-3`} aria-busy={data.loading}>
      <p role={data.error ? 'alert' : 'status'} className={DESCRIPTION}>{data.error || tr('Loading settings…')}</p>
      {data.error && <button type="button" className={BTN_GHOST} onClick={() => void data.refresh()}>{tr("Try again")}</button>}
    </div>
  );
  if (nameFor !== settings.name) { setNameFor(settings.name); setName(settings.name); }
  const readOnly = !canEditSettings;

  const apply = async (patch: SettingsPatch, ok: string) => {
    const done = await run(() => api.patchSettings(patch).then((r) => { setOrgSettings({ name: r.settings.name, requireGoalApproval: r.settings.policy.requireGoalApproval, parentMessaging: r.settings.policy.parentMessaging, integrityMin: r.settings.policy.integrityMin, ioaMin: r.settings.policy.ioaMin, observationDays: r.settings.policy.observationDays, stalledDays: r.settings.policy.stalledDays }); return r; }), ok);
    return done;
  };
  const flip = (group: 'access' | 'policy', key: string, v: boolean, label: string) => void apply({ [group]: { [key]: v } } as SettingsPatch, `${label} ${v ? 'on' : 'off'}.`);
  const copy = async (text: string, msg: string) => { try { await navigator.clipboard.writeText(text); notify(msg); } catch { notify(tr('Copy is not available here.')); } };
  const s: OrgSettings = settings;

  return (
    <div className="space-y-6 pb-28 md:pb-12 animate-in fade-in">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-[1.5rem] border border-indigo-100 bg-gradient-to-br from-white to-indigo-50 p-5 dark:border-[#38325E] dark:from-[#211C3E] dark:to-[#29204D] sm:p-7">
        <div>
          <h2 className="font-heading text-3xl font-bold tracking-tight">{tr("Settings")}</h2>
          <p className={`mt-1 ${DESCRIPTION}`}>{s.name}</p>
        </div>
        {readOnly && <span className="rounded-full bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-800">{tr("Organisation settings · View only")}</span>}
      </header>
      {data.error && <p role="alert" className={`${CARD} text-sm text-rose-700 dark:text-rose-300`}>{data.error}</p>}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Section title={tr("Organisation")} icon={Building2} sub={tr("The name staff and families see in their portals.")}>
            <form noValidate className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2 && name.trim() !== s.name) void apply({ name: name.trim() }, 'Organisation name saved.'); }}>
              <Field label={tr("Organisation name")}><input aria-label={tr("Organisation name")} disabled={readOnly} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={INPUT} dir="auto" /></Field>
              <button type="submit" disabled={readOnly || busy || name.trim().length < 2 || name.trim() === s.name} className={BTN}>{tr("Save name")}</button>
            </form>
          </Section>

          <Section title={tr("Access and sign-up")} icon={KeyRound} sub={tr("Choose who can register themselves.")}>
            <div className={DIVIDERS}>
              <Toggle id="tg-staff-signup" on={s.access.staffSelfRegistration} disabled={readOnly || busy} label={tr("Staff self-registration")} hint={tr("Staff can use the staff invite code to request an account. An administrator still needs to approve them.")} onChange={(v) => flip('access', 'staffSelfRegistration', v, 'Staff sign-up')} />
              <Toggle id="tg-family-signup" on={s.access.familySignup} disabled={readOnly || busy} label={tr("Family self-registration")} hint={tr("Parents can use a child’s family code to register or link that child. Administrators can still create parent logins from Portals.")} onChange={(v) => flip('access', 'familySignup', v, 'Family sign-up')} />
            </div>
            {s.staffCode !== null && (
              <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-[#38325E] dark:bg-[#252044]" data-testid="staff-code-box">
                <p className="text-sm font-semibold">{tr("Staff invite code")}</p>
                <p className={DESCRIPTION}>{tr("Share this code with eligible staff. Replacing it invalidates the old code for future sign-ups.")}</p>
                <div className="flex items-center gap-2"><code className="font-mono tracking-wider text-sm flex-1" data-testid="staff-code">{showCode ? s.staffCode : '••••••••'}</code>
                  <button type="button" className={BTN_GHOST} onClick={() => setShowCode(!showCode)}>{showCode ? tr('Hide') : tr('Show')}</button>
                  <button type="button" className="grid size-10 place-items-center rounded-xl text-indigo-700 hover:bg-indigo-100 dark:text-indigo-200" aria-label={tr("Copy staff code")} onClick={() => void copy(s.staffCode ?? '', 'Code copied.')}><Copy className="w-4 h-4 text-[#4F46E5]" /></button></div>
                <button type="button" disabled={readOnly || busy} className={BTN_GHOST} onClick={() => { if (window.confirm(tr('Replace the staff invite code? The old code stops working.'))) void run(() => api.rotateStaffCode(), tr('New staff invite code created.')).then((updated) => { if (updated) setShowCode(true); }); }}>{tr("Replace code")}</button>
              </div>
            )}
          </Section>

          <Section title={tr("Audit and permissions")} icon={ClipboardList} sub={tr("Review activity and understand what each role can access.")}>
            <div className={DIVIDERS}>
              {([['audit', 'Audit log', 'Review sign-ins and recorded account or record changes.'], ['roles', 'Roles and permissions', 'See what each role can view or change.']] as const).map(([key, label, hint]) => (
                <button key={key} type="button" onClick={() => onOpen(key)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-start hover:bg-indigo-50 dark:hover:bg-indigo-400/10">
                  <span><b className="block text-sm">{tr(label)}</b><span className={DESCRIPTION}>{tr(hint)}</span></span>
                  <ArrowUpRight className="size-4 shrink-0 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />
                </button>
              ))}
            </div>
          </Section>

          <Section title={tr("Billing")} icon={Wallet} sub={tr("Review staff seats and track invoices.")}>
            <button type="button" className={`${BTN_GHOST} inline-flex items-center gap-2`} onClick={onBilling}>{tr("Open Billing ")}<ArrowUpRight className="size-4" aria-hidden="true" /></button>
          </Section>
        </div>

        <div className="min-w-0 space-y-5">
          <Section title={tr("Care and family communication")} icon={HeartPulse} sub={tr("Set rules for new goals and parent messages.")}>
            <div className={DIVIDERS}>
              <Toggle id="tg-goal-approval" on={s.policy.requireGoalApproval} disabled={readOnly || busy} label={tr("New goals need supervisor approval")} hint={tr("When on, a supervisor reviews new goals before they are approved. When off, therapist-created goals are approved automatically.")} onChange={(v) => flip('policy', 'requireGoalApproval', v, 'Goal approval')} />
              <Toggle id="tg-parent-msg" on={s.policy.parentMessaging} disabled={readOnly || busy} label={tr("Parents can message the care team")} hint={tr("When off, parents can still read existing messages. Sending new messages is paused for parents.")} onChange={(v) => flip('policy', 'parentMessaging', v, 'Family messaging')} />
            </div>
          </Section>

          <Section title={tr("Supervision thresholds")} icon={SlidersHorizontal} sub={tr("Choose when the supervisor dashboard flags a therapist or goal for review.")}>
            <div className={DIVIDERS}>
              <NumberRow id="th-integrity" label={tr("Minimum treatment integrity")} hint={tr("Flags low scores when the therapist follows fewer than this percentage of scored treatment steps.")} unit="%" value={s.policy.integrityMin} min={0} max={100} disabled={readOnly || busy} onSave={(n) => void apply({ policy: { integrityMin: n } }, 'Integrity limit saved.')} />
              <NumberRow id="th-ioa" label={tr("Minimum observer agreement (IOA)")} hint={tr("Flags low scores when two observers agree on fewer than this percentage of scored items.")} unit="%" value={s.policy.ioaMin} min={0} max={100} disabled={readOnly || busy} onSave={(n) => void apply({ policy: { ioaMin: n } }, 'IOA limit saved.')} />
              <NumberRow id="th-obs-days" label={tr("Days between therapist observations")} hint={tr("Reminds supervisors to observe a therapist if the last observation is older than this.")} unit="days" value={s.policy.observationDays} min={1} max={365} disabled={readOnly || busy} onSave={(n) => void apply({ policy: { observationDays: n } }, 'Observation interval saved.')} />
              <NumberRow id="th-stalled" label={tr("Days without a session before a goal is stalled")} hint={tr("A goal can be marked stalled when this many days pass without a recorded session.")} unit="days" value={s.policy.stalledDays} min={1} max={365} disabled={readOnly || busy} onSave={(n) => void apply({ policy: { stalledDays: n } }, 'Stalled-goal limit saved.')} />
            </div>
          </Section>

          <Section title={tr("Display and language")} icon={Monitor} sub={tr("Change how the app looks in your current session.")}>
            <div className={DIVIDERS}>
              <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div><p className="flex items-center gap-2 text-sm font-semibold"><Globe className="size-4 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />{tr(" Language")}</p><p className={DESCRIPTION}>{tr("Current language: ")}{language === 'en' ? tr('English') : tr('Arabic')}</p></div>
                <button type="button" className={BTN_GHOST} onClick={toggleLanguage}>{language === 'en' ? 'العربية' : tr('English')}</button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div><p className="flex items-center gap-2 text-sm font-semibold"><Settings2 className="size-4 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />{tr(" Theme")}</p><p className={DESCRIPTION}>{darkMode ? tr('Dark theme') : tr('Light theme')}</p></div>
                <button type="button" className={BTN_GHOST} onClick={toggleDarkMode}>{tr("Use ")}{darkMode ? tr('light') : tr('dark')}{tr(" theme")}</button>
              </div>
            </div>
            {isServerMode && <p className={`${DESCRIPTION} [overflow-wrap:anywhere]`}>{tr("Server: ")}{getApiUrl()}</p>}
          </Section>

          <Section title={isServerMode ? tr('Account and session') : tr('Offline Demo')} icon={ShieldCheck} sub={isServerMode ? tr('Manage your own password and sign out from this device.') : tr('Reset the practice data stored on this device.')}>
            {isServerMode
              ? <>
                  <ChangePassword isAr={language === 'ar'} />
                  <button type="button" className={`${BTN_DANGER} inline-flex items-center gap-2`} onClick={logout}><LogOut className="size-4" aria-hidden="true" />{tr(" Sign out")}</button>
                </>
              : <button type="button" className={BTN_DANGER} onClick={() => { if (window.confirm(tr('Reset the Offline Demo to its original data and settings?'))) { resetDemoAdmin(); void data.refresh().then(() => { setOrgSettings(demoOrg()); notify(tr('Demo data reset.')); }); } }}>{tr("Reset demo data")}</button>}
          </Section>
        </div>
      </div>
    </div>
  );
};
