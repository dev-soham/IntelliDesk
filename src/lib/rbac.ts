import type { TicketStatus, UserRole } from './types.ts';

export function canViewAllTickets(role: UserRole): boolean {
  return role === 'agent' || role === 'admin';
}

export function canAccessTicket(
  user: { id: number; role: UserRole },
  ticket: { customerId: number; assignedAgentId: number | null },
): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'agent') return true; // Agents can inspect queue to accept/assign
  return ticket.customerId === user.id;
}

export function canViewInternalNotes(role: UserRole): boolean {
  return role === 'agent' || role === 'admin';
}

export function canModifyTicketMeta(role: UserRole): boolean {
  return role === 'agent' || role === 'admin';
}

export function canManageKnowledgeBase(role: UserRole): boolean {
  return role === 'admin';
}

export function canViewAnalytics(role: UserRole): boolean {
  return role === 'admin' || role === 'agent';
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'admin';
}

export function canReopenTicket(
  user: { id: number; role: UserRole },
  ticket: { customerId: number; status: TicketStatus },
): boolean {
  if (ticket.status !== 'Resolved' && ticket.status !== 'Closed') return false;
  if (user.role === 'admin' || user.role === 'agent') return true;
  return ticket.customerId === user.id;
}

export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'attachment';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'attachment';
}

const ALLOWED_MIME_PREFIXES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
];

export function isAllowedAttachmentMime(mimeType: string): boolean {
  const normalized = (mimeType || '').toLowerCase().split(';')[0].trim();
  return ALLOWED_MIME_PREFIXES.includes(normalized);
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB
