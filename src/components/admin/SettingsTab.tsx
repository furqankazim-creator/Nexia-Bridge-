import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { ArrowUpRight, BadgeDollarSign, Building2, Clock, ImagePlus, Receipt, Trash2, ClipboardList, Copy, Globe, HeartPulse, KeyRound, LogOut, Monitor, Settings2, ShieldCheck, SlidersHorizontal, Wallet, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CURRENCIES, DEFAULT_GENERAL, DEFAULT_HOURS, DEFAULT_SECURITY, getApiUrl, type OrgGeneral, type OrgHours, type OrgSecurity, type OrgSettings, type SettingsPatch } from '../../api/client';
import { demoOrg, resetDemoAdmin } from './demoAdmin';
import { ChangePassword } from '../common/ChangePassword';
import type { AdminData } from './useAdminData';
import { BTN, BTN_DANGER, BTN_GHOST, CARD, DAYS, Field, INPUT, TIME_ZONES } from './adminUi';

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

// An API server started before General settings existed accepts the change but drops it.
const STALE_SERVER = 'The server is running an older version and did not save this. Restart the server, then try again.';

const CURRENCY_NAME: Record<string, string> = { SAR: 'Saudi riyal', AED: 'UAE dirham', QAR: 'Qatari riyal', KWD: 'Kuwaiti dinar', BHD: 'Bahraini dinar', OMR: 'Omani rial', EGP: 'Egyptian pound', JOD: 'Jordanian dinar', PKR: 'Pakistani rupee', INR: 'Indian rupee', USD: 'US dollar', EUR: 'Euro', GBP: 'British pound' };

const TWO_STEP_LABEL = { off: 'Nobody', staff: 'Staff and administrators', all: 'Everyone, parents too' } as const;
const LOGO_MAX = 200_000;

/** A logo small enough to keep in the settings: at most 320 px on its longest side, transparency kept. */
async function shrinkLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPG or WebP image.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('That image could not be opened.')); i.src = url; });
    for (const side of [320, 240, 160]) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const type of ['image/webp', 'image/png']) {
        const data = canvas.toDataURL(type, 0.85);
        if (data.startsWith(`data:${type}`) && data.length <= LOGO_MAX) return data;
      }
    }
    throw new Error('That image is too large. Try a smaller logo.');
  } finally { URL.revokeObjectURL(url); }
}

