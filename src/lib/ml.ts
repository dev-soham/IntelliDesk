import type { SentimentLabel, TicketPriority } from './types.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'is', 'was', 'are', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should',
  'can', 'could', 'may', 'might', 'must', 'this', 'that', 'these', 'those',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it', 'its', 'they', 'their',
  'them', 'he', 'she', 'him', 'her', 'as', 'not', 'no', 'so', 'very', 'just',
  'please', 'help', 'hi', 'hello', 'thanks', 'thank', 'dear', 'team',
]);

export function cleanAndTokenize(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function buildTermFrequencies(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tokens) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const total = tokens.length || 1;
  const tf = new Map<string, number>();
  for (const [term, count] of counts.entries()) {
    tf.set(term, count / total);
  }
  return tf;
}

export function cosineSimilaritySparse(
  a: Map<string, number>,
  b: Map<string, number>,
): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [term, val] of a.entries()) {
    normA += val * val;
    const other = b.get(term);
    if (other !== undefined) {
      dot += val * other;
    }
  }
  for (const val of b.values()) {
    normB += val * val;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function cosineSimilarityDense(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface RankableArticle {
  id: number;
  title: string;
  description: string;
  content: string;
  tags: string;
  categoryName?: string;
  embeddingJson?: string | null;
}

export interface RankedArticleResult {
  id: number;
  title: string;
  categoryName?: string;
  content: string;
  description: string;
  score: number;
}

export function rankKnowledgeBaseArticles(
  query: string,
  articles: RankableArticle[],
  queryEmbedding?: number[] | null,
  topK = 3,
): RankedArticleResult[] {
  if (articles.length === 0) return [];
  const queryTokens = cleanAndTokenize(query);
  const docTokenLists = articles.map((art) =>
    cleanAndTokenize(
      `${art.title} ${art.title} ${art.tags} ${art.tags} ${art.description} ${art.content}`,
    ),
  );

  // Compute smoothed IDF across KB corpus
  const docFreq = new Map<string, number>();
  for (const tokens of docTokenLists) {
    const unique = new Set(tokens);
    for (const t of unique) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
  }
  const n = articles.length;
  const idf = (term: string) =>
    Math.log((n + 1) / ((docFreq.get(term) ?? 0) + 1)) + 1;

  const queryTf = buildTermFrequencies(queryTokens);
  const queryVec = new Map<string, number>();
  for (const [term, val] of queryTf.entries()) {
    queryVec.set(term, val * idf(term));
  }

  const results: RankedArticleResult[] = articles.map((art, idx) => {
    const docTf = buildTermFrequencies(docTokenLists[idx]);
    const docVec = new Map<string, number>();
    for (const [term, val] of docTf.entries()) {
      docVec.set(term, val * idf(term));
    }
    const lexicalScore = cosineSimilaritySparse(queryVec, docVec);

    let semanticScore = 0;
    let hasSemantic = false;
    if (queryEmbedding && queryEmbedding.length > 0 && art.embeddingJson) {
      try {
        const artVec = JSON.parse(art.embeddingJson) as number[];
        if (Array.isArray(artVec) && artVec.length === queryEmbedding.length) {
          semanticScore = Math.max(
            0,
            cosineSimilarityDense(queryEmbedding, artVec),
          );
          hasSemantic = true;
        }
      } catch {
        hasSemantic = false;
      }
    }

    const score = hasSemantic
      ? Number((semanticScore * 0.65 + lexicalScore * 0.35).toFixed(4))
      : Number(lexicalScore.toFixed(4));

    return {
      id: art.id,
      title: art.title,
      categoryName: art.categoryName,
      content: art.content,
      description: art.description,
      score,
    };
  });

  return results
    .filter((r) => r.score >= 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export type ConfidenceBand = '90-100%' | '70-89%' | 'Below 70%';

export function classifyConfidenceBand(confidence: number): {
  band: ConfidenceBand;
  label: string;
  guidance: string;
} {
  const clamped = Math.max(0, Math.min(1, confidence));
  if (clamped >= 0.9) {
    return {
      band: '90-100%',
      label: 'High confidence',
      guidance: 'Recommended prominently for quick confirmation.',
    };
  }
  if (clamped >= 0.7) {
    return {
      band: '70-89%',
      label: 'Review suggested',
      guidance: 'Agent should verify category and priority before replying.',
    };
  }
  return {
    band: 'Below 70%',
    label: 'Manual classification required',
    guidance: 'Model is uncertain; assign category and priority manually.',
  };
}

export function detectEscalationRisk(text: string): {
  escalate: boolean;
  reason: string | null;
} {
  const lower = text.toLowerCase();
  const patterns: Array<{ regex: RegExp; reason: string }> = [
    {
      regex:
        /\b(data breach|hacked|unauthorized access|compromised|security vulnerability|phishing)\b/,
      reason: 'Potential security or unauthorized access incident detected.',
    },
    {
      regex: /\b(system outage|completely down|all users affected|production down|critical outage)\b/,
      reason: 'Service outage affecting availability reported.',
    },
    {
      regex: /\b(legal action|lawsuit|lawyer|attorney|chargeback|consumer court|regulatory)\b/,
      reason: 'Legal, chargeback, or regulatory escalation mentioned.',
    },
    {
      regex: /\b(charged twice|double charge|duplicate payment|stolen card|fraudulent charge)\b/,
      reason: 'Urgent duplicate or disputed payment reported.',
    },
  ];
  for (const p of patterns) {
    if (p.regex.test(lower)) {
      return { escalate: true, reason: p.reason };
    }
  }
  return { escalate: false, reason: null };
}

export interface DuplicateCandidate {
  id: number;
  ticketNumber: string;
  subject: string;
  description: string;
  customerId: number;
}

export function findDuplicateTicket(
  newTicket: { subject: string; description: string; customerId: number },
  existing: DuplicateCandidate[],
  threshold = 0.52,
): { ticketId: number; ticketNumber: string; subject: string; similarity: number } | null {
  const newTokens = cleanAndTokenize(
    `${newTicket.subject} ${newTicket.subject} ${newTicket.description}`,
  );
  const newTf = buildTermFrequencies(newTokens);
  let best: {
    ticketId: number;
    ticketNumber: string;
    subject: string;
    similarity: number;
  } | null = null;

  for (const cand of existing) {
    if (cand.customerId !== newTicket.customerId) continue;
    const candTokens = cleanAndTokenize(
      `${cand.subject} ${cand.subject} ${cand.description}`,
    );
    const sim = cosineSimilaritySparse(newTf, buildTermFrequencies(candTokens));
    if (sim >= threshold && (!best || sim > best.similarity)) {
      best = {
        ticketId: cand.id,
        ticketNumber: cand.ticketNumber,
        subject: cand.subject,
        similarity: Number(sim.toFixed(3)),
      };
    }
  }
  return best;
}

export interface AgentCandidate {
  id: number;
  name: string;
  department: string;
  activeTicketCount: number;
  isActive: boolean;
}

export function recommendAgent(
  categoryName: string,
  agents: AgentCandidate[],
): AgentCandidate | null {
  const active = agents.filter((a) => a.isActive);
  if (active.length === 0) return null;
  const catLower = categoryName.toLowerCase();

  return [...active].sort((a, b) => {
    const aMatch =
      a.department.toLowerCase().includes(catLower) ||
      catLower.includes(a.department.toLowerCase())
        ? 1
        : 0;
    const bMatch =
      b.department.toLowerCase().includes(catLower) ||
      catLower.includes(b.department.toLowerCase())
        ? 1
        : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    if (a.activeTicketCount !== b.activeTicketCount) {
      return a.activeTicketCount - b.activeTicketCount;
    }
    return a.id - b.id;
  })[0];
}

export interface EvaluationSample {
  predictedCategory: string;
  actualCategory: string;
  predictedPriority: TicketPriority;
  actualPriority: TicketPriority;
}

export function computeEvaluationMetrics(
  samples: EvaluationSample[],
  knownLabels: string[],
): {
  categoryAccuracy: number;
  priorityAccuracy: number;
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
} {
  const labelSet = new Set(knownLabels);
  for (const s of samples) {
    labelSet.add(s.actualCategory);
    labelSet.add(s.predictedCategory);
  }
  const labels = Array.from(labelSet).sort();
  const idxMap = new Map<string, number>();
  labels.forEach((l, i) => idxMap.set(l, i));

  const matrix = labels.map(() => labels.map(() => 0));
  let catCorrect = 0;
  let priCorrect = 0;

  for (const s of samples) {
    if (s.predictedCategory === s.actualCategory) catCorrect++;
    if (s.predictedPriority === s.actualPriority) priCorrect++;
    const row = idxMap.get(s.actualCategory);
    const col = idxMap.get(s.predictedCategory);
    if (row !== undefined && col !== undefined) {
      matrix[row][col] += 1;
    }
  }

  const total = samples.length || 1;
  const perCategoryMetrics = labels.map((label, i) => {
    const tp = matrix[i][i];
    const rowSum = matrix[i].reduce((a, b) => a + b, 0); // Actual positives
    const colSum = matrix.reduce((sum, r) => sum + r[i], 0); // Predicted positives
    const precision = colSum > 0 ? tp / colSum : 0;
    const recall = rowSum > 0 ? tp / rowSum : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;
    return {
      category: label,
      support: rowSum,
      precision: Number(precision.toFixed(3)),
      recall: Number(recall.toFixed(3)),
      f1: Number(f1.toFixed(3)),
    };
  });

  return {
    categoryAccuracy: samples.length
      ? Number((catCorrect / total).toFixed(3))
      : 0,
    priorityAccuracy: samples.length
      ? Number((priCorrect / total).toFixed(3))
      : 0,
    perCategoryMetrics,
    confusionMatrix: { labels, matrix },
  };
}

export function normalizeSentiment(value: string): SentimentLabel {
  const lower = (value || '').toLowerCase();
  if (lower.includes('pos')) return 'Positive';
  if (lower.includes('neg')) return 'Negative';
  return 'Neutral';
}

export function normalizePriority(value: string): TicketPriority {
  const lower = (value || '').toLowerCase();
  if (lower === 'critical') return 'Critical';
  if (lower === 'high') return 'High';
  if (lower === 'low') return 'Low';
  return 'Medium';
}
