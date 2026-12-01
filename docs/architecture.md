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
|                VERIFICATION PIPELINE V2 (lib/pipeline/orchestrator.js)   |
|  1. CONTENT_EXTRACTION / IMAGE_ANALYSIS + English-Only Language Gate   |
|     + Strict Election Scope Auto-Rejection (text + OCR/visual forensics;  |
|       userProvidedHint isolated from scope approval)                    |
|  2. CLAIM_EXTRACTION (claim-extraction.v2 -> Atomic SPO/Entities;      |
|     Zero 250-char fallback synthesis -> safe IN_REVIEW on empty/fail)  |
|  3. EMBEDDING_GENERATION (gemini-embedding-001; disabled on failure)    |
|  4. KNOWLEDGE_REUSE (Model/dim/jurisdiction/evidence/freshness match)  |
|  5. EVIDENCE_GATHERING + 8-Concept Assessment (lib/evidence/assess.js) |
|     Entity/Date/Location Queries -> SSRF Retrieval -> Extraction ->    |
|     Semantic Relevance -> Entailment -> Cluster Independence -> Auth    |
|  6. AI_JUDGEMENT -> Authoritative Deterministic Verdict Arbitration    |
|     (lib/scoring/score.js) -> single-source <= 0.74 cap + confidenceMeta|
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

| Endpoint | Anonymous | SUBMITTER | REVIEWER | Rate Limit Policy |
|---|---|---|---|---|
| `POST /api/auth/register` | Allowed (creates `SUBMITTER` only) | Allowed | Allowed | `REGISTER` (5 / 15m per IP) |
| `POST /api/submissions` | `401 Unauthorized` | Allowed (`submitterId = user.id`) | Allowed | `UPLOAD` (10 / 60s) or `SUBMISSION` (15 / 60s) |
| `GET /api/submissions` | `401 Unauthorized` | Own submissions only (`page <= 50`) | Workflow statuses only | `SUBMISSION` (15 / 60s) |
| `GET /api/submissions/[id]` | `PUBLISHED` sanitized view only (`401` otherwise) | Own submission (`404` for other/missing IDs) | Workflow-eligible only (`403` on raw drafts) | Authenticated session |
| `GET /api/submissions/[id]/image` | `401 Unauthorized` | Owner only (`404` otherwise) | Workflow-eligible only | Authenticated session |
| `GET /api/submitter/submissions` | `401 Unauthorized` | Own paginated submissions | `403 Forbidden` | `SUBMISSION` (15 / 60s) |
| `POST /api/pipeline/run` | `401 Unauthorized` | Own `RECEIVED`/`FAILED` retry only (`force` blocked `403`) | Stalled/failed only (blocked on `PUBLISHED`/`REJECTED`) | `PIPELINE` (6 / 60s per user & IP) |
| `POST /api/pipeline/worker` | `401` unless valid `CRON_SECRET` Bearer | `401` without `CRON_SECRET` | `401` without `CRON_SECRET` | `CRON_SECRET` |
| `POST /api/claims/check-duplicates` | `401 Unauthorized` | Allowed (`REVIEWER`/`SUBMITTER`) | Allowed | `SUBMISSION` (15 / 60s) |
| `POST /api/submissions/link-duplicate` | `401 Unauthorized` | Allowed (`submitterId = user.id`) | `403 Forbidden` | `SUBMISSION` (15 / 60s) |
| `GET /api/claims/[id]/support` | Public count only | Allowed (incl. own vote) | Allowed | `PUBLIC_CLAIMS` (60 / 60s) |
| `POST / DELETE /api/claims/[id]/support` | `401 Unauthorized` | Allowed (1 vote per user/claim) | Allowed | `SUPPORT` (30 / 60s) |
| `GET /api/reviewer/queue` | `401 Unauthorized` | `403 Forbidden` | Allowed (DB paginated) | `REVIEWER` (60 / 60s) |
| `GET / PATCH /api/reviewer/duplicates` | `401 Unauthorized` | `403 Forbidden` | Allowed (`CONFIRM`/`UNLINK`/`DISMISS`) | `REVIEWER` (60 / 60s) |
| `GET /api/reviewer/claims/[id]` | `401 Unauthorized` | `403 Forbidden` | Allowed | `REVIEWER` (60 / 60s) |
| `POST /api/reviewer/claims/[id]/adjudicate` | `401 Unauthorized` | `403 Forbidden` | Allowed (version lock + evidence gate) | `REVIEWER` (60 / 60s) |
| `GET /api/claims` | Public (`finalVerdict & publishedAt != null`) | Public | Public | `PUBLIC_CLAIMS` (60 / 60s) |
| `GET /api/analytics` | Public (non-demo observations only) | Public | Public | `PUBLIC_ANALYTICS` (60 / 60s) |

---

