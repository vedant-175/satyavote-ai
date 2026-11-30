# System Architecture & Specifications — SatyaVote AI

## 1. High-Level Architecture

```
+-----------------------------------------------------------------------+
|                       Next.js 16 Frontend (App Router)                |
|  /submit • /dashboard • /result/[id] • /reviewer • /claims • /analytics|
+-----------------------------------+-----------------------------------+
                                    | HTTPS + Auth.js JWT (DB tokenVersion synced)
+-----------------------------------v-----------------------------------+
|                     Next.js Server & Authorization Layer              |
|  RBAC Guards (lib/security/rbac.js) • Zod Schemas • Pinned SSRF Guard |
|  Distributed Rate Limiter (Upstash Redis -> Postgres RateLimitBucket) |
|  Private Image Proxy (/api/submissions/[id]/image)                    |
+--------+--------------------------+-------------------------+---------+
         |                          |                         |
         | Upload Binary            | Enqueue Durable Job     | Read/Write
         v                          v                         v
+-------------------+   +-------------------------+   +-----------------+
| Object Storage    |   | Durable Job Queue       |   | Supabase PG     |
| Supabase Storage  |   | PipelineJob Table       |   | Prisma ORM      |
| (Private Bucket)  |   | (+ Optional Inngest)    |   | AuditLog/Claims |
+-------------------+   +------------+------------+   +--------+--------+
                                     |                         ^
                                     v                         |
+-----------------------------------------------------------------------+
|                VERIFICATION PIPELINE (lib/pipeline/orchestrator.js)   |
|  1. CONTENT_EXTRACTION / IMAGE_ANALYSIS (Pinned safeFetch / Vision OCR)|
|  2. CLAIM_EXTRACTION (Structured JSON LLM -> Atomic checkable claims) |
|  3. EMBEDDING_GENERATION (gemini-embedding-001; disabled on failure)  |
|  4. KNOWLEDGE_REUSE (Model/dim/jurisdiction/evidence/freshness match) |
|  5. EVIDENCE_GATHERING (ECI/PIB hostname verification + real page     |
|     retrieval -> exactPassage + SHA-256 contentHash + independence)   |
|  6. AI_JUDGEMENT -> Layer 3-5 Evidence ID validation + deterministic  |
|     scoring reconciliation -> provisional status AI_SUGGESTED         |
+------------------------------------+----------------------------------+
                                     v
+-----------------------------------------------------------------------+
|               Accredited Human Reviewer Desk (/reviewer)              |
|  DB Pagination • Evidence Gate • Optimistic Version Lock • AuditLog  |
+------------------------------------+----------------------------------+
                                     v
                        PUBLISHED Public Claims Ledger
```

---

## 2. API Authorization Matrix

Every sensitive endpoint enforces authorization inside the server handler or its backing service layer (middleware is defense-in-depth only).

| Endpoint | Anonymous | SUBMITTER | REVIEWER | ADMIN | Rate Limit Policy |
|---|---|---|---|---|---|
| `POST /api/auth/register` | Allowed (creates `SUBMITTER` only) | Allowed | Allowed | Allowed | `REGISTER` (5 / 15m per IP) |
| `POST /api/submissions` | `401 Unauthorized` | Allowed (`submitterId = user.id`) | `403 Forbidden` | Allowed | `UPLOAD` (10 / 60s) or `SUBMISSION` (15 / 60s) |
| `GET /api/submissions` | `401 Unauthorized` | Own submissions only (`page <= 50`) | Workflow statuses only | All (paginated) | `SUBMISSION` (15 / 60s) |
| `GET /api/submissions/[id]` | `PUBLISHED` sanitized view only (`401` otherwise) | Own submission (`404` for other/missing IDs) | Workflow-eligible only (`403` on raw drafts) | Full access | Authenticated session |
| `GET /api/submissions/[id]/image` | `401 Unauthorized` | Owner only (`404` otherwise) | Workflow-eligible only | Allowed | Authenticated session |
| `GET /api/submitter/submissions` | `401 Unauthorized` | Own paginated submissions | `403 Forbidden` | Own submissions | `SUBMISSION` (15 / 60s) |
| `POST /api/pipeline/run` | `401 Unauthorized` | Own `RECEIVED`/`FAILED` retry only (`force` blocked `403`) | Stalled/failed only (blocked on `PUBLISHED`/`REJECTED`) | Unfinalized recovery only | `PIPELINE` (6 / 60s per user & IP) |
| `POST /api/pipeline/worker` | `401` unless valid `CRON_SECRET` Bearer | `403 Forbidden` | `403 Forbidden` | Allowed | `CRON_SECRET` / `ADMIN` |
| `GET /api/reviewer/queue` | `401 Unauthorized` | `403 Forbidden` | Allowed (DB paginated) | Allowed | `REVIEWER` (60 / 60s) |
| `GET /api/reviewer/claims/[id]` | `401 Unauthorized` | `403 Forbidden` | Allowed | Allowed | `REVIEWER` (60 / 60s) |
| `POST /api/reviewer/claims/[id]/adjudicate` | `401 Unauthorized` | `403 Forbidden` | Allowed (version lock + evidence gate) | Allowed | `REVIEWER` (60 / 60s) |
| `GET /api/admin/*`, `PATCH /api/admin/*` | `401 Unauthorized` | `403 Forbidden` | `403 Forbidden` | Allowed | `ADMIN` (60 / 60s) |
| `GET /api/claims` | Public (`finalVerdict & publishedAt != null`) | Public | Public | Public | `PUBLIC_CLAIMS` (60 / 60s) |
| `GET /api/analytics` | Public (non-demo observations only) | Public | Public | Public | `PUBLIC_ANALYTICS` (60 / 60s) |

