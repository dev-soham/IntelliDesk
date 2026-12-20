import express, { type Response } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiPredictions,
  attachments,
  auditLogs,
  categories,
  feedback,
  kbArticles,
  notifications,
  suggestedReplies,
  ticketMessages,
  tickets,
  users,
} from '../db/schema.ts';
import { ensureSeedData } from '../db/seed.ts';
import {
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  AI_MODEL_VERSION,
  analyzeTicketWithGemini,
  embedTextWithGemini,
  generateGroundedReplyWithGemini,
  summarizeConversationWithGemini,
} from '../lib/gemini.ts';
import {
  computeEvaluationMetrics,
  detectEscalationRisk,
  findDuplicateTicket,
  rankKnowledgeBaseArticles,
  recommendAgent,
} from '../lib/ml.ts';
import {
  canAccessTicket,
  canReopenTicket,
  canViewInternalNotes,
  isAllowedAttachmentMime,
  MAX_ATTACHMENT_BYTES,
  sanitizeFileName,
} from '../lib/rbac.ts';
import type {
  AIPerformanceAnalytics,
  AgentPerformanceRow,
  SentimentLabel,
  SourceArticleRef,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '../lib/types.ts';

function handleDbError(res: Response, err: unknown, fallback: string) {
  console.error(fallback, err);
  const message =
    err instanceof Error &&
    (err.message.includes('GEMINI_API_KEY') ||
      err.message.includes('empty response') ||
      err.message.includes('Settings > Secrets'))
      ? err.message
      : fallback;
  res.status(500).json({ error: message });
}

function parseIntParam(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function resolveTicketByParam(param: string) {
  const numericId = parseIntParam(param);
  if (numericId !== null) {
    const rows = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, numericId))
      .limit(1);
    return rows[0] ?? null;
  }
  const byNumber = await db
    .select()
    .from(tickets)
    .where(eq(tickets.ticketNumber, param.toUpperCase()))
    .limit(1);
  if (byNumber[0]) return byNumber[0];

  if (/^[0-9a-f-]{36}$/i.test(param)) {
    const byUuid = await db
      .select()
      .from(tickets)
      .where(eq(tickets.publicId, param))
      .limit(1);
    return byUuid[0] ?? null;
  }
  return null;
}

async function nextTicketNumber(): Promise<string> {
  const maxRes = await db
    .select({ maxId: sql<number>`coalesce(max(${tickets.id}), 0)::int` })
    .from(tickets);
  const num = 1001 + (maxRes[0]?.maxId ?? 0);
  return `TKT-${num}`;
}

async function createNotification(params: {
  userId: number;
  ticketId?: number | null;
  type: string;
  message: string;
}) {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      ticketId: params.ticketId ?? null,
      type: params.type,
      message: params.message,
      isRead: false,
    });
  } catch (err) {
    console.warn('Notification insert skipped:', err);
  }
}

async function logAudit(params: {
  userId: number | null;
  ticketId?: number | null;
  action: string;
  details: string;
}) {
  try {
    await db.insert(auditLogs).values({
      userId: params.userId,
      ticketId: params.ticketId ?? null,
      action: params.action,
      details: params.details,
    });
  } catch (err) {
    console.warn('Audit insert skipped:', err);
  }
}

async function buildEnrichedTicketList(ticketRows: Array<typeof tickets.$inferSelect>) {
  if (ticketRows.length === 0) return [];
  const allCats = await db.select().from(categories);
  const catMap = new Map(allCats.map((c) => [c.id, c.name]));

  const allUsers = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users);
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const ids = ticketRows.map((t) => t.id);
  const predRows = await db
    .select()
    .from(aiPredictions)
    .where(inArray(aiPredictions.ticketId, ids))
    .orderBy(desc(aiPredictions.createdAt));

  const latestPredByTicket = new Map<number, typeof aiPredictions.$inferSelect>();
  for (const p of predRows) {
    if (!latestPredByTicket.has(p.ticketId)) {
      latestPredByTicket.set(p.ticketId, p);
    }
  }

  return ticketRows.map((t) => {
    const customer = userMap.get(t.customerId);
    const agent = t.assignedAgentId ? userMap.get(t.assignedAgentId) : null;
    const pred = latestPredByTicket.get(t.id);
    return {
      id: t.id,
      publicId: t.publicId,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      description: t.description,
      categoryId: t.categoryId,
      categoryName: catMap.get(t.categoryId) ?? 'Other',
      priority: t.priority as TicketPriority,
      status: t.status as TicketStatus,
      customerId: t.customerId,
      customerName: customer?.name ?? 'Unknown',
      customerEmail: customer?.email ?? '',
      assignedAgentId: t.assignedAgentId,
      assignedAgentName: agent?.name ?? null,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      latestPrediction: pred
        ? {
            predictedCategory: pred.predictedCategory,
            categoryConfidence: pred.categoryConfidence,
            predictedPriority: pred.predictedPriority as TicketPriority,
            priorityConfidence: pred.priorityConfidence,
            sentiment: pred.sentiment as SentimentLabel,
            escalationFlag: pred.escalationFlag,
            modelVersion: pred.modelVersion,
          }
        : null,
    };
  });
}

async function runAndSaveTicketAnalysis(ticketId: number) {
  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, ticketId))
    .limit(1);
  if (!ticket) throw new Error('Ticket not found');

  const allCats = await db.select().from(categories);
  const catNames = allCats.map((c) => c.name);
  const msgRows = await db
    .select({
      message: ticketMessages.message,
      isInternal: ticketMessages.isInternal,
    })
    .from(ticketMessages)
    .where(eq(ticketMessages.ticketId, ticket.id))
    .orderBy(ticketMessages.createdAt);

  const recentPublic = msgRows
    .filter((m) => !m.isInternal)
    .slice(-5)
    .map((m) => m.message);

  const aiResult = await analyzeTicketWithGemini({
    subject: ticket.subject,
    description: ticket.description,
    categories: catNames,
    recentMessages: recentPublic,
  });

  // Layer deterministic escalation risk rules on top of model prediction
  const ruleRisk = detectEscalationRisk(`${ticket.subject} ${ticket.description}`);
  const escalationFlag = aiResult.escalationFlag || ruleRisk.escalate;
  const escalationReason = aiResult.escalationReason || ruleRisk.reason;

  // Duplicate detection scoped to same customer
  const otherTickets = await db
    .select({
      id: tickets.id,
      ticketNumber: tickets.ticketNumber,
      subject: tickets.subject,
      description: tickets.description,
      customerId: tickets.customerId,
    })
    .from(tickets)
    .where(eq(tickets.customerId, ticket.customerId));

  const dup = findDuplicateTicket(
    {
      subject: ticket.subject,
      description: ticket.description,
      customerId: ticket.customerId,
    },
    otherTickets.filter((t) => t.id !== ticket.id),
  );

  // Smart agent recommendation based on department match and active workload
  const staff = await db
    .select()
    .from(users)
    .where(inArray(users.role, ['agent', 'admin']));
  const activeTickets = await db
    .select({ assignedAgentId: tickets.assignedAgentId, status: tickets.status })
    .from(tickets);

  const loadMap = new Map<number, number>();
  for (const t of activeTickets) {
    if (
      t.assignedAgentId &&
      t.status !== 'Resolved' &&
      t.status !== 'Closed'
    ) {
      loadMap.set(t.assignedAgentId, (loadMap.get(t.assignedAgentId) ?? 0) + 1);
    }
  }

  const bestAgent = recommendAgent(
    aiResult.predictedCategory,
    staff.map((u) => ({
      id: u.id,
      name: u.name,
      department: u.department,
      activeTicketCount: loadMap.get(u.id) ?? 0,
      isActive: u.isActive,
    })),
  );

  const [saved] = await db
    .insert(aiPredictions)
    .values({
      ticketId: ticket.id,
      predictedCategory: aiResult.predictedCategory,
      categoryConfidence: aiResult.categoryConfidence,
      predictedPriority: aiResult.predictedPriority,
      priorityConfidence: aiResult.priorityConfidence,
      sentiment: aiResult.sentiment,
      sentimentConfidence: aiResult.sentimentConfidence,
      summary: aiResult.summary,
      escalationFlag,
      escalationReason,
      duplicateTicketId: dup?.ticketId ?? null,
      recommendedAgentId: bestAgent?.id ?? null,
      modelVersion: AI_MODEL_VERSION,
    })
    .returning();

  return saved;
}

