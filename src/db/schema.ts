import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  role: text('role').notNull().default('customer'), // 'customer' | 'agent' | 'admin'
  department: text('department').notNull().default('General'),
  isActive: boolean('is_active').notNull().default(true),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
  defaultSlaHours: integer('default_sla_hours').notNull().default(24),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tickets = pgTable('tickets', {
  id: serial('id').primaryKey(),
  publicId: uuid('public_id').defaultRandom().notNull().unique(),
  ticketNumber: text('ticket_number').notNull().unique(),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  priority: text('priority').notNull().default('Medium'), // 'Critical' | 'High' | 'Medium' | 'Low'
  status: text('status').notNull().default('Open'), // 'Open' | 'In Progress' | 'Waiting' | 'Resolved' | 'Closed'
  customerId: integer('customer_id')
    .references(() => users.id)
    .notNull(),
  assignedAgentId: integer('assigned_agent_id').references(() => users.id),
  dueAt: timestamp('due_at'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ticketMessages = pgTable('ticket_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id)
    .notNull(),
  message: text('message').notNull(),
  isInternal: boolean('is_internal').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attachments = pgTable('attachments', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull(),
  messageId: integer('message_id').references(() => ticketMessages.id, {
    onDelete: 'set null',
  }),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  uploadedById: integer('uploaded_by_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiPredictions = pgTable('ai_predictions', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull(),
  predictedCategory: text('predicted_category').notNull(),
  categoryConfidence: real('category_confidence').notNull(),
  predictedPriority: text('predicted_priority').notNull(),
  priorityConfidence: real('priority_confidence').notNull(),
  sentiment: text('sentiment').notNull(), // 'Positive' | 'Neutral' | 'Negative'
  sentimentConfidence: real('sentiment_confidence').notNull(),
  summary: text('summary').notNull(),
  escalationFlag: boolean('escalation_flag').notNull().default(false),
  escalationReason: text('escalation_reason'),
  duplicateTicketId: integer('duplicate_ticket_id'),
  recommendedAgentId: integer('recommended_agent_id'),
  modelVersion: text('model_version').notNull().default('gemini-helium'),
  agentCorrectedCategory: text('agent_corrected_category'),
  agentCorrectedPriority: text('agent_corrected_priority'),
  correctedById: integer('corrected_by_id').references(() => users.id),
  correctedAt: timestamp('corrected_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const kbArticles = pgTable('kb_articles', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  content: text('content').notNull(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  tags: text('tags').notNull().default(''),
  embeddingJson: text('embedding_json'),
  published: boolean('published').notNull().default(true),
  createdById: integer('created_by_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const suggestedReplies = pgTable('suggested_replies', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull(),
  generatedText: text('generated_text').notNull(),
  sourceArticlesJson: text('source_articles_json').notNull().default('[]'),
  insufficientInfo: boolean('insufficient_info').notNull().default(false),
  agentApproved: boolean('agent_approved').notNull().default(false),
  sentMessageId: integer('sent_message_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  ticketId: integer('ticket_id').references(() => tickets.id, {
    onDelete: 'set null',
  }),
  type: text('type').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => tickets.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  customerId: integer('customer_id')
    .references(() => users.id)
    .notNull(),
  rating: integer('rating').notNull(),
  comments: text('comments').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  ticketId: integer('ticket_id').references(() => tickets.id, {
    onDelete: 'set null',
  }),
  action: text('action').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  createdTickets: many(tickets, { relationName: 'customerTickets' }),
  assignedTickets: many(tickets, { relationName: 'agentTickets' }),
  messages: many(ticketMessages),
  notifications: many(notifications),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  category: one(categories, {
    fields: [tickets.categoryId],
    references: [categories.id],
  }),
  customer: one(users, {
    fields: [tickets.customerId],
    references: [users.id],
    relationName: 'customerTickets',
  }),
  assignedAgent: one(users, {
    fields: [tickets.assignedAgentId],
    references: [users.id],
    relationName: 'agentTickets',
  }),
  messages: many(ticketMessages),
  attachments: many(attachments),
  predictions: many(aiPredictions),
  suggestedReplies: many(suggestedReplies),
  feedback: one(feedback),
  auditLogs: many(auditLogs),
}));
