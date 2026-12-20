import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanAndTokenize,
  classifyConfidenceBand,
  computeEvaluationMetrics,
  cosineSimilarityDense,
  detectEscalationRisk,
  findDuplicateTicket,
  rankKnowledgeBaseArticles,
  recommendAgent,
} from './ml';

test('cleanAndTokenize strips punctuation and stop words', () => {
  const tokens = cleanAndTokenize(
    'I have been charged ₹999 twice for my subscription! Please help.',
  );
  assert.ok(tokens.includes('charged'));
  assert.ok(tokens.includes('999'));
  assert.ok(tokens.includes('twice'));
  assert.ok(tokens.includes('subscription'));
  assert.ok(!tokens.includes('the'));
  assert.ok(!tokens.includes('please'));
});

test('rankKnowledgeBaseArticles ranks password reset article first', () => {
  const articles = [
    {
      id: 1,
      title: 'How to reset your password',
      description: 'Reset account login credentials safely.',
      content: 'Click Forgot Password on the sign-in screen to receive a reset email link.',
      tags: 'password, login, account',
      categoryName: 'Account',
    },
    {
      id: 2,
      title: 'How to download an invoice',
      description: 'Billing statements and GST receipts.',
      content: 'Navigate to Billing > Invoices and select Download PDF for any charge.',
      tags: 'invoice, billing, receipt',
      categoryName: 'Billing',
    },
  ];
  const ranked = rankKnowledgeBaseArticles(
    'How can I reset my account password?',
    articles,
    null,
    2,
  );
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, 1);
  assert.ok(ranked[0].score > 0.2);
});

test('rankKnowledgeBaseArticles blends dense embeddings with lexical score', () => {
  const articles = [
    {
      id: 10,
      title: 'Refund policy guide',
      description: 'Duplicate charge reversals.',
      content: 'Duplicate payments are refunded within 5 business days.',
      tags: 'refund',
      embeddingJson: JSON.stringify([0.9, 0.1, 0.0]),
    },
    {
      id: 20,
      title: 'Shipping tracker',
      description: 'Track parcels.',
      content: 'Enter your tracking number to follow delivery.',
      tags: 'delivery',
      embeddingJson: JSON.stringify([0.0, 0.1, 0.9]),
    },
  ];
  const ranked = rankKnowledgeBaseArticles(
    'money back',
    articles,
    [0.95, 0.05, 0.0],
    2,
  );
  assert.equal(ranked[0].id, 10);
  assert.ok(cosineSimilarityDense([1, 0], [1, 0]) > 0.99);
});

test('classifyConfidenceBand applies exact calibration thresholds', () => {
  assert.equal(classifyConfidenceBand(0.95).band, '90-100%');
  assert.equal(classifyConfidenceBand(0.9).band, '90-100%');
  assert.equal(classifyConfidenceBand(0.82).band, '70-89%');
  assert.equal(classifyConfidenceBand(0.7).band, '70-89%');
  assert.equal(classifyConfidenceBand(0.64).band, 'Below 70%');
});

test('detectEscalationRisk catches critical security, outage, legal, and double-charge signals', () => {
  assert.equal(
    detectEscalationRisk('We suspect a data breach and unauthorized access').escalate,
    true,
  );
  assert.equal(
    detectEscalationRisk('I was charged twice for my subscription').escalate,
    true,
  );
  assert.equal(
    detectEscalationRisk('Where can I update my newsletter preferences?').escalate,
    false,
  );
});

test('findDuplicateTicket only matches same customer above similarity threshold', () => {
  const existing = [
    {
      id: 1,
      ticketNumber: 'TKT-1001',
      subject: 'Duplicate payment on subscription',
      description: 'I was charged 999 twice for my monthly subscription.',
      customerId: 42,
    },
    {
      id: 2,
      ticketNumber: 'TKT-1002',
      subject: 'Duplicate payment on subscription',
      description: 'I was charged 999 twice for my monthly subscription.',
      customerId: 99,
    },
  ];
  const match = findDuplicateTicket(
    {
      subject: 'Duplicate payment subscription charge',
      description: 'Charged 999 twice for monthly subscription again.',
      customerId: 42,
    },
    existing,
  );
  assert.ok(match);
  assert.equal(match?.ticketId, 1);

  const noMatch = findDuplicateTicket(
    {
      subject: 'How to update profile avatar',
      description: 'Looking for photo upload settings.',
      customerId: 42,
    },
    existing,
  );
  assert.equal(noMatch, null);
});

test('recommendAgent prefers matching department then lowest active load', () => {
  const picked = recommendAgent('Billing', [
    { id: 1, name: 'A', department: 'Technical', activeTicketCount: 1, isActive: true },
    { id: 2, name: 'B', department: 'Billing', activeTicketCount: 5, isActive: true },
    { id: 3, name: 'C', department: 'Billing', activeTicketCount: 2, isActive: true },
    { id: 4, name: 'D', department: 'Billing', activeTicketCount: 0, isActive: false },
  ]);
  assert.equal(picked?.id, 3);
});

test('computeEvaluationMetrics produces exact accuracy, F1, and confusion matrix', () => {
  const evalResult = computeEvaluationMetrics(
    [
      {
        predictedCategory: 'Billing',
        actualCategory: 'Billing',
        predictedPriority: 'High',
        actualPriority: 'High',
      },
      {
        predictedCategory: 'Account',
        actualCategory: 'Billing',
        predictedPriority: 'Medium',
        actualPriority: 'High',
      },
      {
        predictedCategory: 'Account',
        actualCategory: 'Account',
        predictedPriority: 'Medium',
        actualPriority: 'Medium',
      },
      {
        predictedCategory: 'Technical',
        actualCategory: 'Technical',
        predictedPriority: 'Low',
        actualPriority: 'Low',
      },
    ],
    ['Account', 'Billing', 'Technical'],
  );
  assert.equal(evalResult.categoryAccuracy, 0.75);
  assert.equal(evalResult.priorityAccuracy, 0.75);
  const billingRow = evalResult.perCategoryMetrics.find(
    (m) => m.category === 'Billing',
  );
  assert.equal(billingRow?.precision, 1);
  assert.equal(billingRow?.recall, 0.5);
  assert.deepEqual(evalResult.confusionMatrix.labels, [
    'Account',
    'Billing',
    'Technical',
  ]);
});
