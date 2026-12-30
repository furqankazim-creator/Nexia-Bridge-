import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { ArrowUpRight, Copy, Plus, Search, Settings2, UserRound, Users } from 'lucide-react';
import { type AdminChild, type AdminUser } from '../../api/client';
import { CASE_FILTER_LABELS, isTherapist, matchesCaseFilter, type CaseFilter } from './workQueue';
import type { AdminData } from './useAdminData';
import { ChildProfileForm, ChildProfileSummary, SupportLevelPill } from './ChildDetailForm';
import { AccountStatus, BTN, BTN_GHOST, BTN_DANGER, CARD, Chip, Empty, Field, INPUT, Pill, roleName, Sheet, SheetFooter, eventTitle, friendlyTime } from './adminUi';

interface Props { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; filter: CaseFilter; onFilterChange: (filter: CaseFilter) => void; adding: boolean; onAddingChange: (adding: boolean) => void; onAddParent: (childId: string) => void; onEditParent: (u: AdminUser) => void }

interface Ctx { data: AdminData; orgWide: boolean; myCenterId: string | null; notify: (m: string) => void; onAddParent: (childId: string) => void; onEditParent: (u: AdminUser) => void; setOpen: (k: AdminChild | null) => void }

/** One parent login on a family card: who they are, their account state, tap to manage. */
const ParentRow: React.FC<{ u: AdminUser; onOpen: () => void }> = ({ u, onOpen }) => (
  <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-start hover:bg-rose-50 dark:hover:bg-rose-400/10" data-testid="family-parent" aria-label={tr(`Manage ${u.name}`)}>
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rose-400 font-heading text-sm font-bold text-white" aria-hidden="true">{u.name.trim().charAt(0).toUpperCase()}</span>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-[#1F1B3A] dark:text-white">{u.name}{u.title ? <span className="font-normal text-[#6B6785]"> · {u.title}</span> : null}</span>
      <span className="block truncate text-[11px] text-[#6B6785]">{u.email}</span>
    </span>
    <AccountStatus user={u} />
    <Settings2 className="size-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
  </button>
);

