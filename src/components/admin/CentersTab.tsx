import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { ArrowUpRight, Building2, MapPin, Plus, UserRound } from 'lucide-react';
import { type AdminCenter, type CenterType } from '../../api/client';
import type { AdminData } from './useAdminData';
import { AccountStatus, BTN, BTN_GHOST, BTN_DANGER, CARD, CENTER_TYPE_LABEL, Empty, Field, INPUT, Pill, Sheet, SheetFooter } from './adminUi';

type CentreRole = 'admin' | 'supervisor';
interface Props { data: AdminData; orgWide: boolean; startAdding?: boolean; onAddPerson: (group: CentreRole, centerId: string) => void; onOpenPerson: (group: CentreRole, userId: string) => void }

const ICON = 'size-4 shrink-0 text-indigo-600 dark:text-indigo-300';

export const CentersTab: React.FC<Props> = ({ data, orgWide, startAdding, onAddPerson, onOpenPerson }) => {
  const { users, kids, centers, loading, error } = data;
  const [adding, setAdding] = useState(orgWide && !!startAdding);
  const [editing, setEditing] = useState<AdminCenter | null>(null);
  const counts = (id: string) => ({
    staff: users.filter((u) => u.centerId === id && u.role !== 'admin' && !u.disabled && !u.pending).length,
    admins: users.filter((u) => u.centerId === id && u.role === 'admin').length,
    supervisors: users.filter((u) => u.centerId === id && u.role === 'supervisor' && !u.disabled && !u.pending).length,
    kids: kids.filter((k) => k.centerId === id && !k.archived).length,
  });

  return (
    <div className="space-y-6 pb-28 md:pb-12 animate-in fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-3xl font-bold tracking-tight">{tr("Centers")}</h2>
          <p className="mt-1 text-sm text-[#6B6785] dark:text-indigo-200">{tr("Locations, care teams and centre contacts")}</p>
        </div>
        {orgWide && <button type="button" onClick={() => setAdding(true)} className={`${BTN} inline-flex items-center gap-2`} data-testid="add-center"><Plus className="size-4" aria-hidden="true" />{tr(" Add centre")}</button>}
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
      {!orgWide && <p className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("You have access to your assigned centre.")}</p>}
      {centers.length === 0 && !loading && <Empty>{tr("No centres yet. Centres are optional: without them, everyone belongs to your organisation. Add one when you need to keep locations separate.")}</Empty>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {centers.map((c) => {
          const n = counts(c.id);
          const location = [c.address, c.city].filter(Boolean).join(', ');
          const contact = c.contactName || c.contactEmail || c.contactPhone;
          return (
            <button key={c.id} type="button" onClick={() => setEditing(c)} className={`${CARD} flex min-w-0 flex-col gap-4 text-start transition hover:border-indigo-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500`} data-testid="center-card">
              <span className="flex items-center gap-2">
                <Building2 className="size-10 rounded-xl bg-indigo-50 p-2.5 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200" aria-hidden="true" />
                <Pill tone="indigo">{tr(CENTER_TYPE_LABEL[c.type])}</Pill>
                {c.archived && <Pill>{tr("Archived")}</Pill>}
                <ArrowUpRight className={`${ICON} ms-auto`} aria-hidden="true" />
              </span>
              <span className="font-heading text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{c.name}</span>
              <span className="space-y-2 text-sm text-[#6B6785] dark:text-indigo-200">
                <span className="flex items-start gap-2"><MapPin className={ICON} aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{location || tr('Location to be added')}</span></span>
                <span className="flex items-start gap-2"><UserRound className={ICON} aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{contact ? tr(`${contact} · Centre manager`) : tr('Manager to be added')}</span></span>
              </span>
              <span className="mt-auto w-full border-t border-[#E8E2D9] pt-3 text-xs font-medium text-[#6B6785] dark:border-[#38325E] dark:text-indigo-200" data-testid="center-counts">
                {n.staff}{tr(" staff · ")}{n.kids} {n.kids === 1 ? tr('child') : tr('children')} · {n.admins} {n.admins === 1 ? tr('admin') : tr('admins')} · {n.supervisors} {n.supervisors === 1 ? tr('supervisor') : tr('supervisors')}
              </span>
            </button>
          );
        })}
      </div>
      {adding && <CenterForm data={data} onClose={() => setAdding(false)} />}
      {editing && <CenterForm data={data} center={editing} readOnly={!orgWide} onClose={() => setEditing(null)} team={<CentreTeam data={data} center={editing} orgWide={orgWide} onAddPerson={onAddPerson} onOpenPerson={onOpenPerson} />} />}
    </div>
  );
};

