import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { ArrowUpRight, Copy, Plus, Users } from 'lucide-react';
import { type AdminChild, type ChildProfile } from '../../api/client';
import { CASE_FILTER_LABELS, isTherapist, matchesCaseFilter, type CaseFilter } from './workQueue';
import type { AdminData } from './useAdminData';
import { BTN, BTN_GHOST, BTN_DANGER, CARD, Chip, Empty, Field, INPUT, Pill, roleName, Sheet, SheetFooter, eventTitle, friendlyTime } from './adminUi';

interface Props { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; filter: CaseFilter; onFilterChange: (filter: CaseFilter) => void; adding: boolean; onAddingChange: (adding: boolean) => void; onAddParent: (childId: string) => void }

interface Ctx { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; onAddParent: (childId: string) => void; setOpen: (k: AdminChild | null) => void }

export const CasesTab: React.FC<Props> = ({ data, orgWide, myCenterId, notify, filter, onFilterChange, adding, onAddingChange, onAddParent }) => {
  const { users, kids, centers, run, busy, loading, error } = data;
  const [showArchived, setShowArchived] = useState(false);
  const [openTeam, setOpenTeam] = useState(false);
  const [open, setOpen] = useState<AdminChild | null>(null);
  const hasCentres = centers.some((c) => !c.archived);
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name ?? 'No centre';
  const teamOf = (k: AdminChild) => users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.childIds.includes(k.id));
  const parentsOf = (k: AdminChild) => users.filter((u) => u.role === 'parent' && u.childIds.includes(k.id));
  const list = kids.filter((k) => k.archived === showArchived && (showArchived || matchesCaseFilter(k, users, filter)));



  const ctx = { data, orgWide, myCenterId, notify, onAddParent, setOpen };
  return (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="font-heading text-2xl font-bold">{tr("Cases")}</h2><p className="text-sm text-[#6B6785]">{tr("Children, their teams and families")}</p></div>
        <button type="button" onClick={() => onAddingChange(true)} className={`${BTN} flex items-center gap-1`} data-testid="add-child"><Plus className="w-4 h-4" />{tr(" Add child")}</button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
      <div className="flex gap-2"><Chip on={!showArchived} onClick={() => setShowArchived(false)}>{tr("Active")}</Chip><Chip on={showArchived} onClick={() => setShowArchived(true)}>{tr("Archived")}</Chip></div>
      {!showArchived && <div className="flex flex-wrap gap-2" aria-label={tr("Case filters")}>
        {(Object.keys(CASE_FILTER_LABELS) as CaseFilter[]).map((key) => <Chip key={key} on={filter === key} onClick={() => onFilterChange(key)}>{CASE_FILTER_LABELS[key]}</Chip>)}
      </div>}
      {list.length === 0 && !loading && <Empty>{showArchived ? tr('No archived cases.') : filter === 'all' ? tr('No children yet. Add the first one.') : tr('No active cases match this filter.')}</Empty>}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-4">
      {list.map((k) => (
        <article key={k.id} className={`${CARD} flex w-full min-w-0 flex-col items-start gap-3 text-start`} data-testid="case-card" data-archived={k.archived ? 'true' : 'false'}>
          <span className="flex w-full items-center justify-between gap-2">
            <Users className="size-9 rounded-xl bg-indigo-50 p-2 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200" aria-hidden="true" />
            <ArrowUpRight className="size-4 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />
          </span>
          <span><button type="button" className="block text-start break-words font-heading text-base font-semibold tracking-tight hover:text-indigo-700 dark:hover:text-indigo-300" onClick={() => { setOpenTeam(false); setOpen(k); }}>{k.name}</button>{k.preferredName && <span className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("Preferred name: ")}{k.preferredName}</span>}</span>
          {(hasCentres || k.centerId) && <Pill tone={k.centerId ? 'indigo' : 'grey'}>{centerName(k.centerId)}</Pill>}
          <span className="w-full space-y-1 border-t border-[#E8E2D9] pt-3 text-sm text-[#6B6785] dark:border-[#38325E] dark:text-indigo-200">
            <span className="block" data-testid="team-line">{teamOf(k).map((u) => u.name).join(' · ') || tr('No therapist assigned')}</span>
            <span className="block text-xs">{parentsOf(k).length} {parentsOf(k).length === 1 ? tr('parent') : tr('parents')}{tr(" linked")}</span>
          </span>
          <div className="mt-auto flex flex-wrap gap-2">
            <button type="button" className={BTN_GHOST} onClick={() => { setOpenTeam(false); setOpen(k); }}>{tr("Open case")}</button>
            {!k.archived && filter === 'no-therapist' && <button type="button" className={BTN} onClick={() => { setOpenTeam(true); setOpen(k); }}>{tr("Assign therapist")}</button>}
            {!k.archived && filter === 'no-parent' && <button type="button" className={BTN} onClick={() => onAddParent(k.id)}>{tr("Add parent login")}</button>}
          </div>
        </article>
      ))}
      </div>
      {adding && <AddForm ctx={ctx} onClose={() => onAddingChange(false)} />}
      {open && <CaseSheet ctx={ctx} k={open} startWithTeam={openTeam} />}
    </div>
  );
};