/** Logo, address, phone and email: what families and printed papers show about the clinic. */
const ClinicDetails: React.FC<{ g: OrgGeneral; disabled: boolean; onSave: (p: Partial<OrgGeneral>, ok: string) => void; notify: (m: string) => void }> = ({ g, disabled, onSave, notify }) => {
  const [phone, setPhone] = useState(g.phone);
  const [email, setEmail] = useState(g.email);
  const [address, setAddress] = useState(g.address);
  const [seen, setSeen] = useState(g);
  if (seen !== g) { setSeen(g); setPhone(g.phone); setEmail(g.email); setAddress(g.address); }
  const badPhone = !/^[+\d\s()-]*$/.test(phone);
  const badEmail = email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const same = phone.trim() === g.phone && email.trim() === g.email && address.trim() === g.address;
  const pick = async (file?: File) => { if (!file) return; try { onSave({ logo: await shrinkLogo(file) }, 'Logo saved.'); } catch (e) { notify(tr(e instanceof Error ? e.message : 'That image could not be opened.')); } };
  return (
    <div className={DIVIDERS}>
      <div className="flex flex-wrap items-center gap-4 py-3.5">
        <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-[#D5CDEA] bg-white dark:border-[#38325E] dark:bg-[#1A1633]">
          {g.logo ? <img src={g.logo} alt={tr('Clinic logo')} data-testid="logo-preview" className="max-h-full max-w-full object-contain" /> : <ImagePlus className="size-7 text-[#9B95B8]" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-semibold">{tr("Clinic logo")}</p>
          <p className={DESCRIPTION}>{tr("Shown at the top of the app, on reports and on printed invoices. PNG, JPG or WebP.")}</p>
          <div className="flex flex-wrap gap-2">
            <label className={`${BTN_GHOST} inline-flex cursor-pointer items-center gap-2 ${disabled ? 'pointer-events-none opacity-60' : ''}`}><ImagePlus className="size-4" aria-hidden="true" />{g.logo ? tr('Change logo') : tr('Upload logo')}<input type="file" accept="image/png,image/jpeg,image/webp" data-testid="logo-input" disabled={disabled} className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
            {g.logo && <button type="button" disabled={disabled} className={`${BTN_GHOST} inline-flex items-center gap-2`} onClick={() => onSave({ logo: '' }, 'Logo removed.')}><Trash2 className="size-4" aria-hidden="true" />{tr("Remove")}</button>}
          </div>
        </div>
      </div>
      <form noValidate className="space-y-2 py-3.5" onSubmit={(e) => { e.preventDefault(); if (!badPhone && !badEmail && !same) onSave({ phone: phone.trim(), email: email.trim(), address: address.trim() }, 'Clinic contact saved.'); }}>
        <p className="text-sm font-semibold">{tr("Clinic contact for families")}</p>
        <p className={DESCRIPTION}>{tr("Parents see this next to their appointments and invoices. Leave empty to hide it.")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={tr("Phone")}><input aria-label={tr("Phone")} data-testid="set-phone" type="tel" dir="ltr" disabled={disabled} value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} className={INPUT} placeholder="+966 11 000 0000" /></Field>
          <Field label={tr("Email")}><input aria-label={tr("Email")} data-testid="set-email" type="email" dir="ltr" disabled={disabled} value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} className={INPUT} placeholder="reception@clinic.com" /></Field>
        </div>
        <Field label={tr("Address")}><input aria-label={tr("Address")} data-testid="set-address" dir="auto" disabled={disabled} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} className={INPUT} placeholder={tr("Street, district, city")} /></Field>
        {(badPhone || badEmail) && <p role="alert" className="text-[11px] text-rose-700">{badPhone ? tr('Use only numbers, spaces and + ( ) - in the phone.') : tr('Check the email address.')}</p>}
        <button type="submit" disabled={disabled || badPhone || badEmail || same} className={BTN}>{tr("Save contact")}</button>
      </form>
    </div>
  );
};