/** Who runs this centre: its Centre Admins and Supervisors. */
function CentreTeam({ data, center, orgWide, onAddPerson, onOpenPerson }: { data: AdminData; center: AdminCenter; orgWide: boolean } & Pick<Props, 'onAddPerson' | 'onOpenPerson'>) {
  const groups = [['admin', 'Centre Admin', 'Centre Admins'], ['supervisor', 'Supervisor', 'Supervisors']] as const;
  return (
    <section className="space-y-3 rounded-2xl border border-[#E8E2D9] p-4 dark:border-[#38325E]" data-testid="centre-team">
      {groups.map(([role, one, many]) => {
        const people = data.users.filter((u) => u.centerId === center.id && u.role === role);
        const canAdd = !center.archived && (role === 'supervisor' || orgWide);
        return (
          <div key={role} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h5 className="font-heading text-sm font-semibold">{tr(many)}</h5>
              {canAdd && <button type="button" className={`${BTN_GHOST} inline-flex items-center gap-1`} onClick={() => onAddPerson(role, center.id)}><Plus className="size-4" aria-hidden="true" /> {tr(`Add ${one}`)}</button>}
            </div>
            {people.length === 0 && <p className="text-xs text-[#6B6785] dark:text-indigo-200">{tr(`No ${one} yet.`)}</p>}
            {people.map((u) => (
              <button key={u.id} type="button" disabled={role === 'admin' && !orgWide} onClick={() => onOpenPerson(role, u.id)} className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#FAF6F0] p-3 text-start dark:bg-[#252044]">
                <span className="min-w-0"><b className="block truncate text-sm">{u.name}</b><span className="block truncate text-xs text-[#6B6785] dark:text-indigo-200">{u.email}</span></span>
                <AccountStatus user={u} />
              </button>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function CenterForm({ data, center, readOnly = false, onClose, team }: { data: AdminData; center?: AdminCenter; readOnly?: boolean; onClose: () => void; team?: React.ReactNode }) {
  const { run, busy } = data;
  const [details, setDetails] = useState({
    name: center?.name ?? '',
    type: center?.type ?? 'clinic' as CenterType,
    city: center?.city ?? '',
    address: center?.address ?? '',
    contactRole: 'manager' as const,
    contactName: center?.contactName ?? '',
    contactEmail: center?.contactEmail ?? '',
    contactPhone: center?.contactPhone ?? '',
  });
  const [tried, setTried] = useState(false);
  const email = details.contactEmail.trim();
  const error = details.name.trim().length < 2 ? 'Give the centre a name.'
    : email && !/^\S+@[^@\s]+\.\S+$/.test(email) ? 'Enter a valid manager email.' : '';
  const update = <K extends keyof typeof details>(key: K, value: typeof details[K]) => {
    setDetails((previous) => ({ ...previous, [key]: value }));
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    setTried(true);
    if (error) return;
    const body = {
      ...details, name: details.name.trim(), city: details.city.trim(), address: details.address.trim(),
      contactName: details.contactName.trim(), contactEmail: email, contactPhone: details.contactPhone.trim(),
    };
    const ok = await run(
      () => center ? data.api.patchCenter(center.id, body) : data.api.createCenter(body),
      center ? tr('Centre updated.') : tr(`${body.name} created.`),
    );
    if (ok) onClose();
  }

  return (
    <Sheet title={center ? center.name : tr('Create a centre')} onClose={onClose}>
      {team}
      <form noValidate className="space-y-5" onSubmit={save}>
        <fieldset disabled={readOnly} className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-3 flex items-center gap-2 font-heading text-sm font-semibold"><Building2 className={ICON} aria-hidden="true" />{tr(" Centre details")}</legend>
          <Field label={tr("Centre name")}><input value={details.name} onChange={(e) => update('name', e.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>
          <Field label={tr("Type")}><select aria-label={tr("Centre type")} value={details.type} onChange={(e) => update('type', e.target.value as CenterType)} className={INPUT}>{(Object.keys(CENTER_TYPE_LABEL) as CenterType[]).map((type) => <option key={type} value={type}>{tr(CENTER_TYPE_LABEL[type])}</option>)}</select></Field>
        </fieldset>
        <fieldset disabled={readOnly} className="space-y-3">
          <legend className="mb-3 flex items-center gap-2 font-heading text-sm font-semibold"><MapPin className={ICON} aria-hidden="true" />{tr(" Location ")}<span className="text-xs font-normal text-[#6B6785] dark:text-indigo-200">{tr("Optional")}</span></legend>
          <Field label={tr("City or area")}><input value={details.city} onChange={(e) => update('city', e.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>
          <Field label={tr("Street address")}><textarea value={details.address} onChange={(e) => update('address', e.target.value)} maxLength={240} rows={2} className={INPUT} dir="auto" /></Field>
        </fieldset>
        <fieldset disabled={readOnly} className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-3 flex items-center gap-2 font-heading text-sm font-semibold"><UserRound className={ICON} aria-hidden="true" />{tr(" Centre manager ")}<span className="text-xs font-normal text-[#6B6785] dark:text-indigo-200">{tr("Optional")}</span></legend>
          <Field label={tr("Manager name")}><input value={details.contactName} onChange={(e) => update('contactName', e.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>
          <Field label={tr("Manager email")}><input type="email" value={details.contactEmail} onChange={(e) => update('contactEmail', e.target.value)} maxLength={160} className={INPUT} /></Field>
          <Field label={tr("Manager phone")}><input type="tel" value={details.contactPhone} onChange={(e) => update('contactPhone', e.target.value)} maxLength={40} className={INPUT} /></Field>
        </fieldset>
        {!readOnly && <p className="text-xs text-[#6B6785] dark:text-indigo-200">{tr("These are contact details only. ")}{center ? tr('To give the manager a login, use Add Centre Admin above.') : tr('After creating the centre, open it to add its Centre Admin and Supervisor.')}</p>}
        <SheetFooter error={tried ? error : ''}>
          <button type="button" onClick={onClose} className={BTN_GHOST}>{readOnly ? tr('Close') : tr('Cancel')}</button>
          {center && !readOnly && <button type="button" disabled={busy} className={center.archived ? BTN_GHOST : BTN_DANGER} onClick={async () => {
            if (await run(() => data.api.patchCenter(center.id, { archived: !center.archived }), center.archived ? tr('Centre restored.') : tr('Centre archived.'))) onClose();
          }}>{center.archived ? tr('Restore') : tr('Archive')}</button>}
          {!readOnly && <button type="submit" disabled={busy} className={BTN}>{center ? tr('Save changes') : tr('Create centre')}</button>}
        </SheetFooter>
      </form>
    </Sheet>
  );
}
