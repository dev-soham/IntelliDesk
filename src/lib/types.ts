export type UserRole = 'customer' | 'agent' | 'admin';
export type TicketPriority = 'Critical' | 'High' | 'Medium' | 'Low';
export type TicketStatus =
  | 'Open'
  | 'In Progress'
  | 'Waiting'
  | 'Resolved'
  | 'Closed';
export type SentimentLabel = 'Positive' | 'Neutral' | 'Negative';

export interface AppUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: number;
  name: string;
  description: string;
  defaultSlaHours: number;
  ticketCount?: number;
}

export interface TicketListItem {
  id: number;
  publicId: string;
  ticketNumber: string;
  subject: string;
  description: string;
  categoryId: number;
  categoryName: string;
  priority: TicketPriority;
  status: TicketStatus;
  customerId: number;
  customerName: string;
  customerEmail: string;
  assignedAgentId: number | null;
  assignedAgentName: string | null;
  dueAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestPrediction?: {
    predictedCategory: string;
    categoryConfidence: number;
    predictedPriority: TicketPriority;
    priorityConfidence: number;
    sentiment: SentimentLabel;
    escalationFlag: boolean;
    modelVersion: string;
  } | null;
}

export interface TicketMessageItem {
  id: number;
  ticketId: number;
  senderId: number;
  senderName: string;
  senderRole: UserRole;
  message: string;
  isInternal: boolean;
  createdAt: string;
}

export interface AttachmentItem {
  id: number;
  ticketId: number;
  messageId: number | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string;
  createdAt: string;
}

export interface AIPredictionItem {
  id: number;
  ticketId: number;
  predictedCategory: string;
  categoryConfidence: number;
  predictedPriority: TicketPriority;
  priorityConfidence: number;
  sentiment: SentimentLabel;
  sentimentConfidence: number;
  summary: string;
  escalationFlag: boolean;
  escalationReason: string | null;
  duplicateTicketId: number | null;
  duplicateTicketNumber?: string | null;
  duplicateTicketSubject?: string | null;
  recommendedAgentId: number | null;
  recommendedAgentName?: string | null;
  modelVersion: string;
  agentCorrectedCategory: string | null;
  agentCorrectedPriority: string | null;
  correctedById: number | null;
  correctedAt: string | null;
  createdAt: string;
}

export interface SourceArticleRef {
  id: number;
  title: string;
  score: number;
  categoryName?: string;
}

export interface SuggestedReplyItem {
  id: number;
  ticketId: number;
  generatedText: string;
  sourceArticles: SourceArticleRef[];
  insufficientInfo: boolean;
  agentApproved: boolean;
  sentMessageId: number | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  action: string;
  details: string;
  userName: string | null;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  ticketId: number;
  rating: number;
  comments: string;
  createdAt: string;
}

export interface TicketDetail extends TicketListItem {
  messages: TicketMessageItem[];
  attachments: AttachmentItem[];
  predictions: AIPredictionItem[];
  suggestedReplies: SuggestedReplyItem[];
  feedback: FeedbackItem | null;
  auditLogs: AuditLogItem[];
}

export interface KBArticle {
  id: number;
  title: string;
  description: string;
  content: string;
  categoryId: number;
  categoryName: string;
  tags: string;
  published: boolean;
  hasEmbedding: boolean;
  createdById: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: number;
  ticketId: number | null;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AgentPerformanceRow {
  id: number;
  name: string;
  email: string;
  department: string;
  isActive: boolean;
  assignedCount: number;
  openCount: number;
  resolvedCount: number;
  avgResolutionHours: number;
  avgRating: number | null;
}

export interface OverviewAnalytics {
  totalTickets: number;
  openTickets: number;
  inProgressTickets: number;
  waitingTickets: number;
  resolvedTickets: number;
  closedTickets: number;
  highPriorityTickets: number;
  escalatedTickets: number;
  avgResolutionHours: number;
  avgCustomerRating: number | null;
  ticketVolumeByDay: Array<{ date: string; count: number }>;
  sentimentDistribution: Array<{ label: SentimentLabel; count: number }>;
  categoryDistribution: Array<{ name: string; count: number }>;
  priorityDistribution: Array<{ name: TicketPriority; count: number }>;
}

export interface AIPerformanceAnalytics {
  totalPredictions: number;
  reviewedCount: number;
  correctedCategoryCount: number;
  correctedPriorityCount: number;
  categoryAccuracy: number;
  priorityAccuracy: number;
  confidenceBands: Array<{
    band: '90-100%' | '70-89%' | 'Below 70%';
    count: number;
    meaning: string;
  }>;
  perCategoryMetrics: Array<{
    category: string;
    support: number;
    precision: number;
    recall: number;
    f1: number;
  }>;
  confusionMatrix: {
    labels: string[];
    matrix: number[][];
  };
  recentCorrections: Array<{
    ticketId: number;
    ticketNumber: string;
    predictedCategory: string;
    correctedCategory: string;
    predictedPriority: string;
    correctedPriority: string;
    confidence: number;
    correctedAt: string;
  }>;
}
