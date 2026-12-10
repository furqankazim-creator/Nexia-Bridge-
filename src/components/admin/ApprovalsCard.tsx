import React, { useState } from 'react';
import { tr } from '../../i18n/tr';
import { useAuth } from '../../context/AuthContext';
import type { AdminUser, StaffScope } from '../../api/client';
import type { AdminData } from './useAdminData';
import { BTN, BTN_DANGER, BTN_GHOST, CARD, Chip, Field, INPUT, roleName, Sheet, SheetFooter } from './adminUi';

export const ApprovalsCard: React.FC<{ data: AdminData }> = ({ data }) => {
  const { user } = useAuth();
  const [review, setReview] = useState<AdminUser | null>(null);
  const waiting = data.users.filter((u) => u.pending);
  if (waiting.length === 0) return null;

  return (
    <section className={`${CARD} space-y-3 border-amber-300 dark:border-amber-700`} data-testid="approvals-card">
      <div>
        <h3 className="font-heading text-lg font-semibold">{tr("Staff approvals")}</h3>
        <p className="text-sm text-[#6B6785] dark:text-indigo-200">{waiting.length}{tr(" waiting. Review each person and choose their access before approving.")}</p>
      </div>
      {waiting.map((u) => (
        <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8E2D9] p-3 dark:border-[#38325E]" data-testid="approval-row">
          <span className="min-w-0">
            <b className="block text-sm">{u.name}</b>
            <span className="block break-words text-xs text-[#6B6785] dark:text-indigo-200">{roleName(u.role)} · {u.email}</span>
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={data.busy} className={BTN} onClick={() => setReview(u)}>{tr("Review and approve")}</button>
            <button type="button" disabled={data.busy} className={BTN_DANGER} onClick={() => {
              if (window.confirm(tr(`Decline ${u.name}? Their registration is removed.`))) void data.run(() => data.api.deleteUser(u.id), tr(`${u.name} declined.`));
            }}>{tr("Decline")}</button>
          </div>
        </div>
      ))}
      {review && <ApprovalForm key={review.id} staff={review} data={data} fixedCentre={user?.centerId ?? null} onClose={() => setReview(null)} />}
    </section>
  );
};

function ApprovalForm({ staff, data, fixedCentre, onClose }: { staff: AdminUser; data: AdminData; fixedCentre: string | null; onClose: () => void }) {
  const initialCentre = fixedCentre ?? staff.centerId ?? '';
  const [centerId, setCentre] = useState(initialCentre);
  const [scope, setScope] = useState<StaffScope>(staff.role === 'supervisor' && !staff.childIds.length ? (initialCentre ? 'center' : !fixedCentre ? 'all' : 'assigned') : (staff.scope ?? 'assigned'));
  const [picked, setPicked] = useState(staff.childIds);
  const kids = data.kids.filter((child) => !child.archived && (!centerId || child.centerId === centerId));
  const choices = data.centers.filter((centre) => !centre.archived);
  const canSeeAll = !fixedCentre && staff.role === 'supervisor' && !centerId;
  const validCentre = !centerId || choices.some((centre) => centre.id === centerId);

  return (
    <Sheet title={tr(`Approve ${staff.name}`)} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (!validCentre || (scope === 'center' && !centerId)) return;
        const ok = await data.run(() => data.api.patchUser(staff.id, {
          approved: true,
          ...(fixedCentre ? {} : { centerId: centerId || null }),
          scope,
          childIds: scope === 'center' || scope === 'all' ? [] : kids.filter((child) => picked.includes(child.id)).map((child) => child.id),
        }), tr(`${staff.name} approved. They can sign in with their existing password.`));
        if (ok) onClose();
      }}>
        <p className="text-sm text-[#6B6785] dark:text-indigo-200">{roleName(staff.role)} · {staff.email}</p>
        {choices.length > 0 && (
          <Field label={tr("Centre")}>
            <select aria-label={tr("Approval centre")} value={centerId} disabled={!!fixedCentre} onChange={(event) => {
              const next = event.target.value;
              setCentre(next);
              setPicked([]);
              if (staff.role === 'supervisor') setScope(next ? 'center' : !fixedCentre ? 'all' : 'assigned');
              else if (!next || scope === 'all') setScope('assigned');
            }} className={INPUT}>
              <option value="">{tr("No centre")}</option>
              {choices.map((centre) => <option key={centre.id} value={centre.id}>{centre.name}</option>)}
            </select>
          </Field>
        )}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{tr("Child access")}</legend>
          {(choices.length > 0 || canSeeAll) && <div className="flex flex-wrap gap-2">
            <Chip on={scope === 'assigned'} onClick={() => setScope('assigned')}>{tr("Assigned children")}</Chip>
            {choices.length > 0 && <Chip on={scope === 'center'} disabled={!centerId} onClick={() => setScope('center')}>{tr("Whole centre")}</Chip>}
            {canSeeAll && <Chip on={scope === 'all'} onClick={() => setScope('all')}>{tr("All children")}</Chip>}
          </div>}
          {scope === 'all'
            ? <p className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("They can access every child in the organisation, including children added later.")}</p>
            : scope === 'center'
            ? <p className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("They can access every active child in this centre, including children added later.")}</p>
            : <>
                <p className="text-sm text-[#6B6785] dark:text-indigo-200">{tr("Select the children this person should see. You can leave this empty and assign cases later.")}</p>
                <div className="flex flex-wrap gap-2">
                  {kids.map((child) => <Chip key={child.id} on={picked.includes(child.id)} onClick={() => setPicked((ids) => ids.includes(child.id) ? ids.filter((id) => id !== child.id) : [...ids, child.id])}>{child.name}</Chip>)}
                </div>
              </>}
        </fieldset>
        <SheetFooter>
          <button type="button" className={BTN_GHOST} onClick={onClose}>{tr("Cancel")}</button>
          <button type="submit" className={BTN} disabled={data.busy || !validCentre || (scope === 'center' && !centerId)}>{tr("Approve staff")}</button>
        </SheetFooter>
      </form>
    </Sheet>
  );
}