/** VAT, tax number and invoice numbering. Saved together so an invoice never mixes old and new values. */
const TaxForm: React.FC<{ g: OrgGeneral; disabled: boolean; onSave: (p: Partial<OrgGeneral>) => void }> = ({ g, disabled, onSave }) => {
  const [vat, setVat] = useState(String(g.vatPercent));
  const [taxNumber, setTaxNumber] = useState(g.taxNumber);
  const [prefix, setPrefix] = useState(g.invoicePrefix);
  const [seen, setSeen] = useState(g);
  if (seen !== g) { setSeen(g); setVat(String(g.vatPercent)); setTaxNumber(g.taxNumber); setPrefix(g.invoicePrefix); }
  const n = Number(vat);
  const badVat = vat.trim() === '' || !(n >= 0 && n <= 30) || Math.round(n * 100) !== n * 100;
  const badTax = !/^[A-Za-z0-9 -]*$/.test(taxNumber);
  const badPrefix = !/^[A-Z0-9]{1,6}-?$/.test(prefix);
  const same = n === g.vatPercent && taxNumber.trim() === g.taxNumber && prefix === g.invoicePrefix;
  const err = badVat ? tr('VAT must be a number from 0 to 30.') : badPrefix ? tr('Use 1–6 capital letters or numbers, optionally ending with -.') : badTax ? tr('Use only letters, numbers, spaces and - in the tax number.') : '';
  return (
    <form noValidate className="space-y-2 py-3.5" onSubmit={(e) => { e.preventDefault(); if (!err && !same) onSave({ vatPercent: n, taxNumber: taxNumber.trim(), invoicePrefix: prefix }); }}>
      <p className={DESCRIPTION}>{tr("Applies to new invoices. Invoices already made keep their VAT and number.")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={tr("VAT %")}><input aria-label={tr("VAT %")} data-testid="set-vat" inputMode="decimal" dir="ltr" disabled={disabled} value={vat} onChange={(e) => setVat(e.target.value)} className={INPUT} /></Field>
        <Field label={tr("Tax number")}><input aria-label={tr("Tax number")} data-testid="set-taxno" dir="ltr" disabled={disabled} value={taxNumber} maxLength={30} onChange={(e) => setTaxNumber(e.target.value)} className={INPUT} placeholder="300000000000003" /></Field>
        <Field label={tr("Invoice number starts with")}><input aria-label={tr("Invoice number starts with")} data-testid="set-prefix" dir="ltr" disabled={disabled} value={prefix} maxLength={7} onChange={(e) => setPrefix(e.target.value.toUpperCase())} className={INPUT} /></Field>
      </div>
      <p className="text-[11px] text-[#6B6785] dark:text-indigo-200" dir="ltr">{tr("Next invoice looks like: ")}{badPrefix ? '—' : `${prefix}0001`}</p>
      {err && <p role="alert" className="text-[11px] text-rose-700">{err}</p>}
      <button type="submit" disabled={disabled || !!err || same} className={BTN}>{tr("Save tax settings")}</button>
    </form>
  );
};

/** Opening days and times. When switched on, the server refuses appointments outside them. */
const HoursForm: React.FC<{ h: OrgHours; timeZone: string; disabled: boolean; onSave: (p: Partial<OrgHours>, ok: string) => void }> = ({ h, timeZone, disabled, onSave }) => {
  const [days, setDays] = useState(h.days);
  const [start, setStart] = useState(h.start);
  const [end, setEnd] = useState(h.end);
  const [seen, setSeen] = useState(h);
  if (seen !== h) { setSeen(h); setDays(h.days); setStart(h.start); setEnd(h.end); }
  const bad = !days.length ? tr('Choose at least one day.') : end <= start ? tr('Closing time must be after opening time.') : '';
  const same = start === h.start && end === h.end && [...days].sort().join() === [...h.days].sort().join();
  return (
    <div className={DIVIDERS}>
      <Toggle id="tg-hours" on={h.on} disabled={disabled} label={tr("Only book inside opening hours")} hint={tr("When on, appointments on closed days or outside these times are refused.")} onChange={(v) => onSave({ on: v }, v ? 'Opening hours on.' : 'Opening hours off.')} />
      <form noValidate className="space-y-3 py-3.5" onSubmit={(e) => { e.preventDefault(); if (!bad && !same) onSave({ days, start, end }, 'Opening hours saved.'); }}>
        <fieldset>
          <legend className="text-sm font-semibold">{tr("Open days")}</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => { const on = days.includes(i); return (
              <button key={d} type="button" aria-pressed={on} data-testid={`day-${i}`} disabled={disabled} onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i].sort())} className={`min-h-10 min-w-12 rounded-xl border px-3 text-sm font-semibold transition ${on ? 'border-[#4F46E5] bg-[#4F46E5] text-white' : 'border-[#E8E2D9] bg-white text-[#6B6785] dark:border-[#38325E] dark:bg-[#1A1633] dark:text-indigo-200'}`}>{tr(d)}</button>
            ); })}
          </div>
        </fieldset>
        <div className="grid max-w-sm grid-cols-2 gap-2">
          <Field label={tr("Opens")}><input aria-label={tr("Opens")} data-testid="set-open" type="time" disabled={disabled} value={start} onChange={(e) => setStart(e.target.value)} className={INPUT} /></Field>
          <Field label={tr("Closes")}><input aria-label={tr("Closes")} data-testid="set-close" type="time" disabled={disabled} value={end} onChange={(e) => setEnd(e.target.value)} className={INPUT} /></Field>
        </div>
        <p className={DESCRIPTION}>{tr("Times are in the clinic’s time zone: ")}<span dir="ltr">{timeZone}</span></p>
        {bad && <p role="alert" className="text-[11px] text-rose-700">{bad}</p>}
        <button type="submit" disabled={disabled || !!bad || same} className={BTN}>{tr("Save opening hours")}</button>
      </form>
    </div>
  );
};

