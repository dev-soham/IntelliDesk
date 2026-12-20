# IntelliDesk — AI-Powered Customer Support System

IntelliDesk is a full-stack customer support helpdesk that automates ticket triage, sentiment analysis, knowledge-base retrieval, and response drafting while keeping support agents in full control of every customer reply.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [Features](#3-features)
4. [Technology Stack](#4-technology-stack)
5. [System Architecture](#5-system-architecture)
6. [Database Schema & ER Diagram](#6-database-schema--er-diagram)
7. [AI / ML Methodology](#7-ai--ml-methodology)
8. [Screenshots & Demo](#8-screenshots--demo)
9. [API Documentation](#9-api-documentation)
10. [Installation Instructions](#10-installation-instructions)
11. [Environment Configuration](#11-environment-configuration)
12. [Future Improvements](#12-future-improvements)

---

## 1. Project Overview

Companies receive hundreds or thousands of support requests daily. IntelliDesk provides a unified, role-based workspace for **Customers**, **Support Agents**, and **Administrators** backed by **PostgreSQL** and **Gemini AI** to:

1. Accept customer support tickets with optional file attachments.
2. Automatically analyse ticket content and conversation context.
3. Predict category (`Technical`, `Billing`, `Account`, `Delivery`, `Refund`, `Product`, `Other`) with calibrated confidence scores.
4. Estimate urgency/priority (`Critical`, `High`, `Medium`, `Low`) combined with deterministic escalation rules.
5. Detect customer sentiment (`Positive`, `Neutral`, `Negative`).
6. Generate concise summaries of tickets and long message threads.
7. Draft polite, grounded replies using published knowledge-base articles (RAG).
8. Cite source articles for human review—drafts never auto-send.
9. Track agent assignments, private internal notes, ticket history, and post-resolution feedback.
10. Provide separate operational analytics and AI model performance reports (including precision, recall, F1-score, and a live confusion matrix).

---

## 2. Problem Statement

Manually reading every incoming support ticket, determining its category and urgency, identifying frustrated customers, searching internal docs, and writing consistent responses creates bottlenecks and slows down resolution times.

**Example scenario:**

> *"I have been charged ₹999 twice for my subscription, but I only received one subscription. Please resolve this issue immediately."*

IntelliDesk analyses the ticket and produces:

- **Predicted Category:** `Billing` (`96%` confidence — high confidence)
- **Predicted Priority:** `High` (escalation rule triggered: urgent duplicate payment)
- **Sentiment:** `Negative`
- **Summary:** Customer reports being charged ₹999 twice for a single subscription and requests urgent reversal.
- **Suggested Reply:** Polite draft grounded in the *"How to request a refund for duplicate payments"* article, held for agent approval.

---

## 3. Features

### Role-Based Workspaces

| Role | Capabilities |
| :--- | :--- |
| **Customer** | Sign in with Google, create support tickets, upload attachments (up to 2 MB), view only their own tickets, reply to agents, reopen resolved tickets, browse published KB articles, and submit 1–5 star feedback after resolution. |
| **Support Agent** | View ticket queue, filter/search/sort tickets, accept or reassign tickets, view AI analysis & escalation alerts, confirm or correct AI predictions, draft/edit/approve RAG replies, post public replies or private internal notes, and resolve/reopen tickets. |
| **Administrator** | All agent capabilities plus managing users (pre-provisioning accounts, updating roles/departments, activating/deactivating accounts), managing categories & SLA targets, creating/editing/publishing KB articles, and viewing AI model performance analytics & confusion matrices. |

### Seven Core Modules

1. **Authentication & User Management** — Firebase Google Sign-In with server-side ID token verification (`firebase-admin`), role-based middleware, account activation/deactivation, pre-provisioned agent accounts, and profile editing.
2. **Ticket Management** — Full CRUD, UUID public identifiers, `TKT-1001` display numbers, live search, status/priority/category/queue filters, sorting, assignment, ticket history/audit logs, private internal notes (`is_internal`), safe attachment upload/download, reopening, and customer feedback.
3. **AI Ticket Classification** — Automated category, priority, sentiment, and summary extraction with confidence bands, escalation risk detection, duplicate ticket matching (scoped per customer), and smart agent recommendation based on department match and active workload.
4. **AI Response Recommendation (RAG)** — Knowledge base browser and editor with hybrid retrieval combining semantic embeddings (`gemini-embedding-2`) and smoothed TF-IDF cosine similarity. Drafted replies cite matched source articles, explicitly flag missing details, and always require agent approval.
5. **Agent Dashboard** — High-density overview metrics strip, searchable queue table, and a two-column ticket detail workspace pairing the conversation timeline with AI triage and RAG controls.
6. **Analytics Dashboard** — Separate tabs for **Operational Performance** (7-day volume, sentiment/category/priority distributions, average resolution time, customer ratings, agent performance table) and **AI Model Performance** (accuracy, overrides, confidence bands, per-category precision/recall/F1, confusion matrix, recent corrections log).
7. **In-App Notifications** — Event-driven notifications for ticket creation, assignments, public replies, high/critical priority arrivals, escalations, resolutions, and reopenings with unread counts and mark-all-read controls.

---

## 4. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons |
| **Backend** | Node.js, Express 4, TypeScript (`tsx`) |
| **Database & ORM** | PostgreSQL, Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`) |
| **Authentication** | Firebase Authentication (Google Sign-In) & Firebase Admin SDK |
| **AI & NLP** | Gemini API (`@google/genai` Interactions API — `gemini-helium`), Embeddings (`gemini-embedding-2`), custom TF-IDF & cosine similarity engine |
| **Testing** | Node.js built-in test runner (`node:test`, `node:assert/strict`) via `tsx --test` |
| **Charts** | Custom responsive SVG/CSS charts with tabular numerals (`JetBrains Mono`) |

---

## 5. System Architecture

```mermaid
flowchart LR
  Client[React 19 + Tailwind UI] -->|Bearer ID Token| API[Express REST API]
  API --> Auth[Firebase Admin Token Verifier & RBAC]
  Auth --> Routes[Tickets / KB / Analytics / Admin Routes]
  Routes --> DB[(PostgreSQL via Drizzle ORM)]
  Routes --> ML[Pure ML & RAG Engine<br/>src/lib/ml.ts]
  Routes --> AI[Gemini Server Service<br/>src/lib/gemini.ts]
  AI --> Gemini[Gemini API<br/>gemini-helium & gemini-embedding-2]
```

### Repository Structure

```text
.
├── docs/
│   └── screenshots/          # README screenshots
├── server.ts                 # Express entry point (API + Vite middleware / dist)
├── src/
│   ├── App.tsx               # App shell, navigation, auth state, view routing
│   ├── index.css             # Tailwind CSS v4 & typography tokens
│   ├── main.tsx              # React mount
│   ├── components/
│   │   ├── AdminSettingsView.tsx
│   │   ├── AnalyticsView.tsx
│   │   ├── Charts.tsx
│   │   ├── KnowledgeBaseView.tsx
│   │   ├── NewTicketModal.tsx
│   │   ├── NotificationsView.tsx
│   │   ├── ProfileView.tsx
│   │   ├── SignInView.tsx
│   │   ├── TicketDetailView.tsx
│   │   └── TicketListView.tsx
│   ├── db/
│   │   ├── drizzle.config.ts # Drizzle Kit PostgreSQL configuration
│   │   ├── index.ts          # Lazy pg.Pool connection pool
│   │   ├── schema.ts         # 11 normalized PostgreSQL tables & relations
│   │   └── seed.ts           # Idempotent starter categories, KB, and sample tickets
│   ├── lib/
│   │   ├── firebase.ts       # Client Firebase Auth & authFetch helper
│   │   ├── firebase-admin.ts # Server Firebase Admin verifier
│   │   ├── gemini.ts         # Interactions API triage, RAG drafts, summaries, embeddings
│   │   ├── ml.ts             # TF-IDF, cosine similarity, escalation, duplicates, metrics
│   │   ├── ml.test.ts        # Unit tests for ML & evaluation logic
│   │   ├── rbac.ts           # Pure role permissions & attachment validation
│   │   ├── rbac.test.ts      # Unit tests for RBAC & filename/MIME safety
│   │   └── types.ts          # Shared TypeScript interfaces
│   ├── middleware/
│   │   └── auth.ts           # Express requireAuth & requireRole middleware
│   └── server/
│       └── routes.ts         # Complete REST API implementation
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 6. Database Schema & ER Diagram

All 11 normalized tables live in `src/db/schema.ts`:

```mermaid
erDiagram
  users ||--o{ tickets : "creates (customer_id)"
  users ||--o{ tickets : "assigned (assigned_agent_id)"
  users ||--o{ ticket_messages : sends
  users ||--o{ notifications : receives
  users ||--o{ kb_articles : authors
  categories ||--o{ tickets : classifies
  categories ||--o{ kb_articles : organizes
  tickets ||--o{ ticket_messages : contains
  tickets ||--o{ attachments : stores
  tickets ||--o{ ai_predictions : analysed_by
  tickets ||--o{ suggested_replies : drafts
  tickets ||--o| feedback : rated_by
  tickets ||--o{ audit_logs : tracks

  users {
    serial id PK
    text uid UK
    text name
    text email UK
    text role
    text department
    boolean is_active
  }
  categories {
    serial id PK
    text name UK
    text description
    integer default_sla_hours
  }
  tickets {
    serial id PK
    uuid public_id UK
    text ticket_number UK
    text subject
    text description
    integer category_id FK
    text priority
    text status
    integer customer_id FK
    integer assigned_agent_id FK
  }
  ticket_messages {
    serial id PK
    integer ticket_id FK
    integer sender_id FK
    text message
    boolean is_internal
  }
  attachments {
    serial id PK
    integer ticket_id FK
    text file_name
    text mime_type
    integer size_bytes
    text content_base64
  }
  ai_predictions {
    serial id PK
    integer ticket_id FK
    text predicted_category
    real category_confidence
    text predicted_priority
    real priority_confidence
    text sentiment
    text summary
    boolean escalation_flag
    text model_version
    text agent_corrected_category
    text agent_corrected_priority
  }
  kb_articles {
    serial id PK
    text title
    text description
    text content
    integer category_id FK
    text tags
    text embedding_json
    boolean published
  }
  suggested_replies {
    serial id PK
    integer ticket_id FK
    text generated_text
    text source_articles_json
    boolean insufficient_info
    boolean agent_approved
  }
  notifications {
    serial id PK
    integer user_id FK
    integer ticket_id FK
    text type
    text message
    boolean is_read
  }
  feedback {
    serial id PK
    integer ticket_id UK
    integer customer_id FK
    integer rating
    text comments
  }
  audit_logs {
    serial id PK
    integer user_id FK
    integer ticket_id FK
    text action
    text details
  }
```

Key design choices:
- Every reply is stored as a separate `ticket_messages` record with `is_internal` separating private staff notes from customer-visible messages (filtered server-side).
- Original AI predictions and `model_version` are preserved intact; agent corrections populate separate columns (`agent_corrected_category`, `agent_corrected_priority`) so historical performance can always be audited.
- Tickets use both internal numeric IDs and public UUIDs (`public_id`) plus human-readable codes (`TKT-1001`).

---

## 7. AI / ML Methodology

### 1. Classification, Priority, Sentiment & Summarisation
- Incoming tickets are processed server-side via the Gemini Interactions API (`gemini-helium`) using a strict JSON response schema to output `predictedCategory`, `categoryConfidence`, `predictedPriority`, `priorityConfidence`, `sentiment`, `sentimentConfidence`, `summary`, `escalationFlag`, and `escalationReason`.
- Deterministic business rules in `src/lib/ml.ts` layer on top of the model to catch critical security breaches, outages, legal/chargeback threats, and duplicate payments.

### 2. Confidence Threshold Calibration
| Confidence Band | System Behaviour |
| :--- | :--- |
| **90–100%** | High confidence — shown prominently for quick confirmation |
| **70–89%** | Review suggested — agent verifies category and priority before replying |
| **Below 70%** | Uncertain — marked for manual classification |

### 3. Hybrid Knowledge-Base RAG Retrieval
- When an article is created or updated, its combined text (`title`, `description`, `tags`, `content`) is embedded with `gemini-embedding-2` and stored in PostgreSQL (`embedding_json`).
- At reply-drafting time, IntelliDesk computes a hybrid relevance score blending dense embedding cosine similarity (`0.65`) with smoothed TF-IDF lexical cosine similarity (`0.35`), automatically falling back to pure TF-IDF when embeddings are absent.
- The top matching published articles are passed into the reply generator, which must cite them, avoid inventing policies, and set `insufficientInfo: true` if coverage is partial. Drafts are **never auto-sent**.

### 4. Evaluation Metrics
Rather than tracking accuracy alone, `computeEvaluationMetrics()` computes live from agent-verified labels:
- **Overall category & priority accuracy**
- **Per-category Precision, Recall, and F1-score**
- **Confusion matrix** (actual rows vs. predicted columns)

### 5. Additional Intelligent Assists
- **Duplicate ticket detection:** Sparse TF-IDF cosine similarity scoped strictly to the same customer.
- **Smart agent recommendation:** Prefers active agents whose department matches the predicted category, breaking ties by lowest active ticket count.

---

## 8. Screenshots & Demo

### Desktop Landing & Sign-In (`1440×900`)
![IntelliDesk desktop landing and sign-in view](docs/screenshots/landing-desktop.png)

### Architecture Overview & Core Modules (`1440×900`)
![IntelliDesk workflow modules and footer](docs/screenshots/landing-modules.png)

### Responsive Mobile View (`390×844`)
<p align="left">
  <img src="docs/screenshots/landing-mobile.png" alt="IntelliDesk mobile responsive view" width="320" />
</p>

> **Note:** Authenticated workspace views (Ticket Queue, Ticket Detail with AI Copilot, Knowledge Base, Analytics & Confusion Matrix, Administration) require Google Sign-In and are protected by server-side RBAC. To capture screenshots of your authenticated workspace for your repository, sign in as an administrator and add them to `docs/screenshots/`.

---

## 9. API Documentation

Every protected endpoint requires `Authorization: Bearer <Firebase ID Token>`. Role permissions are enforced strictly on the server.

### Health
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Basic service health check |

### Authentication & Profile
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/profile` | Authenticated | Sync Firebase user, load profile & unread count |
| `PATCH` | `/api/auth/profile` | Authenticated | Update display name / department |

### Tickets
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tickets` | Authenticated | List permitted tickets (supports `search`, `status`, `priority`, `categoryId`, `assigned`, `scope`, `sort`) |
| `POST` | `/api/tickets` | Authenticated | Create ticket (optional attachment + auto AI triage) |
| `GET` | `/api/tickets/:id` | Owner / Staff | Ticket details by ID, UUID, or `TKT-*` number (internal notes stripped for customers) |
| `PATCH` | `/api/tickets/:id` | Agent / Admin | Update status, priority, category, or assignment |
| `POST` | `/api/tickets/:id/messages` | Owner / Staff | Post public reply or internal note (`isInternal` staff only) |
| `POST` | `/api/tickets/:id/assign` | Agent / Admin | Assign ticket to an agent |
| `POST` | `/api/tickets/:id/resolve` | Agent / Admin | Mark ticket as resolved |
| `POST` | `/api/tickets/:id/reopen` | Owner / Staff | Reopen a resolved or closed ticket |
| `POST` | `/api/tickets/:id/attachments` | Owner / Staff | Upload attachment (PNG, JPEG, WebP, PDF, TXT, CSV ≤ 2 MB) |
| `GET` | `/api/attachments/:id/download` | Owner / Staff | Authenticated attachment download (`Content-Disposition: attachment`) |
| `POST` | `/api/tickets/:id/feedback` | Owner / Admin | Submit or update 1–5 star rating after resolution |

### AI Engine
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/ai/tickets/:id/analyse` | Agent / Admin | Run Gemini classification, sentiment, escalation & duplicate checks |
| `GET` | `/api/ai/tickets/:id/prediction` | Agent / Admin | Fetch latest AI prediction |
| `POST` | `/api/ai/tickets/:id/correct` | Agent / Admin | Record verified category/priority without overwriting original prediction |
| `POST` | `/api/ai/tickets/:id/suggest-reply` | Agent / Admin | Retrieve KB articles and draft a grounded reply |
| `POST` | `/api/ai/tickets/:id/summarise` | Agent / Admin | Summarise the full ticket conversation |
| `POST` | `/api/ai/suggested-replies/:replyId/approve` | Agent / Admin | Approve/edit and send a suggested reply |

### Knowledge Base
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/articles` | Authenticated | List articles (published-only for customers & agents) |
| `GET` | `/api/articles/:id` | Authenticated | Read article details |
| `POST` | `/api/articles` | Admin | Create article & compute semantic embedding |
| `PATCH` | `/api/articles/:id` | Admin | Update article & refresh embedding |
| `DELETE` | `/api/articles/:id` | Admin | Delete article |

### Analytics, Administration & Notifications
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/analytics/overview` | Agent / Admin | Volume, category, priority, sentiment, resolution time & rating stats |
| `GET` | `/api/analytics/categories` | Agent / Admin | Category counts |
| `GET` | `/api/analytics/priorities` | Agent / Admin | Priority counts |
| `GET` | `/api/analytics/agents` | Agent / Admin | Per-agent assigned/resolved counts, resolution time & ratings |
| `GET` | `/api/analytics/ai-performance` | Admin | Accuracy, confidence bands, P/R/F1, confusion matrix & corrections |
| `GET` | `/api/categories` | Authenticated | List categories with SLA targets & ticket counts |
| `POST` / `PATCH` / `DELETE` | `/api/categories[/:id]` | Admin | Manage categories |
| `GET` | `/api/users/agents` | Agent / Admin | List active agents for assignment dropdown |
| `GET` / `POST` / `PATCH` | `/api/users[/:id]` | Admin | List, pre-provision, update roles, or deactivate accounts |
| `GET` | `/api/notifications` | Authenticated | List current user's notifications |
| `PATCH` | `/api/notifications/:id/read` | Authenticated | Mark one notification as read |
| `POST` | `/api/notifications/read-all` | Authenticated | Mark all notifications as read |

---

## 10. Installation Instructions

### Prerequisites
- Node.js 20+ (or 22+)
- A PostgreSQL database
- A Firebase project with Google Sign-In enabled (`firebase-applet-config.json`)
- A Gemini API key

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see section 11)
cp .env.example .env

# 3. Push the Drizzle schema to PostgreSQL
npx drizzle-kit push --config=src/db/drizzle.config.ts --force

# 4. Run unit tests for ML, RAG retrieval, and RBAC rules
npm test

# 5. Type-check and build for production
npm run lint
npm run build

# 6. Start the server (development)
npm run dev

# Or start in production mode
NODE_ENV=production npm start
```

The server listens on `http://localhost:3000`. On the first authenticated profile request, `src/db/seed.ts` idempotently seeds starter categories, sample support agents/customers, 6 knowledge-base articles, and sample tickets with AI predictions and corrections so the dashboards are immediately usable.

---

## 11. Environment Configuration

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI features) | Server-side Gemini API key used for ticket triage, summaries, reply drafting, and embeddings |
| `APP_URL` | Optional | Public URL where the app is hosted |
| `PORT` | Optional | HTTP port (defaults to `3000`) |
| `SQL_HOST` | Yes | PostgreSQL host or Cloud SQL Unix socket path |
| `SQL_USER` | Yes | PostgreSQL application user (read/write) |
| `SQL_PASSWORD` | Yes | PostgreSQL application user password |
| `SQL_DB_NAME` | Yes | PostgreSQL database name |
| `SQL_ADMIN_USER` | Migrations only | Privileged PostgreSQL user used by `drizzle-kit` |
| `SQL_ADMIN_PASSWORD` | Migrations only | Password for `SQL_ADMIN_USER` |

> Never commit `.env` files or API keys. Keep all secrets in server-side environment variables or your host's secret manager.

---

## 12. Future Improvements

- **Email & webhook notifications:** Background queue (e.g., BullMQ/Redis or Cloud Tasks) for email alerts on ticket updates and SLA breaches.
- **Native `pgvector` indexing:** Move cosine similarity search directly into PostgreSQL with `pgvector` HNSW indexes for large knowledge bases (10k+ articles).
- **Automated model feedback loop:** Export agent-verified corrections as labelled CSV/JSONL datasets for scheduled evaluation and prompt/classifier tuning.
- **SLA timers & escalation rules engine:** Configurable business-hours calendars and automated manager escalation when tickets approach SLA thresholds.
- **Multi-language support:** Automatic language detection, translation for agents, and localized KB retrieval.
- **Exportable reports:** One-click CSV and PDF exports for operational and AI accuracy reports.