export const CasesTab: React.FC<Props> = ({ data, orgWide, myCenterId, notify, filter, onFilterChange, adding, onAddingChange, onAddParent, onEditParent }) => {
  const { users, kids, centers, loading, error } = data;
  const [showArchived, setShowArchived] = useState(false);
  const [openTeam, setOpenTeam] = useState(false);
  const [open, setOpen] = useState<AdminChild | null>(null);
  const [query, setQuery] = useState('');
  const activeOpen = open ? kids.find((x) => x.id === open.id) ?? open : null;
  const hasCentres = centers.some((c) => !c.archived);
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name ?? 'No centre';
  const teamOf = (k: AdminChild) => users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.role !== 'supervisor' && u.childIds.includes(k.id));
  const parentsOf = (k: AdminChild) => users.filter((u) => u.role === 'parent' && u.childIds.includes(k.id));
  const filteredByStatus = kids.filter((k) => k.archived === showArchived && (showArchived || matchesCaseFilter(k, users, filter)));
  const q = query.trim().toLowerCase();
  const list = q
    ? filteredByStatus.filter((k) =>
        [k.name, k.preferredName, k.nationalId, k.diagnosis, k.guardianName, k.guardianPhone, k.school, k.inviteCode, ...parentsOf(k).flatMap((u) => [u.name, u.email])]
          .some((val) => val && val.toLowerCase().includes(q))
      )
    : filteredByStatus;



  const ctx = { data, orgWide, myCenterId, notify, onAddParent, onEditParent, setOpen };
  // Parent logins whose children are all archived or gone: still listed, so they can be managed or switched off.
  const activeIds = new Set(kids.filter((k) => !k.archived).map((k) => k.id));
  const parentsWithoutChild = users.filter((u) => u.role === 'parent' && !u.childIds.some((id) => activeIds.has(id)));
  return (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="font-heading text-2xl font-bold">{tr("Families")}</h2><p className="text-sm text-[#6B6785]">{tr("Each child with their parents, care team and details. Add the child first, then the parent login.")}</p></div>
        <button type="button" onClick={() => onAddingChange(true)} className={`${BTN} flex items-center gap-1`} data-testid="add-child"><Plus className="w-4 h-4" />{tr(" Add child")}</button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
      <div className="flex gap-2"><Chip on={!showArchived} onClick={() => setShowArchived(false)}>{tr("Active")}</Chip><Chip on={showArchived} onClick={() => setShowArchived(true)}>{tr("Archived")}</Chip></div>
      {!showArchived && <div className="flex flex-wrap gap-2" aria-label={tr("Case filters")}>
        {(Object.keys(CASE_FILTER_LABELS) as CaseFilter[]).map((key) => <Chip key={key} on={filter === key} onClick={() => onFilterChange(key)}>{CASE_FILTER_LABELS[key]}</Chip>)}
      </div>}
      {kids.length > 3 && (
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-500" aria-hidden="true" />
          <input aria-label={tr("Search cases")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Search child, parent, ID, guardian or school")} className={`${INPUT} ps-10`} dir="auto" />
        </div>
      )}
      {list.length === 0 && !loading && <Empty>{q ? tr('No cases match your search.') : showArchived ? tr('No archived cases.') : filter === 'all' ? tr('No children yet. Add the first one.') : tr('No active cases match this filter.')}</Empty>}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-4">
      {list.map((k) => (
        <article key={k.id} className={`${CARD} flex w-full min-w-0 flex-col items-start gap-3 text-start`} data-testid="case-card" data-archived={k.archived ? 'true' : 'false'}>
          <span className="flex w-full items-center justify-between gap-2">
            <Users className="size-9 rounded-xl bg-indigo-50 p-2 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200" aria-hidden="true" />
            <ArrowUpRight className="size-4 text-indigo-600 dark:text-indigo-200" aria-hidden="true" />
          </span>
          <span>
            <button type="button" className="block text-start break-words font-heading text-base font-semibold tracking-tight hover:text-indigo-700 dark:hover:text-indigo-300" onClick={() => { setOpenTeam(false); setOpen(k); }}>{k.name}</button>
            {k.preferredName && <span className="block text-sm text-[#6B6785] dark:text-indigo-200">{tr("Preferred name: ")}{k.preferredName}</span>}
            {k.diagnosis && <span className="mt-0.5 block text-xs text-[#6B6785] dark:text-indigo-200" dir="auto">{k.diagnosis}</span>}
          </span>
          {(hasCentres || k.centerId || k.supportLevel || k.medicalAlerts) && (
            <div className="flex flex-wrap gap-1.5">
              {(hasCentres || k.centerId) && <Pill tone={k.centerId ? 'indigo' : 'grey'}>{centerName(k.centerId)}</Pill>}
              <SupportLevelPill level={k.supportLevel} />
              {k.medicalAlerts && <Pill tone="amber">{tr("Medical alert")}</Pill>}
            </div>
          )}
          <span className="w-full space-y-1 border-t border-[#E8E2D9] pt-3 text-sm text-[#6B6785] dark:border-[#38325E] dark:text-indigo-200">
            {(k.school || k.classroom) && <span className="block truncate text-xs" dir="auto">{[k.school, k.classroom].filter(Boolean).join(' · ')}</span>}
            {k.guardianName && <span className="block truncate text-xs" dir="auto">{tr("Guardian")}: {k.guardianName}{k.guardianPhone ? ` · ${k.guardianPhone}` : ''}</span>}
            <span className="block" data-testid="team-line">{teamOf(k).map((u) => u.name).join(' · ') || tr('No therapist assigned')}</span>
          </span>
          <div className="w-full space-y-1 rounded-xl bg-rose-50/50 p-2 dark:bg-rose-400/5" data-testid="family-parents">
            <p className="flex items-center gap-1.5 px-1 text-xs font-bold text-[#1F1B3A] dark:text-white"><UserRound className="size-3.5 text-rose-500" aria-hidden="true" />{tr("Parents")}</p>
            {parentsOf(k).length > 0
              ? parentsOf(k).map((u) => <ParentRow key={u.id} u={u} onOpen={() => onEditParent(u)} />)
              : <p className="px-1 text-xs text-amber-800 dark:text-amber-300">{tr("No parent login yet. Add one, or give the family this code to sign up:")} <span className="font-mono font-bold tracking-wider">{k.inviteCode}</span></p>}
            {!k.archived && <button type="button" className="flex items-center gap-1 px-1 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300" onClick={() => onAddParent(k.id)} data-testid="add-parent-login"><Plus className="size-3.5" />{tr("Add parent login")}</button>}
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            <button type="button" className={BTN_GHOST} onClick={() => { setOpenTeam(false); setOpen(k); }}>{tr("Open case")}</button>
            {!k.archived && filter === 'no-therapist' && <button type="button" className={BTN} onClick={() => { setOpenTeam(true); setOpen(k); }}>{tr("Assign therapist")}</button>}
          </div>
        </article>
      ))}
      </div>
      {!showArchived && !q && parentsWithoutChild.length > 0 && (
        <section className={`${CARD} space-y-2`} data-testid="parents-without-child">
          <h3 className="font-heading text-sm font-semibold">{tr("Parent logins without an active child")}</h3>
          <p className="text-xs text-[#6B6785]">{tr("Their children are archived or were removed. Link them to a child, or switch the login off.")}</p>
          {parentsWithoutChild.map((u) => <ParentRow key={u.id} u={u} onOpen={() => onEditParent(u)} />)}
        </section>
      )}
      {adding && <AddForm ctx={ctx} onClose={() => onAddingChange(false)} />}
      {activeOpen && <CaseSheet key={activeOpen.id} ctx={ctx} k={activeOpen} startWithTeam={openTeam} />}
    </div>
  );
};