## 3. Evidence Provenance Flow (`lib/integrations/provenance.js`)

1. **Discovery Lead Acquisition**: Search providers (Tavily/Brave/Google Fact Check) return candidate URLs and metadata.
2. **Hostname & Lookalike Verification (`config/sources.js`)**: For ECI/PIB searches, resolved hostnames are checked strictly against official domains (`eci.gov.in`, `pib.gov.in`, state CEO portals). Impersonation/lookalike domains (`eci-gov-in.example.com`, `eci.gov.in.attacker.example`, `fakepib.in`) are rejected.
3. **SSRF-Safe Retrieval (`lib/security/ssrf.js`)**: `safeFetch` validates scheme, port, credentials, and DNS with a 3s timeout, then pins the TCP/TLS socket `lookup` callback to the validated IP while validating redirects hop-by-hop and enforcing streamed byte ceilings.
4. **Content Extraction & Hashing**: Cheerio extracts the article body and relevant passage (`exactPassage`), reads publication dates ONLY when present in metadata tags, and computes `contentHash = SHA-256(canonicalUrl | actualHostname | retrievedText)`.
5. **Failure Honesty**: If retrieval fails (`404`, network error, timeout, unsupported MIME, empty text), `retrievalStatus` is stored as `DISCOVERED_UNRETRIEVED` or `FETCH_FAILED`, `contentHash` remains `null`, and `assessedStance` is forced to `UNAVAILABLE` so unretrieved leads never influence scoring.
6. **8-Concept Evidence Separation (`lib/evidence/assess.js`)**:
   - Explicitly evaluates Discovery vs Retrieval vs Extraction (`EXTRACTED` | `PARTIAL` | `EMPTY` | `UNAVAILABLE`) vs Semantic Relevance (`HIGHLY_RELEVANT` | `RELEVANT` | `PARTIALLY_RELEVANT` | `IRRELEVANT`) vs Logical Entailment (`SUPPORTS` | `CONTRADICTS` | `NEUTRAL` | `INSUFFICIENT` | `IRRELEVANT` | `UNAVAILABLE`) vs Syndicated/Wire Cluster Independence (`Jaccard >= 0.72`) vs Subject Authority vs Temporal/Jurisdiction Match (`jurisdictionMatch`, `temporalMatch`).
   - Google Fact Check (`lib/integrations/factcheck.js`) scores `claimReviewed` against the submitted claim (`scoreFactCheckMatch`), downgrading `TOPIC_ONLY` / year / jurisdiction / inverted-negation hits to neutral discovery context.
7. **Authoritative Deterministic Verdict Arbitration (`lib/scoring/score.js`)**:
   - Step 5 runs `reconcileJudgementWithDeterministicScoring()`, strips invalid/unretrieved IDs, merges strictly validated passage hints only on retrieved relevant items, enforces conservative guardrails (zero evidence -> `UNVERIFIED`; irrelevant/unretrieved only -> `UNVERIFIED`; single low-authority/partisan source -> `UNVERIFIED`; single authoritative source capped `<= 0.74` below `highConfidence = 0.80`; conflicting fact-checkers/official notices -> `UNVERIFIED`/`NEEDS_CONTEXT`; recycled imagery requires demonstrated caption/date contradiction to trigger `MISLEADING`), removes artificial confidence floors, and emits `confidenceMeta` with explicit factor breakdowns. LLM never overrides deterministic safety rules.

---

## 4. Pipeline Job Lifecycle, Lease Fencing & Scheduling (`lib/pipeline/queue.js`)

- **Job States (`PipelineJobStatus`)**: `PENDING` -> `RUNNING` -> `COMPLETED` | `FAILED` (exponential backoff `2^attempt * 15s`) -> `DEAD_LETTER` (after `maxAttempts = 3`).
- **Lease Ownership & Fencing**: Workers claim jobs atomically and carry a unique `lockOwner` (`workerId`). Completion, retry/failure transitions, and orchestrator final submission updates all check `lockOwner === workerId && status === "RUNNING"`, preventing a stalled/expired worker from overwriting a newer worker's state (`LEASE_LOST`).
- **Step States (`PipelineRunStatus`)**: `PENDING` -> `RUNNING` -> `COMPLETED` | `FAILED` tracked per `(submissionId, step, attempt)` unique key.
- **Recovery & Scheduling**: `GET`/`POST /api/pipeline/worker` drains due/stale jobs via `recoverPendingPipelineJobs()`. Scheduled cron is wired in `vercel.json` (`0 0 * * *`, adaptable to `*/5 * * * *` on Vercel Pro).
- **Providers**: Defaults to PostgreSQL (`POSTGRES_QUEUE`). Uses Inngest only when BOTH `INNGEST_EVENT_KEY` and explicit consumer flag `INNGEST_CONSUMER_ENABLED="true"` are configured.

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