type ChildFormValues = Required<ChildProfile> & { name: string };

function ChildProfileForm({ child, busy, centreField, onSave, onCancel }: {
  child?: AdminChild; busy: boolean; centreField?: React.ReactNode;
  onSave: (values: ChildFormValues) => Promise<void>; onCancel: () => void;
}) {
  const [name, setName] = useState(child?.name ?? '');
  const [preferredName, setPreferredName] = useState(child?.preferredName ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(child?.dateOfBirth ?? '');
  const [enrolmentDate, setEnrolmentDate] = useState(child?.enrolmentDate ?? '');
  const [tried, setTried] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const error = name.trim().length < 2 ? 'Enter the child’s full name.'
    : dateOfBirth > today ? 'Date of birth cannot be in the future.'
    : dateOfBirth && enrolmentDate && enrolmentDate < dateOfBirth ? 'Enrolment date cannot be before the date of birth.' : '';

  return (
    <form noValidate className="space-y-5" onSubmit={async (event) => {
      event.preventDefault();
      setTried(true);
      if (!error) await onSave({ name: name.trim(), preferredName: preferredName.trim(), dateOfBirth, enrolmentDate });
    }}>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-heading text-sm font-semibold">{tr("Child details")}</legend>
        <Field label={tr("Full name")} hint={tr("Used to identify the child’s case.")}><input aria-label={tr("Child name")} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className={INPUT} dir="auto" /></Field>
        <Field label={tr("Preferred name (optional)")} hint={tr("The name the child prefers to be called.")}><input aria-label={tr("Preferred name")} value={preferredName} onChange={(event) => setPreferredName(event.target.value)} maxLength={80} className={INPUT} dir="auto" /></Field>
      </fieldset>
      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-heading text-sm font-semibold">{tr("Case dates")}</legend>
        <Field label={tr("Date of birth (optional)")}><input aria-label={tr("Date of birth")} type="date" max={today} value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} className={INPUT} /></Field>
        <Field label={tr("Enrolment date (optional)")} hint={tr("When the child starts attending.")}><input aria-label={tr("Enrolment date")} type="date" min={dateOfBirth || undefined} value={enrolmentDate} onChange={(event) => setEnrolmentDate(event.target.value)} className={INPUT} /></Field>
      </fieldset>
      {centreField}
      <SheetFooter error={tried ? error : ''}>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>{child ? tr('Back') : tr('Cancel')}</button>
        <button type="submit" disabled={busy} className={BTN}>{child ? tr('Save details') : tr('Add child')}</button>
      </SheetFooter>
    </form>
  );
}