const AddForm: React.FC<{ ctx: Ctx; onClose: () => void }> = ({ ctx, onClose }) => {
  const { data, orgWide, myCenterId } = ctx;
  const { users, centers, run, busy } = data;
  const [centerId, setCenterId] = useState(myCenterId ?? '');
  const [pickedTeam, setPickedTeam] = useState<string[]>([]);
  const [parentNext, setParentNext] = useState(true);
  const close = onClose;

  const eligible = users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.role !== 'supervisor' && !u.disabled && !u.pending && (!u.centerId || !centerId || u.centerId === centerId));
  const auto = (u: AdminUser) => u.scope === 'all' || (u.scope === 'center' && !!u.centerId && u.centerId === (centerId || null));

  return (
    <Sheet title={tr("Add a child")} onClose={close}>
      <ChildProfileForm busy={busy} onCancel={close}
        onSave={async (values) => {
          let newChildId = '';
          const ok = await run(async () => {
            const created = await data.api.createChild({ ...values, centerId: centerId || null });
            newChildId = created.id;
            const manual = pickedTeam.filter((id) => {
              const u = users.find((x) => x.id === id);
              return !!u && !auto(u) && (!u.centerId || !centerId || u.centerId === centerId);
            });
            if (manual.length > 0) await data.api.setTeam(created.id, manual);
          }, tr(`${values.name} added.`));
          if (ok) {
            close();
            // Straight on to the parent's login, so the family is complete in one go.
            if (parentNext && newChildId) ctx.onAddParent(newChildId);
          }
        }}
        centreField={centers.some((c) => !c.archived) && (
          <Field label={tr("Centre")} hint={tr("Choose the location responsible for this case.")}>
            <select aria-label={tr("Centre")} disabled={!orgWide} value={centerId} onChange={(event) => { setCenterId(event.target.value); setPickedTeam([]); }} className={INPUT}>
              <option value="">{tr("No centre")}</option>
              {centers.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        teamField={(
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold">{tr("Assign therapists")}</span>
            <span className="block text-xs text-[#6B6785] dark:text-indigo-200">{tr("Choose who works with this child right away. You can also change the team later.")}</span>
            <label className="flex items-center gap-2 pt-2 text-sm font-semibold" data-testid="parent-next">
              <input type="checkbox" checked={parentNext} onChange={(e) => setParentNext(e.target.checked)} className="size-4 accent-indigo-600" />
              {tr("Next, create the parent login")}
            </label>
            <div className="flex flex-wrap gap-2 pt-1" data-testid="add-child-team-chips">
              {eligible.length === 0 ? (
                <span className="text-xs text-[#6B6785]">{tr("No eligible staff.")}</span>
              ) : (
                eligible.map((u) => (
                  <Chip
                    key={u.id}
                    on={auto(u) || pickedTeam.includes(u.id)}
                    disabled={auto(u)}
                    onClick={() => setPickedTeam(pickedTeam.includes(u.id) ? pickedTeam.filter((x) => x !== u.id) : [...pickedTeam, u.id])}
                  >
                    {u.name} ({roleName(u.role)}){auto(u) ? (u.scope === 'all' ? tr(' (all children)') : tr(' (whole centre)')) : ''}
                  </Chip>
                ))
              )}
            </div>
          </div>
        )}
      />
    </Sheet>
  );
};

export const CaseSheet: React.FC<{ ctx: Ctx; k: AdminChild; startWithTeam?: boolean; editTeam?: boolean }> = ({ ctx, k, startWithTeam, editTeam }) => {
  const { data, orgWide, notify, onAddParent, onEditParent, setOpen } = ctx;
  const { users, centers, run, busy } = data;
  const centerName = (id: string | null) => centers.find((c) => c.id === id)?.name ?? 'No centre';
  const teamOf = (k: AdminChild) => users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.role !== 'supervisor' && u.childIds.includes(k.id));
  const supervisorsOf = (k: AdminChild) => users.filter((u) => u.role === 'supervisor' && !u.disabled && !u.pending && (u.childIds.includes(k.id) || (!!u.centerId && u.centerId === k.centerId) || (!u.centerId && u.scope === 'all')));
  const parentsOf = (k: AdminChild) => users.filter((u) => u.role === 'parent' && u.childIds.includes(k.id));
  const showCentre = centers.some((c) => !c.archived) || !!k.centerId;
  const [mode, setMode] = useState<'main' | 'details' | 'team' | 'transfer'>(startWithTeam || editTeam ? 'team' : 'main');
  const eligible = data.users.filter((u) => u.role !== 'parent' && u.role !== 'admin' && u.role !== 'supervisor' && !u.disabled && !u.pending && (!u.centerId || !k.centerId || u.centerId === k.centerId));
  const [picked, setPicked] = useState(eligible.filter((u) => u.childIds.includes(k.id)).map((u) => u.id));
  const history = data.events.filter((event) => event.details?.childId === k.id && event.action.startsWith('admin.')).slice(0, 5);
  const [to, setTo] = useState(k.centerId ?? '');
  const transferRemovals = teamOf(k).filter((member) => member.centerId && member.centerId !== (to || null));
  const listedStaff = startWithTeam ? eligible.filter((member) => isTherapist(member)) : eligible;
  const auto = (id: string) => { const u = data.users.find((x) => x.id === id); return !!u && (u.scope === 'all' || (u.scope === 'center' && !!u.centerId && u.centerId === k.centerId)); };
  return (
    <Sheet title={k.name} onClose={() => setOpen(null)}>
      {mode === 'main' && (
        <div className="space-y-3 text-sm">
          {(showCentre || k.archived) && <p className="text-xs text-[#6B6785]">{[showCentre ? centerName(k.centerId) : '', k.archived ? 'archived' : ''].filter(Boolean).join(' · ')}</p>}
          <ChildProfileSummary child={k} />
          <div className="rounded-xl bg-[#FAF6F0] dark:bg-[#252044] p-3 space-y-1 text-xs">
            <p><b>{tr("Care team:")}</b> {teamOf(k).map((u) => `${u.name} (${roleName(u.role)})`).join(' · ') || tr('No therapist assigned')}</p>
            {supervisorsOf(k).length > 0 && <p><b>{tr("Supervisors:")}</b> {supervisorsOf(k).map((u) => u.name).join(' · ')}</p>}
            <p><b>{tr("Parents:")}</b> {parentsOf(k).length ? '' : tr('None yet')}</p>
            {parentsOf(k).map((u) => <ParentRow key={u.id} u={u} onOpen={() => onEditParent(u)} />)}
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
        <ChildProfileForm child={k} isEditing busy={busy} onCancel={() => setMode('main')} onSave={async (values) => {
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
