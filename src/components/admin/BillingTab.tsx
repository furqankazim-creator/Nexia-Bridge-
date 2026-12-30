import React, { useState } from 'react';
import { isArabicUi, tr } from '../../i18n/tr';
import { CalendarDays, Copy, Minus, Plus, Printer, Users } from 'lucide-react';
import { printHtml } from '../../utils/phoneBridge';
import { DEFAULT_GENERAL, type AdminCenter, type AdminInvoice, type InvoiceStatus, type OrgSettings } from '../../api/client';
import { isOverdue } from './workQueue';
import type { AdminData } from './useAdminData';
import { BTN, BTN_GHOST, BTN_DANGER, CARD, Chip, Empty, Field, INPUT, Pill, Sheet, SheetFooter, longDate, money, monthYear } from './adminUi';

interface Props { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; startOverdue?: boolean }
const TONE: Record<InvoiceStatus, 'grey' | 'amber' | 'green' | 'red'> = { draft: 'grey', issued: 'amber', paid: 'green', void: 'red' };

interface Ctx { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; setAdding: (v: boolean) => void; setOpen: (i: AdminInvoice | null) => void }

export const BillingTab: React.FC<Props> = ({ data, orgWide, myCenterId, notify, startOverdue }) => {
  const { invoices, totals, kids, centers, run, busy, loading, error } = data;
  const [filter, setFilter] = useState<'all' | 'overdue' | InvoiceStatus>(startOverdue ? 'overdue' : 'all');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<AdminInvoice | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const kidName = (id: string | null) => kids.find((k) => k.id === id)?.name;
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name;
  const list = invoices.filter((i) => filter === 'overdue' ? isOverdue(i) : filter === 'all' || i.status === filter);
  const text = (i: AdminInvoice) => [`${i.number} · ${i.description}`, kidName(i.childId) ? `Child: ${kidName(i.childId)}` : '', centerName(i.centerId) ? `Centre: ${centerName(i.centerId)}` : '', ...((i.vatPercent ?? 0) > 0 ? [`Subtotal: ${money(i.amount, i.currency)}`, `VAT ${i.vatPercent}%: ${money(i.vatAmount ?? 0, i.currency)}`] : []), `Total: ${money(i.total ?? i.amount, i.currency)}`, i.dueDate ? `Due: ${i.dueDate}` : '', `Status: ${i.status}`].filter(Boolean).map((line) => tr(line)).join('\n');



  const ctx = { data, orgWide, myCenterId, notify, setAdding, setOpen };
  return (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="font-heading text-2xl font-bold">{tr("Billing")}</h2><p className="text-sm text-[#6B6785]">{centers.some((c) => !c.archived) ? tr('Invoices by child and centre') : tr('Invoices by child or organisation')}</p></div>
        <button type="button" onClick={() => setAdding(true)} className={`${BTN} flex items-center gap-1`} data-testid="add-invoice"><Plus className="w-4 h-4" />{tr(" New")}</button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-4 items-start">
      {data.settings && (
        <div className={`${CARD} space-y-4`} data-testid="plan-card">
          <div className="flex items-start justify-between gap-2"><div><p className="text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">{tr("Subscription")}</p><b className="font-heading text-base block" data-testid="plan-name">{data.settings.plan.name}</b></div><Pill tone={data.settings.plan.status === 'active' ? 'green' : 'amber'}>{data.settings.plan.status === 'active' ? tr('Active plan') : tr('Paused')}</Pill></div>
          <div className="space-y-2 rounded-xl bg-indigo-50/70 p-3 dark:bg-indigo-400/10">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">{Math.max(0, data.settings.plan.seats - data.seatsUsed)}{tr(" seats available")}</span>
              <span className="text-xs text-[#6B6785] dark:text-indigo-200"><b dir="ltr" className="inline-block tabular-nums" data-testid="plan-seats">{data.seatsUsed} / {data.settings.plan.seats}</b>{tr(" used")}</span>
            </div>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-indigo-100 dark:bg-[#38325E]"><div className={`h-full ${data.seatsUsed >= data.settings.plan.seats ? 'bg-rose-500' : 'bg-[#4F46E5]'}`} style={{ width: `${Math.min(100, Math.round((data.seatsUsed / Math.max(1, data.settings.plan.seats)) * 100))}%` }} /></div>
          </div>
          <details className="group text-sm">
            <summary className="cursor-pointer font-semibold text-indigo-700 dark:text-indigo-200">{tr("What is a seat?")}</summary>
            <p className="mt-2 text-[#6B6785] dark:text-indigo-200">{tr("A seat is room for one active staff login. It lets you limit how many therapists, teachers, and supervisors can use the app. Parents, admins, inactive staff, and staff waiting for approval use no seats.")}</p>
          </details>
          <div className="flex items-start gap-2 text-xs text-[#6B6785] dark:text-indigo-200">
            <CalendarDays className="size-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
            <div><p>{data.settings.plan.billingCycle === 'annual' ? tr('Annual') : tr('Monthly')}{tr(" · billed ")}{monthYear(data.settings.plan.billedOn)}</p><p>{tr("Renewal date: ")}{longDate(data.settings.plan.renewalDate)}{tr(" · updated manually")}</p></div>
          </div>
          {data.canEditSettings && <button type="button" className={BTN_GHOST} onClick={() => setPlanOpen(true)} data-testid="edit-plan">{tr("Change plan and seats")}</button>}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2" data-testid="billing-totals">
        {([['Draft', totals.draft], ['Outstanding', totals.outstanding], ['Paid', totals.paid]] as const).map(([l, v]) => <div key={l} className={`${CARD} !p-3 text-center`}><b className="block text-sm font-heading tabular-nums" data-testid={`total-${l.toLowerCase()}`}>{money(v, data.settings?.general?.currency)}</b><span className="text-[10px] text-[#6B6785]">{tr(l)}</span></div>)}
      </div>
      </div>
      <div className="flex gap-2 flex-wrap">{(['all', 'overdue', 'draft', 'issued', 'paid', 'void'] as const).map((f) => <Chip key={f} on={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? tr('All') : f[0].toUpperCase() + f.slice(1)}</Chip>)}</div>
      {list.length === 0 && !loading && <Empty>{invoices.length ? tr('Nothing in this view.') : tr('No invoices yet. Create the first draft.')}</Empty>}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
      {list.map((i) => (
        <button key={i.id} type="button" onClick={() => setOpen(i)} className={`${CARD} w-full text-start flex items-center justify-between gap-3`} data-testid="invoice-card" data-status={i.status}>
          <span className="min-w-0"><b className="block text-sm truncate" dir="auto">{i.description}</b><span className="block text-xs text-[#6B6785] truncate">{i.number} · {kidName(i.childId) ?? centerName(i.centerId) ?? tr('Organisation')}{i.dueDate ? tr(` · due ${i.dueDate}`) : ''}</span></span>
          <span className="text-end shrink-0"><b className="block text-sm tabular-nums">{money(i.total ?? i.amount, i.currency)}</b><Pill tone={TONE[i.status]}>{i.status}</Pill></span>
        </button>
      ))}
      </div>
      <p className="text-[11px] text-[#6B6785]">{tr("Records and tracks invoices. It does not take payments; mark an invoice paid when the money arrives.")}</p>
      {planOpen && data.settings && <PlanSheet ctx={ctx} onClose={() => setPlanOpen(false)} />}
      {adding && <Sheet title={tr("New invoice")} onClose={() => setAdding(false)}><Form ctx={ctx}  /></Sheet>}
      {open && <InvoiceSheet ctx={ctx} i={open} />}
    </div>
  );
};

const Form: React.FC<{ ctx: Ctx; inv?: AdminInvoice }> = ({ ctx, inv }) => {
  const { data, orgWide, myCenterId, notify, setAdding, setOpen } = ctx;
  const { kids, centers, run, busy } = data;
  const kidName = (id: string | null) => kids.find((k) => k.id === id)?.name;
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name;
  const text = (i: AdminInvoice) => [`${i.number} · ${i.description}`, kidName(i.childId) ? `Child: ${kidName(i.childId)}` : '', centerName(i.centerId) ? `Centre: ${centerName(i.centerId)}` : '', ...((i.vatPercent ?? 0) > 0 ? [`Subtotal: ${money(i.amount, i.currency)}`, `VAT ${i.vatPercent}%: ${money(i.vatAmount ?? 0, i.currency)}`] : []), `Total: ${money(i.total ?? i.amount, i.currency)}`, i.dueDate ? `Due: ${i.dueDate}` : '', `Status: ${i.status}`].filter(Boolean).map((line) => tr(line)).join('\n');
  const [description, setDescription] = useState(inv?.description ?? '');
  const [amount, setAmount] = useState(inv ? String(inv.amount) : '');
  const [childId, setChildId] = useState(inv?.childId ?? '');
  const [centerId, setCenterId] = useState(inv?.centerId ?? myCenterId ?? '');
  const general = data.settings?.general;
  const cur = inv?.currency ?? general?.currency ?? 'SAR';
  const vat = inv ? inv.vatPercent ?? 0 : general?.vatPercent ?? 0;
  // A new invoice is due after the organisation's usual payment terms (Settings → General); 0 days leaves it open.
  const [dueDate, setDueDate] = useState(inv ? inv.dueDate ?? '' : general?.invoiceDueDays ? new Date(Date.now() + general.invoiceDueDays * 86_400_000).toISOString().slice(0, 10) : '');
  const [tried, setTried] = useState(false);
  const num = Number(amount);
  const err = description.trim().length < 2 ? 'Describe what the invoice is for.' : !(num > 0) ? 'Enter an amount above zero.' : '';
  const close = () => (inv ? setOpen(null) : setAdding(false));
  return (
    <form noValidate className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setTried(true); if (err) return;
      const ok = await run(() => (inv ? data.api.patchInvoice(inv.id, { description: description.trim(), amount: num, dueDate: dueDate || null }) : data.api.createInvoice({ description: description.trim(), amount: num, childId: childId || null, centerId: centerId || null, dueDate: dueDate || null })), inv ? tr('Invoice updated.') : tr('Invoice created.'));
      if (ok) close();
    }}>
      <Field label={tr("Description")}><input aria-label={tr("Description")} value={description} onChange={(e) => setDescription(e.target.value)} className={INPUT} dir="auto" placeholder={tr("e.g. Speech sessions, May")} /></Field>
      <Field label={tr(`Amount (${cur})`)}><input aria-label={tr("Amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} /></Field>
      {vat > 0 && <p className="-mt-1 text-xs text-[#6B6785] tabular-nums" data-testid="vat-preview">{tr(`VAT ${vat}% is added: total ${money(num > 0 ? Math.round((num + Math.round(num * vat) / 100) * 100) / 100 : 0, cur)}`)}</p>}
      {!inv && <Field label={tr("Child (optional)")}><select aria-label={tr("Child")} value={childId} onChange={(e) => setChildId(e.target.value)} className={INPUT}><option value="">{tr("Not for one child")}</option>{kids.filter((k) => !k.archived).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>}
      {!inv && !childId && orgWide && centers.some((c) => !c.archived) && <Field label={tr("Centre")}><select aria-label={tr("Centre")} value={centerId} onChange={(e) => setCenterId(e.target.value)} className={INPUT}><option value="">{tr("Whole organisation")}</option>{centers.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
      <Field label={tr("Due date (optional)")}><input aria-label={tr("Due date")} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={INPUT} /></Field>
      <SheetFooter error={tried ? err : ''}><button type="button" onClick={close} className={BTN_GHOST}>{tr("Cancel")}</button><button type="submit" disabled={busy} className={BTN}>{inv ? tr('Save draft') : tr('Create draft')}</button></SheetFooter>
    </form>
  );};

const InvoiceSheet: React.FC<{ ctx: Ctx; i: AdminInvoice }> = ({ ctx, i }) => {
  const { data, orgWide, myCenterId, notify, setAdding, setOpen } = ctx;
  const { kids, centers, run, busy } = data;
  const kidName = (id: string | null) => kids.find((k) => k.id === id)?.name;
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name;
  const text = (i: AdminInvoice) => [`${i.number} · ${i.description}`, kidName(i.childId) ? `Child: ${kidName(i.childId)}` : '', centerName(i.centerId) ? `Centre: ${centerName(i.centerId)}` : '', ...((i.vatPercent ?? 0) > 0 ? [`Subtotal: ${money(i.amount, i.currency)}`, `VAT ${i.vatPercent}%: ${money(i.vatAmount ?? 0, i.currency)}`] : []), `Total: ${money(i.total ?? i.amount, i.currency)}`, i.dueDate ? `Due: ${i.dueDate}` : '', `Status: ${i.status}`].filter(Boolean).map((line) => tr(line)).join('\n');
  const set = async (status: InvoiceStatus, ok: string) => { if (await run(() => data.api.patchInvoice(i.id, { status }), ok)) setOpen(null); };
  return (
    <Sheet title={i.number} onClose={() => setOpen(null)}>
      {i.status === 'draft' ? <Form ctx={ctx} inv={i} /> : (
        <div className="space-y-1 text-sm"><p className="font-bold" dir="auto">{i.description}</p><p className="text-xs text-[#6B6785]">{kidName(i.childId) ?? centerName(i.centerId) ?? tr('Organisation')}{i.dueDate ? tr(` · due ${i.dueDate}`) : ''}</p><p className="text-xl font-heading font-bold tabular-nums">{money(i.total ?? i.amount, i.currency)}</p>{(i.vatPercent ?? 0) > 0 && <p className="text-xs text-[#6B6785] tabular-nums">{tr(`Includes VAT ${i.vatPercent}%: ${money(i.vatAmount ?? 0, i.currency)}`)}</p>}<Pill tone={TONE[i.status]}>{i.status}</Pill></div>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {i.status === 'draft' && <button type="button" disabled={busy} className={BTN} onClick={() => void set('issued', `${i.number} issued.`)}>{tr("Issue")}</button>}
        {i.status === 'issued' && <button type="button" disabled={busy} className={BTN} onClick={() => void set('paid', `${i.number} marked paid.`)}>{tr("Mark paid")}</button>}
        {(i.status === 'draft' || i.status === 'issued') && <button type="button" disabled={busy} className={BTN_DANGER} onClick={() => { if (window.confirm(tr(`Void ${i.number}?`))) void set('void', `${i.number} voided.`); }}>{tr("Void")}</button>}
        <button type="button" className={`${BTN_GHOST} flex items-center gap-1`} onClick={async () => { try { await navigator.clipboard.writeText(text(i)); notify(tr('Invoice text copied.')); } catch { notify(tr('Copy is not available here.')); } }}><Copy className="w-3.5 h-3.5" />{tr(" Copy text")}</button>
        {data.settings && <button type="button" data-testid="print-invoice" className={`${BTN_GHOST} flex items-center gap-1`} onClick={() => { if (printHtml(invoiceHtml(i, data.settings!, kidName(i.childId) ?? centerName(i.centerId) ?? '', centers.find((c) => c.id === i.centerId)), i.number) === 'blocked') notify(tr('Your browser blocked the print window. Allow pop-ups, or copy the text instead.')); }}><Printer className="w-3.5 h-3.5" />{tr(" Print")}</button>}
      </div>
    </Sheet>
  );};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A printable invoice with the clinic's logo, contact details and tax number (Settings → General). */
export function invoiceHtml(i: AdminInvoice, s: OrgSettings, billTo: string, centre?: AdminCenter): string {
  const og = s.general ?? DEFAULT_GENERAL;
  // The invoice's centre speaks for itself where it has its own contact details.
  const g = { ...og, address: centre?.address || og.address, phone: centre?.contactPhone || og.phone, email: centre?.contactEmail || og.email };
  const ar = isArabicUi();
  const w = (en: string) => esc(tr(en));
  const m = (n: number) => esc(money(n, i.currency));
  const row = (label: string, value: string, strong = false) => `<tr${strong ? ' class="total"' : ''}><td>${label}</td><td class="num">${value}</td></tr>`;
  const vat = i.vatPercent ?? 0;
  const contact = [g.address, g.phone, g.email].filter(Boolean).map(esc).join(' · ');
  const issued = (i.issuedAt ?? i.createdAt ?? '').slice(0, 10);
  return `<!doctype html><html dir="${ar ? 'rtl' : 'ltr'}" lang="${ar ? 'ar' : 'en'}"><head><meta charset="utf-8"><title>${esc(i.number)}</title><style>
body{font-family:system-ui,Arial,sans-serif;margin:40px;color:#1F1B3A;line-height:1.5}header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;border-bottom:2px solid #4F46E5;padding-bottom:16px}
header img{max-height:72px;max-width:180px}h1{font-size:22px;margin:0}h2{font-size:28px;margin:0;color:#4F46E5}.muted{color:#6B6785;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:24px}
td{padding:10px 8px;border-bottom:1px solid #E8E2D9;font-size:14px}.num{text-align:end;white-space:nowrap}.total td{font-weight:700;font-size:16px;border-top:2px solid #1F1B3A}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;margin-top:20px;font-size:14px}
</style></head><body><header><div>${g.logo ? `<img src="${g.logo}" alt="">` : ''}<h1>${esc(s.name)}</h1>${centre ? `<p style="margin:2px 0"><b>${esc(centre.name)}</b></p>` : ''}${contact ? `<p class="muted">${contact}</p>` : ''}${g.taxNumber ? `<p class="muted">${w('Tax number')}: <span dir="ltr">${esc(g.taxNumber)}</span></p>` : ''}</div>
<div style="text-align:end"><h2>${vat > 0 ? w('Tax invoice') : w('Invoice')}</h2><p dir="ltr"><b>${esc(i.number)}</b></p></div></header>
<div class="meta">${billTo ? `<div><span class="muted">${w('Bill to')}</span><br><b>${esc(billTo)}</b></div>` : '<div></div>'}<div><span class="muted">${w('Date')}</span><br>${esc(issued)}${i.dueDate ? `<br><span class="muted">${w('Due date')}</span><br>${esc(i.dueDate)}` : ''}</div></div>
<table>${row(esc(i.description), m(i.amount))}${vat > 0 ? row(`${w('VAT')} ${vat}%`, m(i.vatAmount ?? 0)) : ''}${row(w('Total'), m(i.total ?? i.amount), true)}</table>
<p class="muted" style="margin-top:24px">${w(`Status: ${i.status}`)}</p></body></html>`;
}

const MAX_SEATS = 10_000;

function nextRenewal(value: string, cycle: 'annual' | 'monthly') {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return '';
  const [, year, month, day] = parts.map(Number);
  if (year < 1000 || month < 1 || month > 12 || day < 1) return '';
  const originalMonthEnd = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > originalMonthEnd) return '';
  const next = new Date(Date.UTC(year, month - 1 + (cycle === 'annual' ? 12 : 1), 1));
  if (next.getUTCFullYear() > 9999) return '';
  const monthEnd = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, monthEnd));
  return next.toISOString().slice(0, 10);
}

const PlanSheet: React.FC<{ ctx: Ctx; onClose: () => void }> = ({ ctx, onClose }) => {
  const { data } = ctx;
  const plan = data.settings!.plan;
  const [name, setName] = useState(plan.name);
  const [seats, setSeats] = useState(String(plan.seats));
  const [cycle, setCycle] = useState(plan.billingCycle);
  const [billedOn, setBilledOn] = useState(plan.billedOn);
  const [renewal, setRenewal] = useState(plan.renewalDate);
  const n = /^\d+$/.test(seats.trim()) ? Number(seats) : NaN;
  const minimum = Math.max(1, data.seatsUsed);
  const seatsValid = Number.isInteger(n) && n >= minimum && n <= MAX_SEATS;
  const available = seatsValid ? n - data.seatsUsed : null;
  const changed = name.trim() !== plan.name || n !== plan.seats || cycle !== plan.billingCycle || billedOn !== plan.billedOn || renewal !== plan.renewalDate;
  const err = name.trim().length < 2 ? 'Give the plan a name.'
    : !Number.isInteger(n) || n < 1 || n > MAX_SEATS ? 'Enter a whole number from 1 to 10,000.'
    : n < minimum ? `${data.seatsUsed} seats are in use. Keep at least ${minimum}, or deactivate staff to free seats first.`
    : !/^\d{4}-(0[1-9]|1[0-2])$/.test(billedOn) ? 'Choose the billed month.'
    : !/^\d{4}-\d{2}-\d{2}$/.test(renewal) ? 'Choose a renewal date.' : '';
  const newRenewal = nextRenewal(renewal, cycle);

  function stepSeats(change: number) {
    const base = Number.isInteger(n) ? n : plan.seats;
    setSeats(String(Math.max(minimum, Math.min(MAX_SEATS, base + change))));
  }

  return (
    <Sheet title={tr("Change plan and seats")} onClose={onClose}>
      <form noValidate className="space-y-5" onSubmit={async (event) => {
        event.preventDefault();
        if (err || !changed || data.busy) return;
        if (await data.run(() => data.api.patchSettings({ plan: { name: name.trim(), seats: n, billingCycle: cycle, billedOn, renewalDate: renewal } }), tr('Plan updated.'))) onClose();
      }}>
        <Field label={tr("Plan name")}><input aria-label={tr("Plan name")} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className={INPUT} /></Field>

        <fieldset className="space-y-3">
          <legend className="mb-2 flex items-center gap-2 font-heading text-sm font-semibold"><Users className="size-4 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />{tr(" Staff seats")}</legend>
          <p id="seat-summary" className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("One seat is room for one active staff login. Set the total number of staff logins your organisation can have active at the same time.")}</p>
          <div className="rounded-xl bg-indigo-50/70 p-3 dark:bg-indigo-400/10">
            <label htmlFor="total-seats" className="text-sm font-semibold">{tr("Total seat limit")}</label>
            <div className="mt-2 flex items-center gap-2">
              <button type="button" aria-label={tr("Decrease seats")} disabled={data.busy || n <= minimum} onClick={() => stepSeats(-1)} className={`${BTN_GHOST} grid size-11 shrink-0 place-items-center px-0`}><Minus className="size-4" aria-hidden="true" /></button>
              <input id="total-seats" aria-label={tr("Total seat limit")} aria-describedby="seat-summary seat-availability" aria-invalid={!seatsValid} inputMode="numeric" disabled={data.busy} value={seats} onChange={(event) => setSeats(event.target.value)} className={`${INPUT} max-w-28 text-center tabular-nums`} />
              <button type="button" aria-label={tr("Increase seats")} disabled={data.busy || n >= MAX_SEATS} onClick={() => stepSeats(1)} className={`${BTN_GHOST} grid size-11 shrink-0 place-items-center px-0`}><Plus className="size-4" aria-hidden="true" /></button>
            </div>
            <p id="seat-availability" aria-live="polite" className="mt-2 text-sm text-[#6B6785] dark:text-indigo-200">
              {data.seatsUsed}{tr(" in use")}{available !== null ? tr(` · ${available} available after saving`) : tr(` · minimum ${minimum}`)}
              {seatsValid && n !== plan.seats && tr(` · ${Math.abs(n - plan.seats)} ${n > plan.seats ? 'added' : 'removed'} from the current ${plan.seats}`)}
            </p>
          </div>
        </fieldset>

        <fieldset className="space-y-3 border-t border-[#E8E2D9] pt-3 dark:border-[#38325E]">
          <legend className="flex items-center gap-2 font-heading text-sm font-semibold"><CalendarDays className="size-4 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />{tr(" Billing and renewal")}</legend>
          <Field label={tr("Billing cycle")}><div className="flex gap-2"><Chip on={cycle === 'annual'} onClick={() => setCycle('annual')}>{tr("Annual")}</Chip><Chip on={cycle === 'monthly'} onClick={() => setCycle('monthly')}>{tr("Monthly")}</Chip></div></Field>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label={tr("Billed month")}><input aria-label={tr("Billed month")} type="month" value={billedOn} onChange={(event) => setBilledOn(event.target.value)} className={INPUT} /></Field>
            <Field label={tr("Renewal date")}><input aria-label={tr("Renewal date")} type="date" value={renewal} onChange={(event) => setRenewal(event.target.value)} className={INPUT} /></Field>
          </div>
          <button type="button" className={BTN_GHOST} disabled={!newRenewal || data.busy} onClick={() => setRenewal(newRenewal)}>{tr("Move renewal by one ")}{cycle === 'annual' ? tr('year') : tr('month')}</button>
          <p className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("Update these dates when you agree to renew. Saving updates your records. Any payment is handled separately.")}</p>
        </fieldset>
        <SheetFooter error={err}>
          <button type="button" onClick={onClose} className={BTN_GHOST}>{tr("Cancel")}</button>
          <button type="submit" disabled={data.busy || !!err || !changed} className={BTN}>{tr("Save plan")}</button>
        </SheetFooter>
      </form>
    </Sheet>
  );
};
