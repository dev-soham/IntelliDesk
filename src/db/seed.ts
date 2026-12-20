import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiPredictions,
  auditLogs,
  categories,
  feedback,
  kbArticles,
  notifications,
  suggestedReplies,
  ticketMessages,
  tickets,
  users,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    console.error('Seed data initialization failed:', err);
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // Always ensure baseline categories exist
  const catCountRes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(categories);

  const seedCategories = [
    {
      name: 'Technical',
      description: 'Website errors, API issues, performance problems, and bugs.',
      defaultSlaHours: 12,
    },
    {
      name: 'Billing',
      description: 'Duplicate payments, invoices, GST receipts, and plan changes.',
      defaultSlaHours: 8,
    },
    {
      name: 'Account',
      description: 'Login access, password resets, 2FA, and profile updates.',
      defaultSlaHours: 12,
    },
    {
      name: 'Delivery',
      description: 'Order tracking, shipment delays, and courier issues.',
      defaultSlaHours: 24,
    },
    {
      name: 'Refund',
      description: 'Cancellation requests, refund status, and charge reversals.',
      defaultSlaHours: 16,
    },
    {
      name: 'Product',
      description: 'Defective hardware, feature questions, and product specs.',
      defaultSlaHours: 24,
    },
    {
      name: 'Other',
      description: 'General enquiries, partnerships, and uncategorized feedback.',
      defaultSlaHours: 48,
    },
  ];

  if ((catCountRes[0]?.count ?? 0) === 0) {
    await db
      .insert(categories)
      .values(seedCategories)
      .onConflictDoNothing({ target: categories.name });
  }

  const allCats = await db.select().from(categories);
  const catByName = new Map(allCats.map((c) => [c.name, c.id]));

  // Check if tickets already seeded — never duplicate starter dataset
  const ticketCountRes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tickets);
  if ((ticketCountRes[0]?.count ?? 0) > 0) {
    return;
  }

  // Create deterministic sample agents & customers so dashboards and workflows feel complete on first load
  const sampleUsers = [
    {
      uid: 'seed:agent-priya',
      name: 'Priya Nair',
      email: 'priya.nair@intellidesk.demo',
      role: 'agent',
      department: 'Billing',
      isActive: true,
    },
    {
      uid: 'seed:agent-rohan',
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@intellidesk.demo',
      role: 'agent',
      department: 'Technical',
      isActive: true,
    },
    {
      uid: 'seed:agent-ananya',
      name: 'Ananya Deshmukh',
      email: 'ananya.d@intellidesk.demo',
      role: 'agent',
      department: 'Account',
      isActive: true,
    },
    {
      uid: 'seed:cust-aarav',
      name: 'Aarav Mehta',
      email: 'aarav.mehta@example.com',
      role: 'customer',
      department: 'General',
      isActive: true,
    },
    {
      uid: 'seed:cust-kavya',
      name: 'Kavya Sharma',
      email: 'kavya.sharma@example.com',
      role: 'customer',
      department: 'General',
      isActive: true,
    },
    {
      uid: 'seed:cust-vikram',
      name: 'Vikram Rao',
      email: 'vikram.rao@example.com',
      role: 'customer',
      department: 'General',
      isActive: true,
    },
  ];

  for (const u of sampleUsers) {
    await db
      .insert(users)
      .values(u)
      .onConflictDoNothing({ target: users.email });
  }

  const allUsers = await db.select().from(users);
  const userByEmail = new Map(allUsers.map((u) => [u.email, u.id]));
  const priyaId = userByEmail.get('priya.nair@intellidesk.demo')!;
  const rohanId = userByEmail.get('rohan.kulkarni@intellidesk.demo')!;
  const ananyaId = userByEmail.get('ananya.d@intellidesk.demo')!;
  const aaravId = userByEmail.get('aarav.mehta@example.com')!;
  const kavyaId = userByEmail.get('kavya.sharma@example.com')!;
  const vikramId = userByEmail.get('vikram.rao@example.com')!;

  const kbSeed = [
    {
      title: 'How to reset your password',
      description: 'Step-by-step instructions for resetting your IntelliDesk account password.',
      content:
        'To reset your password, click "Forgot password" on the sign-in page and enter your registered email address. You will receive a single-use verification link within 5 minutes. If you do not see the email, check your spam folder and make sure emails from our support domain are allowed. For security reasons, reset links expire after 30 minutes.',
      categoryId: catByName.get('Account')!,
      tags: 'password, reset, login, access, locked',
      published: true,
      createdById: ananyaId,
    },
    {
      title: 'How to download an invoice',
      description: 'Locate monthly subscription bills and tax-compliant PDF receipts.',
      content:
        'Open Account Settings > Billing > Invoices to view all completed subscription charges. Click "Download PDF" next to any invoice date to save a GST-compliant receipt. If your company billing name or tax ID needs to be updated before downloading, update Billing Profile first and re-export the receipt.',
      categoryId: catByName.get('Billing')!,
      tags: 'invoice, billing, receipt, gst, pdf, download',
      published: true,
      createdById: priyaId,
    },
    {
      title: 'How to request a refund for duplicate payments',
      description: 'Our verified policy and reversal timelines for duplicate subscription charges.',
      content:
        'If your card or UPI account was charged twice for the same billing period, our Billing team verifies the duplicate transaction reference and initiates a full reversal immediately. Reversed duplicate payments appear on the original payment method within 5 to 7 business days, depending on your bank. Please share the transaction ID or payment receipt PDF so we can expedite verification.',
      categoryId: catByName.get('Refund')!,
      tags: 'refund, duplicate, payment, double charge, reversal, upi, 999',
      published: true,
      createdById: priyaId,
    },
    {
      title: 'How to change your email address',
      description: 'Safely migrate your account login to a new verified email.',
      content:
        'Go to Profile > Contact Details and enter your new email address. A confirmation link will be sent to both your existing email and the new email address. Both confirmations are required before the login email updates. Historical tickets and billing records remain linked to your account automatically.',
      categoryId: catByName.get('Account')!,
      tags: 'email, change email, account, profile',
      published: true,
      createdById: ananyaId,
    },
    {
      title: 'How to troubleshoot login errors',
      description: 'Resolve 2FA prompts, expired sessions, and browser sign-in failures.',
      content:
        'Clear site cookies and cached storage, confirm your device clock is synchronized automatically (required for 2FA codes), and disable browser extensions that block authentication pop-ups. If you still see an access error after resetting your password, verify whether your account is marked Active by contacting your workspace administrator.',
      categoryId: catByName.get('Account')!,
      tags: 'login, error, password reset, 2fa, sign in, access',
      published: true,
      createdById: ananyaId,
    },
    {
      title: 'How to track an order and delivery status',
      description: 'Real-time parcel tracking steps and reporting delayed shipments.',
      content:
        'Visit Orders > Track Shipment and enter your order number to check live courier scans. Standard orders arrive within 3 to 5 business days across metro regions. If tracking has not moved for more than 48 hours past the estimated delivery date, open a Delivery ticket with your order number so our logistics team can raise a courier trace.',
      categoryId: catByName.get('Delivery')!,
      tags: 'delivery, order, tracking, shipment, courier, delayed',
      published: true,
      createdById: rohanId,
    },
  ];

  const kbExisting = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(kbArticles);
  let insertedArticles: Array<{ id: number; title: string }> = [];
  if ((kbExisting[0]?.count ?? 0) === 0) {
    insertedArticles = await db
      .insert(kbArticles)
      .values(kbSeed)
      .returning({ id: kbArticles.id, title: kbArticles.title });
  } else {
    insertedArticles = await db
      .select({ id: kbArticles.id, title: kbArticles.title })
      .from(kbArticles);
  }
  const articleIdByTitle = new Map(insertedArticles.map((a) => [a.title, a.id]));

  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

  const ticketSpecs = [
    {
      ticketNumber: 'TKT-1001',
      subject: 'Duplicate payment for ₹999 subscription',
      description:
        'I have been charged ₹999 twice for my subscription, but I only received one subscription. Please resolve this issue immediately.',
      category: 'Billing',
      priority: 'High',
      status: 'Open',
      customerId: aaravId,
      assignedAgentId: priyaId,
      createdAt: daysAgo(1),
      resolvedAt: null,
      prediction: {
        predictedCategory: 'Billing',
        categoryConfidence: 0.96,
        predictedPriority: 'High',
        priorityConfidence: 0.91,
        sentiment: 'Negative',
        sentimentConfidence: 0.93,
        summary:
          'Customer reports being charged ₹999 twice for a single subscription and requests urgent resolution and refund of the duplicate charge.',
        escalationFlag: true,
        escalationReason: 'Urgent duplicate payment reported.',
        recommendedAgentId: priyaId,
      },
      corrected: null,
      reply: {
        text: 'Hi Aarav,\n\nI am sorry you were charged ₹999 twice for your subscription. Our Billing team can verify the duplicate transaction reference and initiate a full reversal immediately. Reversed duplicate payments appear on the original payment method within 5 to 7 business days, depending on your bank.\n\nCould you please reply with the transaction ID or upload your payment receipt PDF so we can expedite the verification right away?\n\nBest regards,\nIntelliDesk Billing Support',
        sourceTitle: 'How to request a refund for duplicate payments',
        score: 0.89,
      },
      messages: [
        {
          senderId: priyaId,
          message:
            'Checked payment gateway logs for Aarav. Confirming two auth captures 42 seconds apart before sending final refund reply.',
          isInternal: true,
        },
      ],
    },
    {
      ticketNumber: 'TKT-1002',
      subject: 'Unable to log in after password reset',
      description:
        'I cannot access my account after resetting my password. Every time I sign in, it loops back to the login screen.',
      category: 'Account',
      priority: 'Medium',
      status: 'In Progress',
      customerId: kavyaId,
      assignedAgentId: ananyaId,
      createdAt: daysAgo(2),
      resolvedAt: null,
      prediction: {
        predictedCategory: 'Account',
        categoryConfidence: 0.94,
        predictedPriority: 'Medium',
        priorityConfidence: 0.84,
        sentiment: 'Neutral',
        sentimentConfidence: 0.81,
        summary:
          'Customer completed a password reset but experiences a sign-in redirect loop preventing account access.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: ananyaId,
      },
      corrected: null,
      reply: {
        text: 'Hi Kavya,\n\nThank you for reaching out. When sign-in loops occur after a password reset, clearing your site cookies and cached storage usually resolves the stale session. Please also verify your device clock is synchronized automatically and temporarily disable extensions blocking authentication pop-ups.\n\nIf the issue continues, let us know which browser you are using and we will check whether your account status needs refreshing.\n\nBest regards,\nIntelliDesk Account Support',
        sourceTitle: 'How to troubleshoot login errors',
        score: 0.86,
      },
      messages: [
        {
          senderId: ananyaId,
          message:
            'Hi Kavya, I have cleared your active session tokens on our side. Could you try signing in from an incognito window?',
          isInternal: false,
        },
        {
          senderId: kavyaId,
          message:
            'Trying incognito now — still waiting for the confirmation prompt to load.',
          isInternal: false,
        },
      ],
    },
    {
      ticketNumber: 'TKT-1003',
      subject: 'Requesting refund for cancelled plan',
      description:
        'I have contacted support three times and nobody has resolved my issue. I cancelled my plan last week and still have not seen the refund.',
      category: 'Refund',
      priority: 'High',
      status: 'Open',
      customerId: vikramId,
      assignedAgentId: priyaId,
      createdAt: daysAgo(2),
      resolvedAt: null,
      prediction: {
        predictedCategory: 'Refund',
        categoryConfidence: 0.87,
        predictedPriority: 'High',
        priorityConfidence: 0.89,
        sentiment: 'Negative',
        sentimentConfidence: 0.97,
        summary:
          'Frustrated repeat contact regarding an unresolved refund after plan cancellation last week.',
        escalationFlag: true,
        escalationReason: 'Repeated unanswered support contacts with negative sentiment.',
        recommendedAgentId: priyaId,
      },
      corrected: { category: 'Refund', priority: 'High' },
      reply: null,
      messages: [],
    },
    {
      ticketNumber: 'TKT-1004',
      subject: 'Dashboard analytics API returning 502 error',
      description:
        'Since this morning our reporting dashboard fails to load charts and returns a 502 bad gateway error across our entire team.',
      category: 'Technical',
      priority: 'Critical',
      status: 'In Progress',
      customerId: vikramId,
      assignedAgentId: rohanId,
      createdAt: daysAgo(3),
      resolvedAt: null,
      prediction: {
        predictedCategory: 'Technical',
        categoryConfidence: 0.95,
        predictedPriority: 'Critical',
        priorityConfidence: 0.92,
        sentiment: 'Negative',
        sentimentConfidence: 0.88,
        summary:
          'Team-wide outage on the reporting dashboard with 502 gateway errors preventing chart loads.',
        escalationFlag: true,
        escalationReason: 'Service availability issue impacting entire team.',
        recommendedAgentId: rohanId,
      },
      corrected: { category: 'Technical', priority: 'Critical' },
      reply: null,
      messages: [
        {
          senderId: rohanId,
          message:
            'Identified elevated latency on the upstream metrics pool. Rolling back config change in staging.',
          isInternal: true,
        },
      ],
    },
    {
      ticketNumber: 'TKT-1005',
      subject: 'Need GST invoice PDF for March renewal',
      description:
        'Could you share where I can download a GST invoice PDF for our March subscription renewal?',
      category: 'Billing',
      priority: 'Low',
      status: 'Resolved',
      customerId: kavyaId,
      assignedAgentId: priyaId,
      createdAt: daysAgo(5),
      resolvedAt: daysAgo(4),
      prediction: {
        predictedCategory: 'Billing',
        categoryConfidence: 0.93,
        predictedPriority: 'Low',
        priorityConfidence: 0.9,
        sentiment: 'Positive',
        sentimentConfidence: 0.78,
        summary: 'Customer asks where to download a GST-compliant invoice PDF for March.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: priyaId,
      },
      corrected: { category: 'Billing', priority: 'Low' },
      reply: null,
      messages: [
        {
          senderId: priyaId,
          message:
            'Hi Kavya, you can download your GST invoice directly under Account Settings > Billing > Invoices. Let us know if you need the billing name updated.',
          isInternal: false,
        },
        {
          senderId: kavyaId,
          message: 'Found it immediately, thank you so much for the quick help!',
          isInternal: false,
        },
      ],
      feedback: {
        rating: 5,
        comments: 'Fast and accurate answer.',
      },
    },
    {
      ticketNumber: 'TKT-1006',
      subject: 'Order ORD-4491 stuck in transit for 5 days',
      description:
        'My parcel tracking has not updated since Monday. It was supposed to arrive in Pune yesterday.',
      category: 'Delivery',
      priority: 'Medium',
      status: 'Waiting',
      customerId: aaravId,
      assignedAgentId: rohanId,
      createdAt: daysAgo(4),
      resolvedAt: null,
      prediction: {
        predictedCategory: 'Delivery',
        categoryConfidence: 0.85,
        predictedPriority: 'Medium',
        priorityConfidence: 0.77,
        sentiment: 'Negative',
        sentimentConfidence: 0.72,
        summary: 'Order ORD-4491 has missed its estimated delivery date with stalled tracking.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: rohanId,
      },
      corrected: { category: 'Delivery', priority: 'Medium' },
      reply: null,
      messages: [
        {
          senderId: rohanId,
          message:
            'Hi Aarav, we have opened a courier trace for ORD-4491 because tracking paused for over 48 hours. We will update you as soon as the hub responds.',
          isInternal: false,
        },
      ],
    },
    {
      ticketNumber: 'TKT-1007',
      subject: 'Question about warranty on hardware reader',
      description:
        'The USB barcode reader we ordered arrived with a loose trigger button. Is this covered under standard warranty replacement?',
      category: 'Product',
      priority: 'Medium',
      status: 'Resolved',
      customerId: vikramId,
      assignedAgentId: ananyaId,
      createdAt: daysAgo(6),
      resolvedAt: daysAgo(5),
      prediction: {
        predictedCategory: 'Technical', // Intentional realistic misclassification for confusion matrix!
        categoryConfidence: 0.64,
        predictedPriority: 'Medium',
        priorityConfidence: 0.74,
        sentiment: 'Neutral',
        sentimentConfidence: 0.79,
        summary: 'Customer reports a loose trigger button on a new USB reader and asks about warranty replacement.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: ananyaId,
      },
      corrected: { category: 'Product', priority: 'Medium' },
      reply: null,
      messages: [
        {
          senderId: ananyaId,
          message:
            'Hi Vikram, defective hardware is covered under replacement warranty. We have dispatched a replacement unit and shared the return label.',
          isInternal: false,
        },
      ],
      feedback: {
        rating: 4,
        comments: 'Replacement was arranged smoothly.',
      },
    },
    {
      ticketNumber: 'TKT-1008',
      subject: 'Update company contact email address',
      description:
        'We rebranded our team domain and would like to switch our account email address to ops@newdomain.com.',
      category: 'Account',
      priority: 'Low',
      status: 'Resolved',
      customerId: kavyaId,
      assignedAgentId: ananyaId,
      createdAt: daysAgo(6),
      resolvedAt: daysAgo(5),
      prediction: {
        predictedCategory: 'Account',
        categoryConfidence: 0.91,
        predictedPriority: 'Low',
        priorityConfidence: 0.88,
        sentiment: 'Positive',
        sentimentConfidence: 0.84,
        summary: 'Customer requests guidance on updating their account email after a domain change.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: ananyaId,
      },
      corrected: { category: 'Account', priority: 'Low' },
      reply: null,
      messages: [
        {
          senderId: ananyaId,
          message:
            'Hi Kavya, you can update your email under Profile > Contact Details. Confirmation links go to both addresses and all ticket history remains intact.',
          isInternal: false,
        },
      ],
      feedback: {
        rating: 5,
        comments: 'Clear instructions.',
      },
    },
    {
      ticketNumber: 'TKT-1009',
      subject: 'General inquiry about annual team plans',
      description:
        'Do you offer annual billing discounts for teams with more than 25 support seats?',
      category: 'Other',
      priority: 'Low',
      status: 'Closed',
      customerId: aaravId,
      assignedAgentId: priyaId,
      createdAt: daysAgo(7),
      resolvedAt: daysAgo(6),
      prediction: {
        predictedCategory: 'Billing', // Realistic subtle boundary example
        categoryConfidence: 0.68,
        predictedPriority: 'Low',
        priorityConfidence: 0.86,
        sentiment: 'Neutral',
        sentimentConfidence: 0.82,
        summary: 'Prospective inquiry asking about annual billing options for 25+ support seats.',
        escalationFlag: false,
        escalationReason: null,
        recommendedAgentId: priyaId,
      },
      corrected: { category: 'Other', priority: 'Low' },
      reply: null,
      messages: [
        {
          senderId: priyaId,
          message:
            'Hi Aarav, thanks for your interest! Our sales operations team has shared the team licensing sheet directly with you.',
          isInternal: false,
        },
      ],
    },
  ];

  for (const spec of ticketSpecs) {
    const categoryId = catByName.get(spec.category) ?? catByName.get('Other')!;
    const [inserted] = await db
      .insert(tickets)
      .values({
        ticketNumber: spec.ticketNumber,
        subject: spec.subject,
        description: spec.description,
        categoryId,
        priority: spec.priority,
        status: spec.status,
        customerId: spec.customerId,
        assignedAgentId: spec.assignedAgentId,
        dueAt: new Date(spec.createdAt.getTime() + 24 * 60 * 60 * 1000),
        resolvedAt: spec.resolvedAt,
        createdAt: spec.createdAt,
        updatedAt: spec.resolvedAt ?? spec.createdAt,
      })
      .returning();

    await db.insert(aiPredictions).values({
      ticketId: inserted.id,
      predictedCategory: spec.prediction.predictedCategory,
      categoryConfidence: spec.prediction.categoryConfidence,
      predictedPriority: spec.prediction.predictedPriority,
      priorityConfidence: spec.prediction.priorityConfidence,
      sentiment: spec.prediction.sentiment,
      sentimentConfidence: spec.prediction.sentimentConfidence,
      summary: spec.prediction.summary,
      escalationFlag: spec.prediction.escalationFlag,
      escalationReason: spec.prediction.escalationReason,
      recommendedAgentId: spec.prediction.recommendedAgentId,
      modelVersion: 'gemini-helium',
      agentCorrectedCategory: spec.corrected?.category ?? null,
      agentCorrectedPriority: spec.corrected?.priority ?? null,
      correctedById: spec.corrected ? spec.assignedAgentId : null,
      correctedAt: spec.corrected ? spec.resolvedAt ?? new Date() : null,
      createdAt: spec.createdAt,
    });

    if (spec.reply) {
      const refId = articleIdByTitle.get(spec.reply.sourceTitle) ?? null;
      await db.insert(suggestedReplies).values({
        ticketId: inserted.id,
        generatedText: spec.reply.text,
        sourceArticlesJson: JSON.stringify(
          refId
            ? [{ id: refId, title: spec.reply.sourceTitle, score: spec.reply.score }]
            : [],
        ),
        insufficientInfo: false,
        agentApproved: false,
      });
    }

    for (const msg of spec.messages) {
      await db.insert(ticketMessages).values({
        ticketId: inserted.id,
        senderId: msg.senderId,
        message: msg.message,
        isInternal: msg.isInternal,
        createdAt: new Date(spec.createdAt.getTime() + 2 * 60 * 60 * 1000),
      });
    }

    if (spec.feedback) {
      await db.insert(feedback).values({
        ticketId: inserted.id,
        customerId: spec.customerId,
        rating: spec.feedback.rating,
        comments: spec.feedback.comments,
      });
    }

    await db.insert(auditLogs).values({
      userId: spec.customerId,
      ticketId: inserted.id,
      action: 'TICKET_CREATED',
      details: `Ticket ${spec.ticketNumber} created with priority ${spec.priority}.`,
      createdAt: spec.createdAt,
    });
  }

  // Add a few notifications for the workspace owner admin once they sign in,
  // or attach on first login if not present.
  const owner = await db
    .select()
    .from(users)
    .where(eq(users.email, 'sohamjmore307@gmail.com'))
    .limit(1);
  if (owner.length > 0) {
    await db.insert(notifications).values({
      userId: owner[0].id,
      type: 'high_priority',
      message: 'TKT-1001 flagged for escalation: Duplicate payment for ₹999 subscription.',
      isRead: false,
    });
  }
}
