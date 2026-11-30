import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { AdminChild, AdminInvoice, AdminUser } from '../src/api/client';
import { isOverdue, matchesCaseFilter } from '../src/components/admin/workQueue';

const child: AdminChild = { id: 'case-1', name: 'Case', inviteCode: 'DEMO', centerId: null, archived: false };
const staff: AdminUser = { id: 'staff', name: 'Staff', email: 'staff@example.test', role: 'speech', childIds: [child.id], centerId: null, scope: 'assigned' };

test('the case queue requires an active therapist or parent assigned to the child', () => {
  assert.equal(matchesCaseFilter(child, [], 'no-therapist'), true);
  assert.equal(matchesCaseFilter(child, [{ ...staff, role: 'teacher' }], 'no-therapist'), true);
  assert.equal(matchesCaseFilter(child, [{ ...staff, disabled: true }], 'no-therapist'), true);
  assert.equal(matchesCaseFilter(child, [{ ...staff, pending: true }], 'no-therapist'), true);
  assert.equal(matchesCaseFilter(child, [staff], 'no-therapist'), false);
  assert.equal(matchesCaseFilter(child, [staff], 'no-parent'), true);
  assert.equal(matchesCaseFilter(child, [{ ...staff, role: 'parent' }], 'no-parent'), false);
});

test('overdue only includes issued invoices with a due date before today', () => {
  const today = new Date(2026, 10, 28);
  const invoice: AdminInvoice = {
    id: 'inv-1', number: 'INV-1', centerId: null, childId: null, description: 'Sessions',
    amount: 100, currency: 'SAR', status: 'issued', dueDate: '2026-11-27', issuedAt: null, paidAt: null, createdAt: '',
  };
  assert.equal(isOverdue(invoice, today), true);
  assert.equal(isOverdue({ ...invoice, status: 'paid' }, today), false);
  assert.equal(isOverdue({ ...invoice, dueDate: '2026-11-28' }, today), false);
  assert.equal(isOverdue({ ...invoice, dueDate: null }, today), false);
});
