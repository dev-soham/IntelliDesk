import { GoogleGenAI } from '@google/genai';
import type { SentimentLabel, TicketPriority } from './types.ts';
import {
  normalizePriority,
  normalizeSentiment,
  type RankedArticleResult,
} from './ml.ts';

let _client: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!_client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
      );
    }
    _client = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _client;
}

export const AI_MODEL_VERSION = 'gemini-helium';

export interface TicketAnalysisOutput {
  predictedCategory: string;
  categoryConfidence: number;
  predictedPriority: TicketPriority;
  priorityConfidence: number;
  sentiment: SentimentLabel;
  sentimentConfidence: number;
  summary: string;
  escalationFlag: boolean;
  escalationReason: string | null;
}

export async function analyzeTicketWithGemini(params: {
  subject: string;
  description: string;
  categories: string[];
  recentMessages?: string[];
}): Promise<TicketAnalysisOutput> {
  const ai = getAiClient();
  const categoryList = params.categories.join(', ');
  const conversationText =
    params.recentMessages && params.recentMessages.length > 0
      ? `\nFollow-up messages:\n${params.recentMessages.join('\n')}`
      : '';

  const interaction = await ai.interactions.create({
    model: AI_MODEL_VERSION,
    system_instruction:
      'You are an enterprise customer support triage engine for IntelliDesk. Classify the support ticket accurately into one of the provided categories, estimate priority, detect customer sentiment, write a crisp 1-2 sentence summary, and flag urgent escalations (outages, security breaches, legal threats, duplicate payments). Return strictly valid JSON matching the schema.',
    input: `Allowed categories: ${categoryList}\nAllowed priorities: Critical, High, Medium, Low\nAllowed sentiments: Positive, Neutral, Negative\n\nSubject: ${params.subject}\nDescription: ${params.description}${conversationText}`,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          predictedCategory: { type: 'string' },
          categoryConfidence: { type: 'number' },
          predictedPriority: { type: 'string' },
          priorityConfidence: { type: 'number' },
          sentiment: { type: 'string' },
          sentimentConfidence: { type: 'number' },
          summary: { type: 'string' },
          escalationFlag: { type: 'boolean' },
          escalationReason: { type: 'string' },
        },
        required: [
          'predictedCategory',
          'categoryConfidence',
          'predictedPriority',
          'priorityConfidence',
          'sentiment',
          'sentimentConfidence',
          'summary',
          'escalationFlag',
          'escalationReason',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('AI analysis returned an empty response.');
  }

  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const rawCat = String(parsed.predictedCategory ?? '').trim();
  const matchedCat =
    params.categories.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ??
    params.categories[0] ??
    'Other';

  const clamp = (n: unknown, fallback: number) => {
    const num = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
    return Number(Math.max(0, Math.min(1, num)).toFixed(3));
  };

  return {
    predictedCategory: matchedCat,
    categoryConfidence: clamp(parsed.categoryConfidence, 0.78),
    predictedPriority: normalizePriority(String(parsed.predictedPriority ?? '')),
    priorityConfidence: clamp(parsed.priorityConfidence, 0.76),
    sentiment: normalizeSentiment(String(parsed.sentiment ?? '')),
    sentimentConfidence: clamp(parsed.sentimentConfidence, 0.8),
    summary: String(parsed.summary ?? params.subject).slice(0, 600),
    escalationFlag: Boolean(parsed.escalationFlag),
    escalationReason: parsed.escalationReason
      ? String(parsed.escalationReason).slice(0, 300)
      : null,
  };
}

export async function generateGroundedReplyWithGemini(params: {
  customerName: string;
  ticketSubject: string;
  ticketDescription: string;
  conversation: Array<{ sender: string; text: string }>;
  kbArticles: RankedArticleResult[];
}): Promise<{
  reply: string;
  insufficientInfo: boolean;
}> {
  const ai = getAiClient();
  const kbContext =
    params.kbArticles.length > 0
      ? params.kbArticles
          .map(
            (a, i) =>
              `[Article ${i + 1}: ${a.title}] (Relevance: ${Math.round(a.score * 100)}%)\n${a.content}`,
          )
          .join('\n\n')
      : 'No closely matching knowledge-base articles were found.';

  const thread = params.conversation
    .map((m) => `${m.sender}: ${m.text}`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: AI_MODEL_VERSION,
    system_instruction:
      'You are drafting a polite, professional support reply for an IntelliDesk support agent to review before sending. Rules:\n' +
      '1. Ground factual steps, policies, and timelines strictly in the provided knowledge-base articles.\n' +
      '2. NEVER invent refund amounts, SLA guarantees, or company policies not stated in the knowledge base.\n' +
      '3. If the knowledge base does not contain enough verified information to fully answer the question, explicitly acknowledge what is missing in the draft and set insufficientInfo to true.\n' +
      '4. Address the customer politely by first name and keep the reply concise and helpful (2-3 short paragraphs).',
    input: `Customer name: ${params.customerName}\nTicket subject: ${params.ticketSubject}\nInitial message: ${params.ticketDescription}\n\nRecent conversation:\n${thread || '(No follow-ups yet)'}\n\nVerified knowledge-base articles:\n${kbContext}`,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          insufficientInfo: { type: 'boolean' },
        },
        required: ['reply', 'insufficientInfo'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Reply generator returned an empty response.');
  }
  const parsed = JSON.parse(raw) as {
    reply?: string;
    insufficientInfo?: boolean;
  };
  return {
    reply: String(parsed.reply ?? '').trim(),
    insufficientInfo: Boolean(parsed.insufficientInfo),
  };
}

export async function summarizeConversationWithGemini(params: {
  subject: string;
  description: string;
  messages: Array<{ sender: string; text: string; isInternal: boolean }>;
}): Promise<string> {
  const ai = getAiClient();
  const transcript = params.messages
    .map(
      (m) =>
        `${m.sender}${m.isInternal ? ' (internal note)' : ''}: ${m.text}`,
    )
    .join('\n');

  const interaction = await ai.interactions.create({
    model: AI_MODEL_VERSION,
    system_instruction:
      'Summarise this customer support ticket and conversation in 2 to 3 clear sentences for a support agent. Mention the core issue, any actions already taken, and the current next step. Plain prose only.',
    input: `Subject: ${params.subject}\nInitial description: ${params.description}\n\nConversation:\n${transcript || '(No replies yet)'}`,
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Summary generation returned an empty response.');
  }
  return text;
}

export async function embedTextWithGemini(text: string): Promise<number[] | null> {
  try {
    if (!process.env.GEMINI_API_KEY) return null;
    const ai = getAiClient();
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: text.slice(0, 6000),
    });
    const values = res.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return values;
    }
    return null;
  } catch (err) {
    console.warn('Embedding call skipped or failed, falling back to TF-IDF:', err);
    return null;
  }
}