---

## 3. Evidence Provenance Flow (`lib/integrations/provenance.js`)

1. **Discovery Lead Acquisition**: Search providers (Tavily/Brave/Google Fact Check) return candidate URLs and metadata.
2. **Hostname & Lookalike Verification (`config/sources.js`)**: For ECI/PIB searches, resolved hostnames are checked strictly against official domains (`eci.gov.in`, `pib.gov.in`, state CEO portals). Impersonation/lookalike domains (`eci-gov-in.example.com`, `eci.gov.in.attacker.example`, `fakepib.in`) are rejected.
3. **SSRF-Safe Retrieval (`lib/security/ssrf.js`)**: `safeFetch` validates scheme, port, credentials, and DNS with a 3s timeout, then pins the TCP/TLS socket `lookup` callback to the validated IP while validating redirects hop-by-hop and enforcing streamed byte ceilings.
4. **Content Extraction & Hashing**: Cheerio extracts the article body and relevant passage (`exactPassage`), reads publication dates ONLY when present in metadata tags, and computes `contentHash = SHA-256(canonicalUrl | actualHostname | retrievedText)`.
5. **Failure Honesty**: If retrieval fails (`404`, network error, timeout, unsupported MIME, empty text), `retrievalStatus` is stored as `DISCOVERED_UNRETRIEVED` or `FETCH_FAILED`, `contentHash` remains `null`, and `stance` is forced to `NEUTRAL` so unretrieved snippets never influence scoring.
6. **Live Deterministic Reconciliation (`lib/scoring/score.js`)**:
   - Step 5 persists `Evidence` rows first, supplies real database IDs to the LLM judgement prompt, validates returned `usedEvidenceIds` against DB rows, runs `computeClaimScoreAndVerdict()`, caps confidence conservatively by retrieved authority/independence/freshness, and forces `UNVERIFIED` when usable retrieved evidence is absent or conflicting.

---

## 4. Pipeline Job Lifecycle & Idempotency (`lib/pipeline/queue.js`)

- **Job States (`PipelineJobStatus`)**: `PENDING` -> `RUNNING` -> `COMPLETED` | `FAILED` (exponential backoff `2^attempt * 15s`) -> `DEAD_LETTER` (after `maxAttempts = 3`).
- **Step States (`PipelineRunStatus`)**: `PENDING` -> `RUNNING` -> `COMPLETED` | `FAILED` tracked per `(submissionId, step, attempt)` unique key.
- **Recovery**: Stale `RUNNING` leases (> 3 minutes) and due `FAILED` retries can be reclaimed atomically via `recoverPendingPipelineJobs()` (`/api/pipeline/worker` or authorized detail recovery).
- **Providers**: Uses Inngest Cloud when `INNGEST_EVENT_KEY` is configured; otherwise persists and executes via the Supabase PostgreSQL `PipelineJob` queue (`provider: "POSTGRES_QUEUE"`).

---

## 5. Database Migration & Rollback Guide

- Migration file: `prisma/migrations/202611300001_production_integrity_hardening/migration.sql` (additive `ADD COLUMN IF NOT EXISTS` and `CREATE TABLE IF NOT EXISTS` only — preserves all existing data).
- Rollback file: `prisma/migrations/202611300001_production_integrity_hardening/rollback.sql`.
- Apply safely to target database:
  ```bash
  npx prisma validate
  npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/202611300001_production_integrity_hardening/migration.sql
  npx prisma generate
  ```
- Emergency rollback:
  ```bash
  npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/202611300001_production_integrity_hardening/rollback.sql
  ```
