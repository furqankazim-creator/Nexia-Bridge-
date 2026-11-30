import type { AdminChild, AdminInvoice, AdminUser } from '../../api/client';

export type CaseFilter = 'all' | 'no-therapist' | 'no-parent';
export const CASE_FILTER_LABELS: Record<CaseFilter, string> = {
  all: 'All active cases',
  'no-therapist': 'Needs a therapist',
  'no-parent': 'Needs a parent',
};

export const isTherapist = ({ role }: Pick<AdminUser, 'role'>) =>
  role === 'behavior' || role === 'speech' || role === 'ot' || role === 'remedial';

export function matchesCaseFilter(child: AdminChild, users: AdminUser[], filter: CaseFilter) {
  if (filter === 'all') return true;
  return !users.some((user) => !user.disabled && !user.pending && user.childIds.includes(child.id) &&
    (filter === 'no-parent' ? user.role === 'parent' : isTherapist(user)));
}

export function isOverdue(invoice: AdminInvoice, today = new Date()) {
  const localDate = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
  return invoice.status === 'issued' && !!invoice.dueDate && invoice.dueDate < localDate;
}
