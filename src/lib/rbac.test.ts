import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessTicket,
  canManageKnowledgeBase,
  canManageUsers,
  canModifyTicketMeta,
  canReopenTicket,
  canViewAllTickets,
  canViewInternalNotes,
  isAllowedAttachmentMime,
  sanitizeFileName,
} from './rbac';

test('customers cannot view other customers tickets or internal notes', () => {
  assert.equal(canViewAllTickets('customer'), false);
  assert.equal(canViewInternalNotes('customer'), false);
  assert.equal(canModifyTicketMeta('customer'), false);
  assert.equal(
    canAccessTicket(
      { id: 10, role: 'customer' },
      { customerId: 10, assignedAgentId: 2 },
    ),
    true,
  );
  assert.equal(
    canAccessTicket(
      { id: 10, role: 'customer' },
      { customerId: 11, assignedAgentId: 2 },
    ),
    false,
  );
});

test('agents and admins enforce appropriate permissions', () => {
  assert.equal(canViewAllTickets('agent'), true);
  assert.equal(canViewInternalNotes('agent'), true);
  assert.equal(canManageKnowledgeBase('agent'), false);
  assert.equal(canManageUsers('agent'), false);
  assert.equal(canManageKnowledgeBase('admin'), true);
  assert.equal(canManageUsers('admin'), true);
});

test('ticket reopening is allowed only for resolved/closed tickets owned by customer or staff', () => {
  assert.equal(
    canReopenTicket({ id: 5, role: 'customer' }, { customerId: 5, status: 'Resolved' }),
    true,
  );
  assert.equal(
    canReopenTicket({ id: 5, role: 'customer' }, { customerId: 5, status: 'Open' }),
    false,
  );
  assert.equal(
    canReopenTicket({ id: 6, role: 'customer' }, { customerId: 5, status: 'Resolved' }),
    false,
  );
  assert.equal(
    canReopenTicket({ id: 2, role: 'agent' }, { customerId: 5, status: 'Closed' }),
    true,
  );
});

test('sanitizeFileName removes path traversal characters and validates mime types', () => {
  assert.equal(sanitizeFileName('../../etc/passwd.txt'), 'passwd.txt');
  assert.equal(sanitizeFileName('receipt (1).pdf'), 'receipt__1_.pdf');
  assert.equal(isAllowedAttachmentMime('application/pdf'), true);
  assert.equal(isAllowedAttachmentMime('image/png'), true);
  assert.equal(isAllowedAttachmentMime('text/html'), false);
  assert.equal(isAllowedAttachmentMime('application/javascript'), false);
});