export function registerApiRoutes(app: express.Express) {
  // ---------------- AUTH & PROFILE ----------------
  app.get('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedData();
      const user = req.user!;
      const unreadRes = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, user.id),
            eq(notifications.isRead, false),
          ),
        );
      res.json({
        user: {
          ...user,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        unreadNotifications: unreadRes[0]?.count ?? 0,
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to load profile.');
    }
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const name =
        typeof req.body?.name === 'string' ? req.body.name.trim() : user.name;
      const department =
        typeof req.body?.department === 'string'
          ? req.body.department.trim()
          : user.department;

      if (!name || name.length > 100) {
        res.status(400).json({ error: 'Please provide a valid display name.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({
          name,
          department:
            user.role === 'customer' ? user.department : department || 'General',
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      res.json({
        user: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to update profile.');
    }
  });

  // ---------------- CATEGORIES ----------------
  app.get('/api/categories', requireAuth, async (_req, res) => {
    try {
      await ensureSeedData();
      const catRows = await db.select().from(categories).orderBy(categories.name);
      const countRows = await db
        .select({
          categoryId: tickets.categoryId,
          count: sql<number>`count(*)::int`,
        })
        .from(tickets)
        .groupBy(tickets.categoryId);
      const countMap = new Map(countRows.map((r) => [r.categoryId, r.count]));
      res.json({
        categories: catRows.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          defaultSlaHours: c.defaultSlaHours,
          ticketCount: countMap.get(c.id) ?? 0,
        })),
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to load categories.');
    }
  });

  app.post(
    '/api/categories',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const name = String(req.body?.name ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        const defaultSlaHours = Math.max(
          1,
          Math.min(720, Number(req.body?.defaultSlaHours) || 24),
        );
        if (!name || name.length > 60) {
          res.status(400).json({ error: 'Category name is required.' });
          return;
        }
        const [created] = await db
          .insert(categories)
          .values({
            name,
            description: description || `${name} support requests.`,
            defaultSlaHours,
          })
          .returning();
        res.status(201).json({ category: created });
      } catch (err) {
        handleDbError(res, err, 'Failed to create category (it may already exist).');
      }
    },
  );

  app.patch(
    '/api/categories/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid category ID.' });
          return;
        }
        const patch: Partial<typeof categories.$inferInsert> = {};
        if (typeof req.body?.name === 'string' && req.body.name.trim()) {
          patch.name = req.body.name.trim();
        }
        if (typeof req.body?.description === 'string') {
          patch.description = req.body.description.trim();
        }
        if (req.body?.defaultSlaHours !== undefined) {
          patch.defaultSlaHours = Math.max(
            1,
            Math.min(720, Number(req.body.defaultSlaHours) || 24),
          );
        }
        const [updated] = await db
          .update(categories)
          .set(patch)
          .where(eq(categories.id, id))
          .returning();
        if (!updated) {
          res.status(404).json({ error: 'Category not found.' });
          return;
        }
        res.json({ category: updated });
      } catch (err) {
        handleDbError(res, err, 'Failed to update category.');
      }
    },
  );

  app.delete(
    '/api/categories/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid category ID.' });
          return;
        }
        const inUse = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(tickets)
          .where(eq(tickets.categoryId, id));
        if ((inUse[0]?.count ?? 0) > 0) {
          res.status(400).json({
            error: 'Cannot delete a category that still has linked tickets.',
          });
          return;
        }
        const kbInUse = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(kbArticles)
          .where(eq(kbArticles.categoryId, id));
        if ((kbInUse[0]?.count ?? 0) > 0) {
          res.status(400).json({
            error: 'Cannot delete a category linked to knowledge-base articles.',
          });
          return;
        }
        await db.delete(categories).where(eq(categories.id, id));
        res.json({ ok: true });
      } catch (err) {
        handleDbError(res, err, 'Failed to delete category.');
      }
    },
  );

  // ---------------- USERS & AGENTS ----------------
  app.get(
    '/api/users/agents',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (_req, res) => {
      try {
        const rows = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            department: users.department,
            isActive: users.isActive,
          })
          .from(users)
          .where(inArray(users.role, ['agent', 'admin']))
          .orderBy(users.name);
        res.json({ agents: rows });
      } catch (err) {
        handleDbError(res, err, 'Failed to load support agents.');
      }
    },
  );

  app.get(
    '/api/users',
    requireAuth,
    requireRole(['admin']),
    async (_req, res) => {
      try {
        const rows = await db.select().from(users).orderBy(desc(users.createdAt));
        res.json({
          users: rows.map((u) => ({
            ...u,
            createdAt: u.createdAt.toISOString(),
            updatedAt: u.updatedAt.toISOString(),
          })),
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to load users.');
      }
    },
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const name = String(req.body?.name ?? '').trim();
        const email = String(req.body?.email ?? '').toLowerCase().trim();
        const role = (['customer', 'agent', 'admin'].includes(req.body?.role)
          ? req.body.role
          : 'agent') as UserRole;
        const department = String(req.body?.department ?? 'General').trim();

        if (!name || !email || !email.includes('@')) {
          res.status(400).json({ error: 'Valid name and email are required.' });
          return;
        }

        const [created] = await db
          .insert(users)
          .values({
            uid: `pending:${email}:${Date.now()}`,
            name,
            email,
            role,
            department: department || 'General',
            isActive: true,
          })
          .returning();

        await logAudit({
          userId: req.user!.id,
          action: 'USER_PROVISIONED',
          details: `Admin pre-provisioned ${role} account for ${email}.`,
        });

        res.status(201).json({
          user: {
            ...created,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to create user (email may already exist).');
      }
    },
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid user ID.' });
          return;
        }
        const patch: Partial<typeof users.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (['customer', 'agent', 'admin'].includes(req.body?.role)) {
          patch.role = req.body.role as UserRole;
        }
        if (typeof req.body?.department === 'string' && req.body.department.trim()) {
          patch.department = req.body.department.trim();
        }
        if (typeof req.body?.isActive === 'boolean') {
          if (id === req.user!.id && !req.body.isActive) {
            res
              .status(400)
              .json({ error: 'You cannot deactivate your own admin account.' });
            return;
          }
          patch.isActive = req.body.isActive;
        }
        const [updated] = await db
          .update(users)
          .set(patch)
          .where(eq(users.id, id))
          .returning();
        if (!updated) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }
        res.json({
          user: {
            ...updated,
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to update user.');
      }
    },
  );

  // ---------------- TICKETS ----------------
  app.get('/api/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedData();
      const user = req.user!;
      const search = String(req.query.search ?? '').toLowerCase().trim();
      const status = String(req.query.status ?? '').trim();
      const priority = String(req.query.priority ?? '').trim();
      const categoryId = parseIntParam(
        typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
      );
      const assigned = String(req.query.assigned ?? '').trim();
      const scope = String(req.query.scope ?? '').trim();
      const sort = String(req.query.sort ?? 'newest').trim();

      const conditions = [];
      // Strictly isolate customer records server-side!
      if (user.role === 'customer' || scope === 'mine') {
        conditions.push(eq(tickets.customerId, user.id));
      } else if (assigned === 'me') {
        conditions.push(eq(tickets.assignedAgentId, user.id));
      } else if (assigned === 'unassigned') {
        conditions.push(sql`${tickets.assignedAgentId} IS NULL`);
      }

      if (status && status !== 'all') {
        conditions.push(eq(tickets.status, status));
      }
      if (priority && priority !== 'all') {
        conditions.push(eq(tickets.priority, priority));
      }
      if (categoryId) {
        conditions.push(eq(tickets.categoryId, categoryId));
      }

      const rawRows =
        conditions.length > 0
          ? await db
              .select()
              .from(tickets)
              .where(and(...conditions))
              .orderBy(desc(tickets.createdAt))
          : await db.select().from(tickets).orderBy(desc(tickets.createdAt));

      let enriched = await buildEnrichedTicketList(rawRows);

      if (search) {
        enriched = enriched.filter(
          (t) =>
            t.ticketNumber.toLowerCase().includes(search) ||
            t.subject.toLowerCase().includes(search) ||
            t.description.toLowerCase().includes(search) ||
            t.customerName.toLowerCase().includes(search) ||
            t.categoryName.toLowerCase().includes(search),
        );
      }

      const priWeight: Record<string, number> = {
        Critical: 4,
        High: 3,
        Medium: 2,
        Low: 1,
      };
      if (sort === 'oldest') {
        enriched.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
      } else if (sort === 'priority') {
        enriched.sort(
          (a, b) => (priWeight[b.priority] ?? 0) - (priWeight[a.priority] ?? 0),
        );
      }

      res.json({ tickets: enriched });
    } catch (err) {
      handleDbError(res, err, 'Failed to load tickets.');
    }
  });

  app.post('/api/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const subject = String(req.body?.subject ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const categoryIdInput = parseIntParam(
        req.body?.categoryId !== undefined ? String(req.body.categoryId) : undefined,
      );
      const priorityInput = (['Critical', 'High', 'Medium', 'Low'].includes(
        req.body?.priority,
      )
        ? req.body.priority
        : 'Medium') as TicketPriority;
      const runAi = req.body?.runAi !== false;

      if (!subject || subject.length < 3 || !description || description.length < 10) {
        res.status(400).json({
          error: 'Please enter a subject (3+ characters) and description (10+ characters).',
        });
        return;
      }

      const allCats = await db.select().from(categories);
      const chosenCat =
        allCats.find((c) => c.id === categoryIdInput) ??
        allCats.find((c) => c.name === 'Other') ??
        allCats[0];

      if (!chosenCat) {
        res.status(400).json({ error: 'No ticket categories configured yet.' });
        return;
      }

      const ticketNumber = await nextTicketNumber();
      const dueAt = new Date(
        Date.now() + chosenCat.defaultSlaHours * 60 * 60 * 1000,
      );

      const [created] = await db
        .insert(tickets)
        .values({
          ticketNumber,
          subject,
          description,
          categoryId: chosenCat.id,
          priority: priorityInput,
          status: 'Open',
          customerId: user.id,
          dueAt,
        })
        .returning();

      // Handle optional initial attachment safely
      const att = req.body?.attachment as
        | { fileName?: string; mimeType?: string; contentBase64?: string }
        | undefined;
      if (att && att.fileName && att.contentBase64) {
        const mime = String(att.mimeType ?? 'application/octet-stream');
        const cleanedB64 = String(att.contentBase64).replace(/^data:[^;]+;base64,/, '');
        const byteLen = Buffer.byteLength(cleanedB64, 'base64');
        if (isAllowedAttachmentMime(mime) && byteLen > 0 && byteLen <= MAX_ATTACHMENT_BYTES) {
          await db.insert(attachments).values({
            ticketId: created.id,
            fileName: sanitizeFileName(att.fileName),
            mimeType: mime,
            sizeBytes: byteLen,
            contentBase64: cleanedB64,
            uploadedById: user.id,
          });
        }
      }

      await logAudit({
        userId: user.id,
        ticketId: created.id,
        action: 'TICKET_CREATED',
        details: `Ticket ${ticketNumber} submitted by ${user.name}.`,
      });

      await createNotification({
        userId: user.id,
        ticketId: created.id,
        type: 'ticket_created',
        message: `Ticket ${ticketNumber} ("${subject}") was created successfully.`,
      });

      // Notify agents/admins on high/critical tickets
      if (priorityInput === 'High' || priorityInput === 'Critical') {
        const staff = await db
          .select({ id: users.id })
          .from(users)
          .where(inArray(users.role, ['agent', 'admin']));
        for (const s of staff) {
          if (s.id !== user.id) {
            await createNotification({
              userId: s.id,
              ticketId: created.id,
              type: 'high_priority',
              message: `${priorityInput} priority ticket received: ${ticketNumber} — ${subject}`,
            });
          }
        }
      }

      let aiWarning: string | null = null;
      let prediction = null;
      if (runAi) {
        try {
          prediction = await runAndSaveTicketAnalysis(created.id);
          // Notify staff if AI detects an escalation
          if (prediction.escalationFlag) {
            const staff = await db
              .select({ id: users.id })
              .from(users)
              .where(inArray(users.role, ['agent', 'admin']));
            for (const s of staff) {
              if (s.id !== user.id) {
                await createNotification({
                  userId: s.id,
                  ticketId: created.id,
                  type: 'escalation',
                  message: `AI flagged ${ticketNumber} for escalation: ${prediction.escalationReason ?? 'Urgent request detected.'}`,
                });
              }
            }
          }
        } catch (aiErr) {
          console.warn('Initial AI analysis skipped:', aiErr);
          aiWarning =
            aiErr instanceof Error
              ? aiErr.message
              : 'Automatic AI analysis could not run yet; agents can trigger it manually.';
        }
      }

      const [enriched] = await buildEnrichedTicketList([created]);
      res.status(201).json({ ticket: enriched, prediction, aiWarning });
    } catch (err) {
      handleDbError(res, err, 'Failed to create ticket.');
    }
  });

  app.get('/api/tickets/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const ticket = await resolveTicketByParam(req.params.id);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }

      if (!canAccessTicket(user, ticket)) {
        res.status(403).json({ error: 'Forbidden: You cannot view this ticket.' });
        return;
      }

      const [enriched] = await buildEnrichedTicketList([ticket]);
      const allUsers = await db
        .select({ id: users.id, name: users.name, role: users.role })
        .from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      const rawMsgs = await db
        .select()
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketId, ticket.id))
        .orderBy(ticketMessages.createdAt);

      const includeInternal = canViewInternalNotes(user.role);
      const messages = rawMsgs
        .filter((m) => includeInternal || !m.isInternal)
        .map((m) => ({
          id: m.id,
          ticketId: m.ticketId,
          senderId: m.senderId,
          senderName: userMap.get(m.senderId)?.name ?? 'Support User',
          senderRole: (userMap.get(m.senderId)?.role ?? 'customer') as UserRole,
          message: m.message,
          isInternal: m.isInternal,
          createdAt: m.createdAt.toISOString(),
        }));

      const rawAtts = await db
        .select({
          id: attachments.id,
          ticketId: attachments.ticketId,
          messageId: attachments.messageId,
          fileName: attachments.fileName,
          mimeType: attachments.mimeType,
          sizeBytes: attachments.sizeBytes,
          uploadedById: attachments.uploadedById,
          createdAt: attachments.createdAt,
        })
        .from(attachments)
        .where(eq(attachments.ticketId, ticket.id))
        .orderBy(attachments.createdAt);

      const attItems = rawAtts.map((a) => ({
        id: a.id,
        ticketId: a.ticketId,
        messageId: a.messageId,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        uploadedByName: userMap.get(a.uploadedById)?.name ?? 'User',
        createdAt: a.createdAt.toISOString(),
      }));

      let preds: Array<Record<string, unknown>> = [];
      let replies: Array<Record<string, unknown>> = [];
      let audits: Array<Record<string, unknown>> = [];

      if (includeInternal) {
        const predRows = await db
          .select()
          .from(aiPredictions)
          .where(eq(aiPredictions.ticketId, ticket.id))
          .orderBy(desc(aiPredictions.createdAt));

        const dupIds = predRows
          .map((p) => p.duplicateTicketId)
          .filter((x): x is number => x !== null);
        const dupRows =
          dupIds.length > 0
            ? await db
                .select({
                  id: tickets.id,
                  ticketNumber: tickets.ticketNumber,
                  subject: tickets.subject,
                })
                .from(tickets)
                .where(inArray(tickets.id, dupIds))
            : [];
        const dupMap = new Map(dupRows.map((d) => [d.id, d]));

        preds = predRows.map((p) => ({
          ...p,
          duplicateTicketNumber: p.duplicateTicketId
            ? dupMap.get(p.duplicateTicketId)?.ticketNumber ?? null
            : null,
          duplicateTicketSubject: p.duplicateTicketId
            ? dupMap.get(p.duplicateTicketId)?.subject ?? null
            : null,
          recommendedAgentName: p.recommendedAgentId
            ? userMap.get(p.recommendedAgentId)?.name ?? null
            : null,
          correctedAt: p.correctedAt ? p.correctedAt.toISOString() : null,
          createdAt: p.createdAt.toISOString(),
        }));

        const replyRows = await db
          .select()
          .from(suggestedReplies)
          .where(eq(suggestedReplies.ticketId, ticket.id))
          .orderBy(desc(suggestedReplies.createdAt));

        replies = replyRows.map((r) => {
          let sourceArticles: SourceArticleRef[] = [];
          try {
            sourceArticles = JSON.parse(r.sourceArticlesJson) as SourceArticleRef[];
          } catch {
            sourceArticles = [];
          }
          return {
            id: r.id,
            ticketId: r.ticketId,
            generatedText: r.generatedText,
            sourceArticles,
            insufficientInfo: r.insufficientInfo,
            agentApproved: r.agentApproved,
            sentMessageId: r.sentMessageId,
            createdAt: r.createdAt.toISOString(),
          };
        });

        const auditRows = await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.ticketId, ticket.id))
          .orderBy(desc(auditLogs.createdAt));
        audits = auditRows.map((a) => ({
          id: a.id,
          action: a.action,
          details: a.details,
          userName: a.userId ? userMap.get(a.userId)?.name ?? null : null,
          createdAt: a.createdAt.toISOString(),
        }));
      }

      const [fb] = await db
        .select()
        .from(feedback)
        .where(eq(feedback.ticketId, ticket.id))
        .limit(1);

      res.json({
        ticket: {
          ...enriched,
          messages,
          attachments: attItems,
          predictions: preds,
          suggestedReplies: replies,
          feedback: fb
            ? {
                id: fb.id,
                ticketId: fb.ticketId,
                rating: fb.rating,
                comments: fb.comments,
                createdAt: fb.createdAt.toISOString(),
              }
            : null,
          auditLogs: audits,
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to load ticket details.');
    }
  });

  app.patch(
    '/api/tickets/:id',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const patch: Partial<typeof tickets.$inferInsert> = {
          updatedAt: new Date(),
        };
        const changes: string[] = [];

        if (
          ['Open', 'In Progress', 'Waiting', 'Resolved', 'Closed'].includes(
            req.body?.status,
          ) &&
          req.body.status !== ticket.status
        ) {
          patch.status = req.body.status as TicketStatus;
          changes.push(`status → ${patch.status}`);
          if (patch.status === 'Resolved' || patch.status === 'Closed') {
            patch.resolvedAt = ticket.resolvedAt ?? new Date();
          } else {
            patch.resolvedAt = null;
          }
        }
        if (
          ['Critical', 'High', 'Medium', 'Low'].includes(req.body?.priority) &&
          req.body.priority !== ticket.priority
        ) {
          patch.priority = req.body.priority as TicketPriority;
          changes.push(`priority → ${patch.priority}`);
        }
        if (req.body?.categoryId !== undefined) {
          const catId = parseIntParam(String(req.body.categoryId));
          if (catId && catId !== ticket.categoryId) {
            patch.categoryId = catId;
            changes.push(`category updated`);
          }
        }
        if (req.body?.assignedAgentId !== undefined) {
          const nextAgent =
            req.body.assignedAgentId === null || req.body.assignedAgentId === ''
              ? null
              : parseIntParam(String(req.body.assignedAgentId));
          if (nextAgent !== ticket.assignedAgentId) {
            patch.assignedAgentId = nextAgent;
            changes.push(nextAgent ? `assigned agent #${nextAgent}` : 'unassigned');
          }
        }

        const [updated] = await db
          .update(tickets)
          .set(patch)
          .where(eq(tickets.id, ticket.id))
          .returning();

        if (changes.length > 0) {
          await logAudit({
            userId: req.user!.id,
            ticketId: ticket.id,
            action: 'TICKET_UPDATED',
            details: `${req.user!.name} updated ${changes.join(', ')}.`,
          });
          if (patch.status === 'Resolved' || patch.status === 'Closed') {
            await createNotification({
              userId: ticket.customerId,
              ticketId: ticket.id,
              type: 'ticket_resolved',
              message: `Ticket ${ticket.ticketNumber} has been marked ${patch.status}.`,
            });
          }
          if (patch.assignedAgentId && patch.assignedAgentId !== ticket.assignedAgentId) {
            await createNotification({
              userId: patch.assignedAgentId,
              ticketId: ticket.id,
              type: 'ticket_assigned',
              message: `You were assigned ticket ${ticket.ticketNumber}: ${ticket.subject}`,
            });
            await createNotification({
              userId: ticket.customerId,
              ticketId: ticket.id,
              type: 'agent_assigned',
              message: `A support agent has been assigned to ticket ${ticket.ticketNumber}.`,
            });
          }
        }

        const [enriched] = await buildEnrichedTicketList([updated]);
        res.json({ ticket: enriched });
      } catch (err) {
        handleDbError(res, err, 'Failed to update ticket.');
      }
    },
  );

  app.post('/api/tickets/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const ticket = await resolveTicketByParam(req.params.id);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (!canAccessTicket(user, ticket)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const message = String(req.body?.message ?? '').trim();
      const isInternal =
        Boolean(req.body?.isInternal) && canViewInternalNotes(user.role);
      if (!message) {
        res.status(400).json({ error: 'Message text cannot be empty.' });
        return;
      }

      const [created] = await db
        .insert(ticketMessages)
        .values({
          ticketId: ticket.id,
          senderId: user.id,
          message,
          isInternal,
        })
        .returning();

      // Move Open ticket to In Progress when staff sends public reply
      if (!isInternal && user.role !== 'customer' && ticket.status === 'Open') {
        await db
          .update(tickets)
          .set({ status: 'In Progress', updatedAt: new Date() })
          .where(eq(tickets.id, ticket.id));
      } else {
        await db
          .update(tickets)
          .set({ updatedAt: new Date() })
          .where(eq(tickets.id, ticket.id));
      }

      await logAudit({
        userId: user.id,
        ticketId: ticket.id,
        action: isInternal ? 'INTERNAL_NOTE_ADDED' : 'REPLY_SENT',
        details: isInternal
          ? `${user.name} added an internal note.`
          : `${user.name} posted a reply.`,
      });

      if (!isInternal) {
        if (user.id === ticket.customerId && ticket.assignedAgentId) {
          await createNotification({
            userId: ticket.assignedAgentId,
            ticketId: ticket.id,
            type: 'customer_replied',
            message: `${user.name} replied on ${ticket.ticketNumber}.`,
          });
        } else if (user.id !== ticket.customerId) {
          await createNotification({
            userId: ticket.customerId,
            ticketId: ticket.id,
            type: 'new_reply',
            message: `New support reply on ${ticket.ticketNumber}: ${ticket.subject}`,
          });
        }
      }

      res.status(201).json({
        message: {
          id: created.id,
          ticketId: created.ticketId,
          senderId: created.senderId,
          senderName: user.name,
          senderRole: user.role,
          message: created.message,
          isInternal: created.isInternal,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to post message.');
    }
  });

  app.post(
    '/api/tickets/:id/assign',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const targetId =
          parseIntParam(
            req.body?.agentId !== undefined ? String(req.body.agentId) : undefined,
          ) ?? req.user!.id;

        const [agent] = await db
          .select()
          .from(users)
          .where(eq(users.id, targetId))
          .limit(1);
        if (!agent) {
          res.status(404).json({ error: 'Agent not found.' });
          return;
        }

        const [updated] = await db
          .update(tickets)
          .set({ assignedAgentId: agent.id, updatedAt: new Date() })
          .where(eq(tickets.id, ticket.id))
          .returning();

        await logAudit({
          userId: req.user!.id,
          ticketId: ticket.id,
          action: 'TICKET_ASSIGNED',
          details: `Assigned to ${agent.name}.`,
        });

        await createNotification({
          userId: agent.id,
          ticketId: ticket.id,
          type: 'ticket_assigned',
          message: `Ticket ${ticket.ticketNumber} assigned to you.`,
        });
        await createNotification({
          userId: ticket.customerId,
          ticketId: ticket.id,
          type: 'agent_assigned',
          message: `${agent.name} is now handling ticket ${ticket.ticketNumber}.`,
        });

        const [enriched] = await buildEnrichedTicketList([updated]);
        res.json({ ticket: enriched });
      } catch (err) {
        handleDbError(res, err, 'Failed to assign ticket.');
      }
    },
  );

  app.post(
    '/api/tickets/:id/resolve',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const [updated] = await db
          .update(tickets)
          .set({
            status: 'Resolved',
            resolvedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(tickets.id, ticket.id))
          .returning();

        await logAudit({
          userId: req.user!.id,
          ticketId: ticket.id,
          action: 'TICKET_RESOLVED',
          details: `Resolved by ${req.user!.name}.`,
        });
        await createNotification({
          userId: ticket.customerId,
          ticketId: ticket.id,
          type: 'ticket_resolved',
          message: `Ticket ${ticket.ticketNumber} has been resolved. Please share your feedback!`,
        });

        const [enriched] = await buildEnrichedTicketList([updated]);
        res.json({ ticket: enriched });
      } catch (err) {
        handleDbError(res, err, 'Failed to resolve ticket.');
      }
    },
  );

  app.post('/api/tickets/:id/reopen', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const ticket = await resolveTicketByParam(req.params.id);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (
        !canReopenTicket(user, {
          customerId: ticket.customerId,
          status: ticket.status as TicketStatus,
        })
      ) {
        res
          .status(403)
          .json({ error: 'You cannot reopen this ticket in its current state.' });
        return;
      }
      const [updated] = await db
        .update(tickets)
        .set({ status: 'Open', resolvedAt: null, updatedAt: new Date() })
        .where(eq(tickets.id, ticket.id))
        .returning();

      await logAudit({
        userId: user.id,
        ticketId: ticket.id,
        action: 'TICKET_REOPENED',
        details: `Reopened by ${user.name}.`,
      });
      if (ticket.assignedAgentId && ticket.assignedAgentId !== user.id) {
        await createNotification({
          userId: ticket.assignedAgentId,
          ticketId: ticket.id,
          type: 'ticket_reopened',
          message: `${user.name} reopened ticket ${ticket.ticketNumber}.`,
        });
      }

      const [enriched] = await buildEnrichedTicketList([updated]);
      res.json({ ticket: enriched });
    } catch (err) {
      handleDbError(res, err, 'Failed to reopen ticket.');
    }
  });

  app.post(
    '/api/tickets/:id/attachments',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const user = req.user!;
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        if (!canAccessTicket(user, ticket)) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
        const fileName = sanitizeFileName(String(req.body?.fileName ?? ''));
        const mimeType = String(req.body?.mimeType ?? '').toLowerCase().split(';')[0].trim();
        const contentBase64 = String(req.body?.contentBase64 ?? '').replace(
          /^data:[^;]+;base64,/,
          '',
        );

        if (!isAllowedAttachmentMime(mimeType)) {
          res.status(400).json({
            error: 'Allowed attachment types: PNG, JPEG, WebP, PDF, TXT, CSV.',
          });
          return;
        }
        const sizeBytes = Buffer.byteLength(contentBase64, 'base64');
        if (!sizeBytes || sizeBytes > MAX_ATTACHMENT_BYTES) {
          res.status(400).json({ error: 'Attachments must be 2 MB or smaller.' });
          return;
        }

        const [created] = await db
          .insert(attachments)
          .values({
            ticketId: ticket.id,
            fileName,
            mimeType,
            sizeBytes,
            contentBase64,
            uploadedById: user.id,
          })
          .returning();

        res.status(201).json({
          attachment: {
            id: created.id,
            ticketId: created.ticketId,
            messageId: created.messageId,
            fileName: created.fileName,
            mimeType: created.mimeType,
            sizeBytes: created.sizeBytes,
            uploadedByName: user.name,
            createdAt: created.createdAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to upload attachment.');
      }
    },
  );

  app.get('/api/attachments/:id/download', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntParam(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid attachment ID.' });
        return;
      }
      const [att] = await db
        .select()
        .from(attachments)
        .where(eq(attachments.id, id))
        .limit(1);
      if (!att) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }
      const [ticket] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, att.ticketId))
        .limit(1);
      if (!ticket || !canAccessTicket(req.user!, ticket)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const buf = Buffer.from(att.contentBase64, 'base64');
      res.setHeader('Content-Type', att.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeFileName(att.fileName)}"`,
      );
      res.send(buf);
    } catch (err) {
      handleDbError(res, err, 'Failed to download attachment.');
    }
  });

  app.post('/api/tickets/:id/feedback', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const ticket = await resolveTicketByParam(req.params.id);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (ticket.customerId !== user.id && user.role !== 'admin') {
        res.status(403).json({ error: 'Only the ticket owner can submit feedback.' });
        return;
      }
      if (ticket.status !== 'Resolved' && ticket.status !== 'Closed') {
        res.status(400).json({ error: 'Feedback is available once a ticket is resolved.' });
        return;
      }
      const rating = Math.round(Number(req.body?.rating));
      const comments = String(req.body?.comments ?? '').trim().slice(0, 1000);
      if (!rating || rating < 1 || rating > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5.' });
        return;
      }

      const [saved] = await db
        .insert(feedback)
        .values({
          ticketId: ticket.id,
          customerId: user.id,
          rating,
          comments,
        })
        .onConflictDoUpdate({
          target: feedback.ticketId,
          set: { rating, comments },
        })
        .returning();

      res.status(201).json({
        feedback: {
          id: saved.id,
          ticketId: saved.ticketId,
          rating: saved.rating,
          comments: saved.comments,
          createdAt: saved.createdAt.toISOString(),
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to save feedback.');
    }
  });

  // ---------------- AI ENGINE ----------------
  app.post(
    '/api/ai/tickets/:id/analyse',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const saved = await runAndSaveTicketAnalysis(ticket.id);
        await logAudit({
          userId: req.user!.id,
          ticketId: ticket.id,
          action: 'AI_ANALYSED',
          details: `Analysed with ${AI_MODEL_VERSION}: ${saved.predictedCategory} (${Math.round(saved.categoryConfidence * 100)}%), ${saved.predictedPriority}, ${saved.sentiment}.`,
        });
        res.json({
          prediction: {
            ...saved,
            correctedAt: saved.correctedAt ? saved.correctedAt.toISOString() : null,
            createdAt: saved.createdAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'AI ticket analysis failed.');
      }
    },
  );

  app.get(
    '/api/ai/tickets/:id/prediction',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const rows = await db
          .select()
          .from(aiPredictions)
          .where(eq(aiPredictions.ticketId, ticket.id))
          .orderBy(desc(aiPredictions.createdAt))
          .limit(1);
        res.json({ prediction: rows[0] ?? null });
      } catch (err) {
        handleDbError(res, err, 'Failed to load AI prediction.');
      }
    },
  );

  app.post(
    '/api/ai/tickets/:id/correct',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const correctedCategory = String(req.body?.category ?? '').trim();
        const correctedPriority = normalizeOrNullPriority(req.body?.priority);
        const [latest] = await db
          .select()
          .from(aiPredictions)
          .where(eq(aiPredictions.ticketId, ticket.id))
          .orderBy(desc(aiPredictions.createdAt))
          .limit(1);

        if (!latest) {
          res.status(404).json({ error: 'No AI prediction exists yet for this ticket.' });
          return;
        }

        const [updatedPred] = await db
          .update(aiPredictions)
          .set({
            agentCorrectedCategory: correctedCategory || latest.predictedCategory,
            agentCorrectedPriority: correctedPriority ?? latest.predictedPriority,
            correctedById: req.user!.id,
            correctedAt: new Date(),
          })
          .where(eq(aiPredictions.id, latest.id))
          .returning();

        // Also update the live ticket category & priority to match agent correction
        const allCats = await db.select().from(categories);
        const cat = allCats.find(
          (c) =>
            c.name.toLowerCase() ===
            (correctedCategory || latest.predictedCategory).toLowerCase(),
        );
        await db
          .update(tickets)
          .set({
            categoryId: cat?.id ?? ticket.categoryId,
            priority: correctedPriority ?? ticket.priority,
            updatedAt: new Date(),
          })
          .where(eq(tickets.id, ticket.id));

        await logAudit({
          userId: req.user!.id,
          ticketId: ticket.id,
          action: 'AI_PREDICTION_CORRECTED',
          details: `Verified label saved: ${updatedPred.agentCorrectedCategory} / ${updatedPred.agentCorrectedPriority}.`,
        });

        res.json({
          prediction: {
            ...updatedPred,
            correctedAt: updatedPred.correctedAt
              ? updatedPred.correctedAt.toISOString()
              : null,
            createdAt: updatedPred.createdAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to record AI correction.');
      }
    },
  );

  app.post(
    '/api/ai/tickets/:id/suggest-reply',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const [customer] = await db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, ticket.customerId))
          .limit(1);

        const allCats = await db.select().from(categories);
        const catMap = new Map(allCats.map((c) => [c.id, c.name]));

        const articles = await db
          .select()
          .from(kbArticles)
          .where(eq(kbArticles.published, true));

        const queryText = `${ticket.subject} ${ticket.description}`;
        const queryEmbedding = await embedTextWithGemini(queryText);

        const ranked = rankKnowledgeBaseArticles(
          queryText,
          articles.map((a) => ({
            id: a.id,
            title: a.title,
            description: a.description,
            content: a.content,
            tags: a.tags,
            categoryName: catMap.get(a.categoryId),
            embeddingJson: a.embeddingJson,
          })),
          queryEmbedding,
          3,
        );

        const rawMsgs = await db
          .select()
          .from(ticketMessages)
          .where(eq(ticketMessages.ticketId, ticket.id))
          .orderBy(ticketMessages.createdAt);
        const allUsers = await db
          .select({ id: users.id, name: users.name })
          .from(users);
        const nameMap = new Map(allUsers.map((u) => [u.id, u.name]));

        const draft = await generateGroundedReplyWithGemini({
          customerName: customer?.name ?? 'Customer',
          ticketSubject: ticket.subject,
          ticketDescription: ticket.description,
          conversation: rawMsgs
            .filter((m) => !m.isInternal)
            .slice(-6)
            .map((m) => ({
              sender: nameMap.get(m.senderId) ?? 'User',
              text: m.message,
            })),
          kbArticles: ranked,
        });

        const sourceRefs: SourceArticleRef[] = ranked.map((r) => ({
          id: r.id,
          title: r.title,
          score: r.score,
          categoryName: r.categoryName,
        }));

        const [saved] = await db
          .insert(suggestedReplies)
          .values({
            ticketId: ticket.id,
            generatedText: draft.reply,
            sourceArticlesJson: JSON.stringify(sourceRefs),
            insufficientInfo: draft.insufficientInfo,
            agentApproved: false,
          })
          .returning();

        res.json({
          suggestedReply: {
            id: saved.id,
            ticketId: saved.ticketId,
            generatedText: saved.generatedText,
            sourceArticles: sourceRefs,
            insufficientInfo: saved.insufficientInfo,
            agentApproved: saved.agentApproved,
            sentMessageId: saved.sentMessageId,
            createdAt: saved.createdAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to generate suggested reply.');
      }
    },
  );

  app.post(
    '/api/ai/suggested-replies/:replyId/approve',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const replyId = parseIntParam(req.params.replyId);
        if (!replyId) {
          res.status(400).json({ error: 'Invalid reply ID.' });
          return;
        }
        const [sr] = await db
          .select()
          .from(suggestedReplies)
          .where(eq(suggestedReplies.id, replyId))
          .limit(1);
        if (!sr) {
          res.status(404).json({ error: 'Suggested reply not found.' });
          return;
        }
        const editedText =
          typeof req.body?.text === 'string' && req.body.text.trim()
            ? req.body.text.trim()
            : sr.generatedText;

        const [ticket] = await db
          .select()
          .from(tickets)
          .where(eq(tickets.id, sr.ticketId))
          .limit(1);
        if (!ticket) {
          res.status(404).json({ error: 'Parent ticket not found.' });
          return;
        }

        const [msg] = await db
          .insert(ticketMessages)
          .values({
            ticketId: ticket.id,
            senderId: req.user!.id,
            message: editedText,
            isInternal: false,
          })
          .returning();

        await db
          .update(suggestedReplies)
          .set({ agentApproved: true, sentMessageId: msg.id })
          .where(eq(suggestedReplies.id, sr.id));

        if (ticket.status === 'Open') {
          await db
            .update(tickets)
            .set({ status: 'In Progress', updatedAt: new Date() })
            .where(eq(tickets.id, ticket.id));
        }

        await createNotification({
          userId: ticket.customerId,
          ticketId: ticket.id,
          type: 'new_reply',
          message: `New reply on ticket ${ticket.ticketNumber}: ${ticket.subject}`,
        });

        await logAudit({
          userId: req.user!.id,
          ticketId: ticket.id,
          action: 'AI_REPLY_APPROVED',
          details: `${req.user!.name} approved and sent an AI-drafted reply.`,
        });

        res.json({
          message: {
            id: msg.id,
            ticketId: msg.ticketId,
            senderId: msg.senderId,
            senderName: req.user!.name,
            senderRole: req.user!.role,
            message: msg.message,
            isInternal: false,
            createdAt: msg.createdAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to approve suggested reply.');
      }
    },
  );

  app.post(
    '/api/ai/tickets/:id/summarise',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (req: AuthRequest, res) => {
      try {
        const ticket = await resolveTicketByParam(req.params.id);
        if (!ticket) {
          res.status(404).json({ error: 'Ticket not found.' });
          return;
        }
        const rawMsgs = await db
          .select()
          .from(ticketMessages)
          .where(eq(ticketMessages.ticketId, ticket.id))
          .orderBy(ticketMessages.createdAt);
        const allUsers = await db
          .select({ id: users.id, name: users.name })
          .from(users);
        const nameMap = new Map(allUsers.map((u) => [u.id, u.name]));

        const summary = await summarizeConversationWithGemini({
          subject: ticket.subject,
          description: ticket.description,
          messages: rawMsgs.map((m) => ({
            sender: nameMap.get(m.senderId) ?? 'User',
            text: m.message,
            isInternal: m.isInternal,
          })),
        });

        const [latest] = await db
          .select()
          .from(aiPredictions)
          .where(eq(aiPredictions.ticketId, ticket.id))
          .orderBy(desc(aiPredictions.createdAt))
          .limit(1);
        if (latest) {
          await db
            .update(aiPredictions)
            .set({ summary })
            .where(eq(aiPredictions.id, latest.id));
        }

        res.json({ summary });
      } catch (err) {
        handleDbError(res, err, 'Failed to summarise conversation.');
      }
    },
  );

  // ---------------- KNOWLEDGE BASE ----------------
  app.get('/api/articles', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedData();
      const user = req.user!;
      const search = String(req.query.search ?? '').toLowerCase().trim();
      const categoryId = parseIntParam(
        typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
      );

      const conditions = [];
      if (user.role !== 'admin') {
        conditions.push(eq(kbArticles.published, true));
      }
      if (categoryId) {
        conditions.push(eq(kbArticles.categoryId, categoryId));
      }

      const rows =
        conditions.length > 0
          ? await db
              .select()
              .from(kbArticles)
              .where(and(...conditions))
              .orderBy(desc(kbArticles.updatedAt))
          : await db.select().from(kbArticles).orderBy(desc(kbArticles.updatedAt));

      const allCats = await db.select().from(categories);
      const catMap = new Map(allCats.map((c) => [c.id, c.name]));
      const allUsers = await db
        .select({ id: users.id, name: users.name })
        .from(users);
      const userMap = new Map(allUsers.map((u) => [u.id, u.name]));

      let list = rows.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        content: a.content,
        categoryId: a.categoryId,
        categoryName: catMap.get(a.categoryId) ?? 'General',
        tags: a.tags,
        published: a.published,
        hasEmbedding: Boolean(a.embeddingJson),
        createdById: a.createdById,
        createdByName: userMap.get(a.createdById) ?? 'Admin',
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      }));

      if (search) {
        list = list.filter(
          (a) =>
            a.title.toLowerCase().includes(search) ||
            a.description.toLowerCase().includes(search) ||
            a.content.toLowerCase().includes(search) ||
            a.tags.toLowerCase().includes(search),
        );
      }

      res.json({ articles: list });
    } catch (err) {
      handleDbError(res, err, 'Failed to load knowledge-base articles.');
    }
  });

  app.get('/api/articles/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntParam(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid article ID.' });
        return;
      }
      const [art] = await db
        .select()
        .from(kbArticles)
        .where(eq(kbArticles.id, id))
        .limit(1);
      if (!art) {
        res.status(404).json({ error: 'Article not found.' });
        return;
      }
      if (!art.published && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      res.json({
        article: {
          ...art,
          hasEmbedding: Boolean(art.embeddingJson),
          createdAt: art.createdAt.toISOString(),
          updatedAt: art.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to load article.');
    }
  });

  app.post(
    '/api/articles',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const title = String(req.body?.title ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        const content = String(req.body?.content ?? '').trim();
        const tags = String(req.body?.tags ?? '').trim();
        const published = req.body?.published !== false;
        const categoryId = parseIntParam(
          req.body?.categoryId !== undefined ? String(req.body.categoryId) : undefined,
        );
        if (!title || !content || !categoryId) {
          res.status(400).json({
            error: 'Title, category, and content are required.',
          });
          return;
        }
        const vec = await embedTextWithGemini(
          `${title}\n${description}\n${tags}\n${content}`,
        );
        const [created] = await db
          .insert(kbArticles)
          .values({
            title,
            description: description || title,
            content,
            categoryId,
            tags,
            published,
            embeddingJson: vec ? JSON.stringify(vec) : null,
            createdById: req.user!.id,
          })
          .returning();
        res.status(201).json({
          article: {
            ...created,
            hasEmbedding: Boolean(created.embeddingJson),
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to create article.');
      }
    },
  );

  app.patch(
    '/api/articles/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid article ID.' });
          return;
        }
        const [existing] = await db
          .select()
          .from(kbArticles)
          .where(eq(kbArticles.id, id))
          .limit(1);
        if (!existing) {
          res.status(404).json({ error: 'Article not found.' });
          return;
        }
        const nextTitle =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim()
            : existing.title;
        const nextDesc =
          typeof req.body?.description === 'string'
            ? req.body.description.trim()
            : existing.description;
        const nextContent =
          typeof req.body?.content === 'string' && req.body.content.trim()
            ? req.body.content.trim()
            : existing.content;
        const nextTags =
          typeof req.body?.tags === 'string' ? req.body.tags.trim() : existing.tags;
        const nextCat =
          parseIntParam(
            req.body?.categoryId !== undefined ? String(req.body.categoryId) : undefined,
          ) ?? existing.categoryId;
        const nextPub =
          typeof req.body?.published === 'boolean'
            ? req.body.published
            : existing.published;

        const vec = await embedTextWithGemini(
          `${nextTitle}\n${nextDesc}\n${nextTags}\n${nextContent}`,
        );

        const [updated] = await db
          .update(kbArticles)
          .set({
            title: nextTitle,
            description: nextDesc,
            content: nextContent,
            tags: nextTags,
            categoryId: nextCat,
            published: nextPub,
            embeddingJson: vec ? JSON.stringify(vec) : existing.embeddingJson,
            updatedAt: new Date(),
          })
          .where(eq(kbArticles.id, id))
          .returning();

        res.json({
          article: {
            ...updated,
            hasEmbedding: Boolean(updated.embeddingJson),
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          },
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to update article.');
      }
    },
  );

  app.delete(
    '/api/articles/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid article ID.' });
          return;
        }
        await db.delete(kbArticles).where(eq(kbArticles.id, id));
        res.json({ ok: true });
      } catch (err) {
        handleDbError(res, err, 'Failed to delete article.');
      }
    },
  );

  // ---------------- ANALYTICS ----------------
  app.get(
    '/api/analytics/overview',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (_req, res) => {
      try {
        await ensureSeedData();
        const allTickets = await db.select().from(tickets);
        const allCats = await db.select().from(categories);
        const allPreds = await db
          .select()
          .from(aiPredictions)
          .orderBy(desc(aiPredictions.createdAt));
        const allFeedback = await db.select().from(feedback);

        const catMap = new Map(allCats.map((c) => [c.id, c.name]));
        const latestPred = new Map<number, typeof aiPredictions.$inferSelect>();
        for (const p of allPreds) {
          if (!latestPred.has(p.ticketId)) latestPred.set(p.ticketId, p);
        }

        let openTickets = 0;
        let inProgressTickets = 0;
        let waitingTickets = 0;
        let resolvedTickets = 0;
        let closedTickets = 0;
        let highPriorityTickets = 0;
        let escalatedTickets = 0;
        let resSumHours = 0;
        let resCount = 0;

        const catCounts = new Map<string, number>();
        const priCounts = new Map<TicketPriority, number>([
          ['Critical', 0],
          ['High', 0],
          ['Medium', 0],
          ['Low', 0],
        ]);
        const sentCounts = new Map<SentimentLabel, number>([
          ['Positive', 0],
          ['Neutral', 0],
          ['Negative', 0],
        ]);
        const volMap = new Map<string, number>();

        for (let d = 6; d >= 0; d--) {
          const dt = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
          volMap.set(dt.toISOString().slice(0, 10), 0);
        }

        for (const t of allTickets) {
          if (t.status === 'Open') openTickets++;
          else if (t.status === 'In Progress') inProgressTickets++;
          else if (t.status === 'Waiting') waitingTickets++;
          else if (t.status === 'Resolved') resolvedTickets++;
          else if (t.status === 'Closed') closedTickets++;

          if (t.priority === 'High' || t.priority === 'Critical') {
            highPriorityTickets++;
          }
          if (t.resolvedAt) {
            const hrs =
              (t.resolvedAt.getTime() - t.createdAt.getTime()) / (1000 * 60 * 60);
            if (hrs >= 0) {
              resSumHours += hrs;
              resCount++;
            }
          }
          const cName = catMap.get(t.categoryId) ?? 'Other';
          catCounts.set(cName, (catCounts.get(cName) ?? 0) + 1);
          const p = t.priority as TicketPriority;
          priCounts.set(p, (priCounts.get(p) ?? 0) + 1);

          const pred = latestPred.get(t.id);
          if (pred) {
            if (pred.escalationFlag) escalatedTickets++;
            const s = pred.sentiment as SentimentLabel;
            sentCounts.set(s, (sentCounts.get(s) ?? 0) + 1);
          }

          const dayKey = t.createdAt.toISOString().slice(0, 10);
          if (volMap.has(dayKey)) {
            volMap.set(dayKey, (volMap.get(dayKey) ?? 0) + 1);
          }
        }

        const avgRating =
          allFeedback.length > 0
            ? Number(
                (
                  allFeedback.reduce((s, f) => s + f.rating, 0) /
                  allFeedback.length
                ).toFixed(2),
              )
            : null;

        res.json({
          totalTickets: allTickets.length,
          openTickets,
          inProgressTickets,
          waitingTickets,
          resolvedTickets,
          closedTickets,
          highPriorityTickets,
          escalatedTickets,
          avgResolutionHours:
            resCount > 0 ? Number((resSumHours / resCount).toFixed(1)) : 0,
          avgCustomerRating: avgRating,
          ticketVolumeByDay: Array.from(volMap.entries()).map(([date, count]) => ({
            date,
            count,
          })),
          sentimentDistribution: Array.from(sentCounts.entries()).map(
            ([label, count]) => ({ label, count }),
          ),
          categoryDistribution: Array.from(catCounts.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count),
          priorityDistribution: Array.from(priCounts.entries()).map(
            ([name, count]) => ({ name, count }),
          ),
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to load analytics overview.');
      }
    },
  );

  app.get(
    '/api/analytics/categories',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (_req, res) => {
      try {
        const allCats = await db.select().from(categories);
        const allTickets = await db.select({ categoryId: tickets.categoryId }).from(tickets);
        const countMap = new Map<number, number>();
        for (const t of allTickets) {
          countMap.set(t.categoryId, (countMap.get(t.categoryId) ?? 0) + 1);
        }
        res.json({
          categories: allCats.map((c) => ({
            name: c.name,
            count: countMap.get(c.id) ?? 0,
          })),
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to load category analytics.');
      }
    },
  );

  app.get(
    '/api/analytics/priorities',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (_req, res) => {
      try {
        const allTickets = await db.select({ priority: tickets.priority }).from(tickets);
        const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
        for (const t of allTickets) {
          if (t.priority in counts) {
            counts[t.priority as TicketPriority] += 1;
          }
        }
        res.json({
          priorities: Object.entries(counts).map(([name, count]) => ({
            name,
            count,
          })),
        });
      } catch (err) {
        handleDbError(res, err, 'Failed to load priority analytics.');
      }
    },
  );

  app.get(
    '/api/analytics/agents',
    requireAuth,
    requireRole(['agent', 'admin']),
    async (_req, res) => {
      try {
        const staff = await db
          .select()
          .from(users)
          .where(inArray(users.role, ['agent', 'admin']));
        const allTickets = await db.select().from(tickets);
        const allFeedback = await db.select().from(feedback);
        const fbByTicket = new Map(allFeedback.map((f) => [f.ticketId, f.rating]));

        const rows: AgentPerformanceRow[] = staff.map((agent) => {
          const mine = allTickets.filter((t) => t.assignedAgentId === agent.id);
          const openCount = mine.filter(
            (t) => t.status !== 'Resolved' && t.status !== 'Closed',
          ).length;
          const resolved = mine.filter(
            (t) => t.status === 'Resolved' || t.status === 'Closed',
          );
          let sumHrs = 0;
          let hrsCount = 0;
          const ratings: number[] = [];
          for (const t of mine) {
            if (t.resolvedAt) {
              sumHrs +=
                (t.resolvedAt.getTime() - t.createdAt.getTime()) /
                (1000 * 60 * 60);
              hrsCount++;
            }
            const r = fbByTicket.get(t.id);
            if (r !== undefined) ratings.push(r);
          }
          return {
            id: agent.id,
            name: agent.name,
            email: agent.email,
            department: agent.department,
            isActive: agent.isActive,
            assignedCount: mine.length,
            openCount,
            resolvedCount: resolved.length,
            avgResolutionHours:
              hrsCount > 0 ? Number((sumHrs / hrsCount).toFixed(1)) : 0,
            avgRating:
              ratings.length > 0
                ? Number(
                    (
                      ratings.reduce((a, b) => a + b, 0) / ratings.length
                    ).toFixed(2),
                  )
                : null,
          };
        });

        res.json({ agents: rows });
      } catch (err) {
        handleDbError(res, err, 'Failed to load agent performance.');
      }
    },
  );

  app.get(
    '/api/analytics/ai-performance',
    requireAuth,
    requireRole(['admin']),
    async (_req, res) => {
      try {
        const allPreds = await db
          .select()
          .from(aiPredictions)
          .orderBy(desc(aiPredictions.createdAt));
        const allTickets = await db.select().from(tickets);
        const ticketMap = new Map(allTickets.map((t) => [t.id, t]));
        const allCats = await db.select().from(categories);
        const catNames = allCats.map((c) => c.name);

        let highBand = 0;
        let midBand = 0;
        let lowBand = 0;
        let correctedCat = 0;
        let correctedPri = 0;

        const samples = [];
        const recentCorrections = [];

        for (const p of allPreds) {
          if (p.categoryConfidence >= 0.9) highBand++;
          else if (p.categoryConfidence >= 0.7) midBand++;
          else lowBand++;

          if (p.agentCorrectedCategory || p.agentCorrectedPriority) {
            const actualCat = p.agentCorrectedCategory ?? p.predictedCategory;
            const actualPri = (p.agentCorrectedPriority ??
              p.predictedPriority) as TicketPriority;
            if (actualCat !== p.predictedCategory) correctedCat++;
            if (actualPri !== p.predictedPriority) correctedPri++;
            samples.push({
              predictedCategory: p.predictedCategory,
              actualCategory: actualCat,
              predictedPriority: p.predictedPriority as TicketPriority,
              actualPriority: actualPri,
            });
            const parent = ticketMap.get(p.ticketId);
            if (recentCorrections.length < 10 && parent) {
              recentCorrections.push({
                ticketId: p.ticketId,
                ticketNumber: parent.ticketNumber,
                predictedCategory: p.predictedCategory,
                correctedCategory: actualCat,
                predictedPriority: p.predictedPriority,
                correctedPriority: actualPri,
                confidence: p.categoryConfidence,
                correctedAt: (p.correctedAt ?? p.createdAt).toISOString(),
              });
            }
          }
        }

        const metrics = computeEvaluationMetrics(samples, catNames);

        const payload: AIPerformanceAnalytics = {
          totalPredictions: allPreds.length,
          reviewedCount: samples.length,
          correctedCategoryCount: correctedCat,
          correctedPriorityCount: correctedPri,
          categoryAccuracy: metrics.categoryAccuracy,
          priorityAccuracy: metrics.priorityAccuracy,
          confidenceBands: [
            {
              band: '90-100%',
              count: highBand,
              meaning: 'Shown prominently for quick confirmation',
            },
            {
              band: '70-89%',
              count: midBand,
              meaning: 'Agent review suggested',
            },
            {
              band: 'Below 70%',
              count: lowBand,
              meaning: 'Manual classification required',
            },
          ],
          perCategoryMetrics: metrics.perCategoryMetrics,
          confusionMatrix: metrics.confusionMatrix,
          recentCorrections,
        };

        res.json(payload);
      } catch (err) {
        handleDbError(res, err, 'Failed to load AI performance analytics.');
      }
    },
  );

  // ---------------- NOTIFICATIONS ----------------
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.user!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(40);
      res.json({
        notifications: rows.map((n) => ({
          id: n.id,
          ticketId: n.ticketId,
          type: n.type,
          message: n.message,
          isRead: n.isRead,
          createdAt: n.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      handleDbError(res, err, 'Failed to load notifications.');
    }
  });

  app.patch(
    '/api/notifications/:id/read',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntParam(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid notification ID.' });
          return;
        }
        await db
          .update(notifications)
          .set({ isRead: true })
          .where(
            and(eq(notifications.id, id), eq(notifications.userId, req.user!.id)),
          );
        res.json({ ok: true });
      } catch (err) {
        handleDbError(res, err, 'Failed to mark notification read.');
      }
    },
  );

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.user!.id));
      res.json({ ok: true });
    } catch (err) {
      handleDbError(res, err, 'Failed to mark notifications read.');
    }
  });
}

function normalizeOrNullPriority(value: unknown): TicketPriority | null {
  if (value === 'Critical' || value === 'High' || value === 'Medium' || value === 'Low') {
    return value;
  }
  return null;
}