const Choice: React.FC<{ id: string; label: string; hint: string; value: string; disabled?: boolean; options: [string, string][]; onChange: (v: string) => void }> = ({ id, label, hint, value, disabled, options, onChange }) => (
  <div className="space-y-1.5 py-3.5">
    <label className="text-sm font-semibold block" htmlFor={id}>{label}</label>
    <p id={`${id}-hint`} className={DESCRIPTION}>{hint}</p>
    <select id={id} data-testid={id} aria-describedby={`${id}-hint`} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} mt-2 sm:!w-72`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  </div>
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
    const done = await run(() => api.patchSettings(patch).then((r) => { if (patch.general && !r.settings.general) throw new Error(STALE_SERVER); const g = r.settings.general ?? DEFAULT_GENERAL; const h = r.settings.hours ?? DEFAULT_HOURS; setOrgSettings({ currency: g.currency, appointmentMinutes: g.appointmentMinutes, contactPhone: g.phone, contactEmail: g.email, contactAddress: g.address, timeZone: g.timeZone, defaultLanguage: g.defaultLanguage, logo: g.logo, hours: h.on ? { days: h.days, start: h.start, end: h.end } : null, name: r.settings.name, requireGoalApproval: r.settings.policy.requireGoalApproval, parentMessaging: r.settings.policy.parentMessaging, integrityMin: r.settings.policy.integrityMin, ioaMin: r.settings.policy.ioaMin, observationDays: r.settings.policy.observationDays, stalledDays: r.settings.policy.stalledDays }); return r; }), ok);
    return done;
  };
  const flip = (group: 'access' | 'policy', key: string, v: boolean, label: string) => void apply({ [group]: { [key]: v } } as SettingsPatch, `${label} ${v ? 'on' : 'off'}.`);
  const copy = async (text: string, msg: string) => { try { await navigator.clipboard.writeText(text); notify(msg); } catch { notify(tr('Copy is not available here.')); } };
  const s: OrgSettings = settings;
  const g: OrgGeneral = s.general ?? DEFAULT_GENERAL;
  const sec: OrgSecurity = s.security ?? DEFAULT_SECURITY;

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
      {isServerMode && !settings.general && <p role="alert" data-testid="stale-server" className={`${CARD} text-sm text-amber-800 dark:text-amber-200`}>{tr(STALE_SERVER)}</p>}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Section title={tr("Organisation")} icon={Building2} sub={tr("The name staff and families see in their portals.")}>
            <form noValidate className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2 && name.trim() !== s.name) void apply({ name: name.trim() }, 'Organisation name saved.'); }}>
              <Field label={tr("Organisation name")}><input aria-label={tr("Organisation name")} disabled={readOnly} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={INPUT} dir="auto" /></Field>
              <button type="submit" disabled={readOnly || busy || name.trim().length < 2 || name.trim() === s.name} className={BTN}>{tr("Save name")}</button>
            </form>
          </Section>

          <Section title={tr("General")} icon={BadgeDollarSign} sub={tr("Everyday settings for money, language, time and appointments.")}>
            <div className={DIVIDERS}>
              <Choice id="set-currency" label={tr("Currency")} hint={tr("Used for new invoices and billing totals. Invoices already made keep their own currency.")} value={g.currency} disabled={readOnly || busy} options={CURRENCIES.map((c) => [c, `${c} · ${tr(CURRENCY_NAME[c])}`])} onChange={(v) => void apply({ general: { currency: v } }, tr(`Currency set to ${v}.`))} />
              <Choice id="set-language" label={tr("Default language")} hint={tr("The language the app opens in on a new device. Each person can still switch.")} value={g.defaultLanguage} disabled={readOnly || busy} options={[['en', tr('English')], ['ar', 'العربية']]} onChange={(v) => void apply({ general: { defaultLanguage: v as 'en' | 'ar' } }, 'Default language saved.')} />
              <Choice id="set-timezone" label={tr("Clinic time zone")} hint={tr("Used for opening hours, appointment times in alerts, and quiet hours of people who have not chosen their own.")} value={g.timeZone} disabled={readOnly || busy} options={(TIME_ZONES.includes(g.timeZone) ? TIME_ZONES : [g.timeZone, ...TIME_ZONES]).map((z) => [z, z.replace(/_/g, ' ')])} onChange={(v) => void apply({ general: { timeZone: v } }, 'Time zone saved.')} />
              <NumberRow id="set-appt-min" label={tr("Usual session length")} hint={tr("A new appointment without an end time lasts this long.")} unit="minutes" value={g.appointmentMinutes} min={10} max={240} disabled={readOnly || busy} onSave={(n) => void apply({ general: { appointmentMinutes: n } }, 'Session length saved.')} />
              <NumberRow id="set-reminder" label={tr("Send appointment reminders")} hint={tr("Families and the therapist get a reminder this many hours before the appointment.")} unit="hours before" value={g.reminderHours} min={1} max={72} disabled={readOnly || busy} onSave={(n) => void apply({ general: { reminderHours: n } }, 'Reminder time saved.')} />
            </div>
          </Section>

          <Section title={tr("Clinic details")} icon={Building2} sub={tr("Logo and contact details for families, reports and invoices.")}>
            <ClinicDetails g={g} disabled={readOnly || busy} notify={notify} onSave={(p, ok) => void apply({ general: p }, ok)} />
          </Section>
          <Section title={tr("Access and sign-up")} icon={KeyRound} sub={tr("Choose who can register themselves.")}>
            <div className={DIVIDERS}>
              <Toggle id="tg-staff-signup" on={s.access.staffSelfRegistration} disabled={readOnly || busy} label={tr("Staff self-registration")} hint={tr("Staff can use the staff invite code to request an account. An administrator still needs to approve them.")} onChange={(v) => flip('access', 'staffSelfRegistration', v, 'Staff sign-up')} />
              <Toggle id="tg-family-signup" on={s.access.familySignup} disabled={readOnly || busy} label={tr("Family self-registration")} hint={tr("Parents can use a child’s family code to register or link that child. Administrators can still create parent logins from Portals.")} onChange={(v) => flip('access', 'familySignup', v, 'Family sign-up')} />
            </div>
            <div className={DIVIDERS}>
              <Choice id="set-verify" label={tr("Confirm email for new accounts")} hint={data.emailReady ? tr("New accounts must enter a code sent to their email before they can sign in.") : tr("Needs email sending on the server (SMTP). Ask whoever runs your server to set it up.")} value={sec.emailVerification === null ? 'default' : sec.emailVerification ? 'on' : 'off'} disabled={readOnly || busy || !data.emailReady} options={[['default', `${tr('Server default')} (${data.securityDefaults.emailVerification ? tr('On') : tr('Off')})`], ['on', tr('On')], ['off', tr('Off')]]} onChange={(v) => void apply({ security: { emailVerification: v === 'default' ? null : v === 'on' } }, 'Sign-in security saved.')} />
              <Choice id="set-twostep" label={tr("Sign-in code by email")} hint={data.emailReady ? tr("After the password, these people also enter a code sent to their email.") : tr("Needs email sending on the server (SMTP). Ask whoever runs your server to set it up.")} value={sec.twoStep ?? 'default'} disabled={readOnly || busy || !data.emailReady} options={[['default', `${tr('Server default')} (${tr(TWO_STEP_LABEL[data.securityDefaults.twoStep])})`], ['off', tr(TWO_STEP_LABEL.off)], ['staff', tr(TWO_STEP_LABEL.staff)], ['all', tr(TWO_STEP_LABEL.all)]]} onChange={(v) => void apply({ security: { twoStep: v === 'default' ? null : v as 'off' | 'staff' | 'all' } }, 'Sign-in security saved.')} />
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
          <Section title={tr("Invoices and tax")} icon={Receipt} sub={tr("Payment terms, VAT and invoice numbers.")}>
            <div className={DIVIDERS}>
              <NumberRow id="set-due-days" label={tr("Invoice payment terms")} hint={tr("A new invoice is due this many days after it is made. Use 0 for no due date.")} unit="days" value={g.invoiceDueDays} min={0} max={120} disabled={readOnly || busy} onSave={(n) => void apply({ general: { invoiceDueDays: n } }, 'Payment terms saved.')} />
              <TaxForm g={g} disabled={readOnly || busy} onSave={(p) => void apply({ general: p }, 'Tax settings saved.')} />
            </div>
          </Section>

          <Section title={tr("Opening hours")} icon={Clock} sub={tr("Days and times the clinic takes appointments.")}>
            <HoursForm h={s.hours ?? DEFAULT_HOURS} timeZone={g.timeZone} disabled={readOnly || busy} onSave={(p, ok) => void apply({ hours: p }, ok)} />
          </Section>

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