const AddForm: React.FC<{ ctx: Ctx; onClose: () => void }> = ({ ctx, onClose }) => {
  const { data, orgWide, myCenterId } = ctx;
  const { centers, run, busy } = data;
  const [centerId, setCenterId] = useState(myCenterId ?? '');
  const close = onClose;

  return (
    <Sheet title={tr("Add a child")} onClose={close}>
      <ChildProfileForm busy={busy} onCancel={close}
        onSave={async (values) => {
          if (await run(() => data.api.createChild({ ...values, centerId: centerId || null }), tr(`${values.name} added.`))) close();
        }}
        centreField={centers.some((c) => !c.archived) && <Field label={tr("Centre")} hint={tr("Choose the location responsible for this case.")}><select aria-label={tr("Centre")} disabled={!orgWide} value={centerId} onChange={(event) => setCenterId(event.target.value)} className={INPUT}><option value="">{tr("No centre")}</option>{centers.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
      />
    </Sheet>
  );
};

export const CaseSheet: React.FC<{ ctx: Ctx; k: AdminChild; startWithTeam?: boolean; editTeam?: boolean }> = ({ ctx, k, startWithTeam, editTeam }) => {
  const { data, orgWide, notify, onAddParent, setOpen } = ctx;
  const { users, centers, run, busy } = data;
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name ?? 'No centre';
  const teamOf = (k: AdminChild) => users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.childIds.includes(k.id));
  const parentsOf = (k: AdminChild) => users.filter((u) => u.role === 'parent' && u.childIds.includes(k.id));
  const showCentre = centers.some((c) => !c.archived) || !!k.centerId;
  const [mode, setMode] = useState<'main' | 'details' | 'team' | 'transfer'>(startWithTeam || editTeam ? 'team' : 'main');
  const eligible = data.users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && !u.disabled && !u.pending && (!u.centerId || !k.centerId || u.centerId === k.centerId));
  const [picked, setPicked] = useState(eligible.filter((u) => u.childIds.includes(k.id)).map((u) => u.id));
  const history = data.events.filter((event) => event.details?.childId === k.id && event.action.startsWith('admin.')).slice(0, 5);
  const [to, setTo] = useState(k.centerId ?? '');
  const transferRemovals = teamOf(k).filter((member) => member.centerId && member.centerId !== (to || null));
  const listedStaff = startWithTeam ? eligible.filter((member) => isTherapist(member) || member.childIds.includes(k.id)) : eligible;
  const auto = (id: string) => { const u = data.users.find((x) => x.id === id); return !!u && (u.scope === 'all' || (u.scope === 'center' && !!u.centerId && u.centerId === k.centerId)); };
  return (
    <Sheet title={k.name} onClose={() => setOpen(null)}>
      {mode === 'main' && (
        <div className="space-y-3 text-sm">
          {(showCentre || k.archived) && <p className="text-xs text-[#6B6785]">{[showCentre ? centerName(k.centerId) : '', k.archived ? 'archived' : ''].filter(Boolean).join(' · ')}</p>}
          {(k.preferredName || k.dateOfBirth || k.enrolmentDate) && (
            <dl className="grid gap-2 rounded-xl border border-[#E8E2D9] p-3 dark:border-[#38325E] sm:grid-cols-3">
              {([['Preferred name', k.preferredName], ['Date of birth', k.dateOfBirth], ['Enrolment date', k.enrolmentDate]] as const).filter(([, value]) => value).map(([label, value]) => (
                <div key={label}><dt className="text-xs text-[#6B6785] dark:text-indigo-200">{tr(label)}</dt><dd className="mt-0.5 break-words font-semibold">{value}</dd></div>
              ))}
            </dl>
          )}
          <div className="rounded-xl bg-[#FAF6F0] dark:bg-[#252044] p-3 space-y-1 text-xs">
            <p><b>{tr("Care team:")}</b> {teamOf(k).map((u) => `${u.name} (${roleName(u.role)})`).join(' · ') || tr('No one assigned')}</p>
            <p><b>{tr("Parents:")}</b> {parentsOf(k).map((u) => u.name).join(' · ') || tr('None yet')}</p>
            {!k.archived && <button type="button" className={BTN_GHOST} onClick={() => onAddParent(k.id)}>{tr("Add parent login")}</button>}
            <p className="flex items-center gap-2"><b>{tr("Family code:")}</b> <span className="font-mono tracking-wider" data-testid="family-code">{k.inviteCode}</span><button type="button" aria-label={tr("Copy family code")} onClick={async () => { try { await navigator.clipboard.writeText(k.inviteCode); notify(tr('Code copied.')); } catch { notify(tr('Copy is not available here.')); } }}><Copy className="w-3.5 h-3.5 text-[#4F46E5]" /></button></p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={BTN_GHOST} disabled={k.archived} onClick={() => setMode('details')}>{tr("Edit child details")}</button>
            <button type="button" className={BTN} disabled={k.archived} onClick={() => setMode('team')}>{tr("Reassign therapists")}</button>
            {showCentre && <button type="button" className={BTN_GHOST} disabled={!orgWide || k.archived} onClick={() => setMode('transfer')}>{tr("Transfer case")}</button>}
            <button type="button" className={BTN_GHOST} disabled={busy} onClick={() => { if (window.confirm(tr(`Replace the family code for ${k.name}? The old code stops working.`))) void run(() => data.api.regenerateCode(k.id), tr('New family code created.')).then((ok) => ok && setOpen(null)); }}>{tr("New family code")}</button>
            <button type="button" className={k.archived ? BTN : BTN_DANGER} disabled={busy} onClick={() => { if (k.archived || window.confirm(tr(`Archive ${k.name}? The case becomes read-only and leaves the therapists’ lists.`))) void run(() => data.api.patchChild(k.id, { archived: !k.archived }), k.archived ? tr(`${k.name} restored.`) : tr(`${k.name} archived.`)).then((ok) => ok && setOpen(null)); }}>{k.archived ? tr('Restore case') : tr('Archive case')}</button>
          </div>
          <section className="space-y-2 border-t border-[#E8E2D9] pt-3 dark:border-[#38325E]">
            <h3 className="font-heading text-sm font-semibold">{tr("Recent administrative changes")}</h3>
            {history.length ? <ul className="space-y-1">{history.map((event) => <li key={event.id} className="text-xs">{eventTitle(event.action)} · {friendlyTime(event.at)}{event.userName ? ` · ${event.userName}` : ''}</li>)}</ul> : <p className="text-xs text-[#6B6785] dark:text-indigo-200">{tr("No recent administrative changes for this case.")}</p>}
          </section>
        </div>
      )}
      {mode === 'details' && (
        <ChildProfileForm child={k} busy={busy} onCancel={() => setMode('main')} onSave={async (values) => {
          const ok = await run(async () => {
            const updated = await data.api.patchChild(k.id, values);
            setOpen(updated);
          }, tr('Child details saved.'));
          if (ok) setMode('main');
        }} />
      )}
      {mode === 'team' && (
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await run(() => data.api.setTeam(k.id, picked.filter((id) => !auto(id))), tr(`${k.name}: team updated.`))) setOpen(null); }}>
          <p className="text-xs text-[#6B6785]">{startWithTeam ? tr('Select a therapist to resolve this case. Existing eligible team members are kept selected.') : tr(`Choose who works with ${k.name}. Staff from other centres are not listed.`)}</p>
          <div className="flex flex-wrap gap-2" data-testid="team-chips">{listedStaff.length === 0 ? <span className="text-xs text-[#6B6785]">{tr("No eligible staff.")}</span> : listedStaff.map((u) => <Chip key={u.id} on={auto(u.id) || picked.includes(u.id)} disabled={auto(u.id)} onClick={() => setPicked(picked.includes(u.id) ? picked.filter((x) => x !== u.id) : [...picked, u.id])}>{u.name}{auto(u.id) ? (u.scope === 'all' ? tr(' (all children)') : tr(' (whole centre)')) : ''}</Chip>)}</div>
          <SheetFooter><button type="button" onClick={() => setMode('main')} className={BTN_GHOST}>{tr("Back")}</button><button type="submit" disabled={busy || (startWithTeam && !listedStaff.some((member) => isTherapist(member) && picked.includes(member.id)))} className={BTN}>{tr("Save team")}</button></SheetFooter>
        </form>
      )}
      {mode === 'transfer' && (
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if ((to || null) === k.centerId) return setMode('main'); if (window.confirm(tr(`Transfer ${k.name} to ${centerName(to || null)}? Staff of ${centerName(k.centerId)} lose access. Parents keep theirs.`)) && await run(() => data.api.patchChild(k.id, { centerId: to || null }), tr(`${k.name} transferred.`))) setOpen(null); }}>
          <Field label={tr("New centre")} hint={tr("Staff of the old centre lose access to this case. Parents keep theirs.")}><select aria-label={tr("New centre")} value={to} onChange={(e) => setTo(e.target.value)} className={INPUT}><option value="">{tr("No centre")}</option>{centers.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          {(to || null) !== k.centerId && (
            <p className="rounded-xl bg-indigo-50 p-3 text-sm dark:bg-indigo-400/10">
              {transferRemovals.length ? tr(`Staff losing access: ${transferRemovals.map((member) => member.name).join(', ')}. `) : tr('No current staff assignments will be removed. ')}{tr("Linked parents keep access.")}</p>
          )}
          <SheetFooter><button type="button" onClick={() => setMode('main')} className={BTN_GHOST}>{tr("Back")}</button><button type="submit" disabled={busy} className={BTN}>{tr("Transfer")}</button></SheetFooter>
        </form>
      )}
    </Sheet>
  );};
