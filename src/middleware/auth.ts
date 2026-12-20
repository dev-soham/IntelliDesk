import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import type { UserRole } from '../lib/types.ts';

export interface DbUserRow {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  user?: DbUserRow;
  firebaseUid?: string;
}

// Primary workspace owner email defaults to admin on first login
const BOOTSTRAP_ADMIN_EMAILS = new Set(['sohamjmore307@gmail.com']);

export async function syncFirebaseUser(params: {
  uid: string;
  email: string;
  name?: string;
  avatarUrl?: string | null;
}): Promise<DbUserRow> {
  const normalizedEmail = params.email.toLowerCase().trim();
  const displayName =
    (params.name && params.name.trim()) ||
    normalizedEmail.split('@')[0] ||
    'IntelliDesk User';

  // If an admin pre-created an account by email, bind the Firebase UID to it.
  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingByEmail.length > 0 && existingByEmail[0].uid.startsWith('pending:')) {
    const updated = await db
      .update(users)
      .set({
        uid: params.uid,
        name: existingByEmail[0].name || displayName,
        avatarUrl: params.avatarUrl ?? existingByEmail[0].avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();
    return { ...updated[0], role: updated[0].role as UserRole };
  }

  const defaultRole: UserRole = BOOTSTRAP_ADMIN_EMAILS.has(normalizedEmail)
    ? 'admin'
    : 'customer';

  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, params.uid))
    .limit(1);

  if (existingByUid.length > 0) {
    // Only refresh avatarUrl if missing and never downgrade an assigned role
    const current = existingByUid[0];
    const nextAvatar = params.avatarUrl ?? current.avatarUrl;
    if (nextAvatar !== current.avatarUrl) {
      const updated = await db
        .update(users)
        .set({ avatarUrl: nextAvatar, updatedAt: new Date() })
        .where(eq(users.id, current.id))
        .returning();
      return { ...updated[0], role: updated[0].role as UserRole };
    }
    return { ...current, role: current.role as UserRole };
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: normalizedEmail,
      name: displayName,
      role: defaultRole,
      department: defaultRole === 'admin' ? 'Operations' : 'General',
      isActive: true,
      avatarUrl: params.avatarUrl ?? null,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        updatedAt: new Date(),
      },
    })
    .returning();

  return { ...inserted[0], role: inserted[0].role as UserRole };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await syncFirebaseUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      avatarUrl:
        typeof decoded.picture === 'string' ? decoded.picture : null,
    });

    if (!dbUser.isActive) {
      res
        .status(403)
        .json({ error: 'Your account has been deactivated by an administrator.' });
      return;
    }

    req.firebaseUid = decoded.uid;
    req.user = dbUser;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session.' });
  }
};

export const requireRole = (roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized: Please sign in.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Forbidden: You do not have permission for this action.',
      });
      return;
    }
    next();
  };
};
