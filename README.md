# SatyaVote AI — AI-Assisted Election Information Verification Platform

> **Engineering Prototype — Human-in-the-Loop Election Verification System**  
> Built with Next.js 16 (App Router), React 19, Auth.js v5, Prisma ORM, and Supabase PostgreSQL.

SatyaVote AI helps citizens submit election-related links, text claims, and flyers/posters for structured claim decomposition, SSRF-hardened source retrieval, evidence-grounded provisional AI evaluation, and mandatory accredited human reviewer adjudication before public publication.

**Governing Principle:** AI outputs remain provisional (`AI_SUGGESTED`). Human reviewers retain final publication authority (`PUBLISHED`). Claims lacking retrieved evidence remain `UNVERIFIED`.

---

## 1. Key Capabilities

- **Authorized Intake & Citizen Privacy**: Citizen `SUBMITTER` accounts upload links, text claims, or validated JPG/PNG/WEBP images (stored in private object storage outside PostgreSQL, never exposed publicly). Private/pending submissions are strictly isolated by ownership and role.
- **Evidence Provenance Pipeline**: Search results from ECI/PIB/fact-checkers/web are treated strictly as discovery leads until retrieved through the SSRF-pinned fetch layer, checked for exact publisher hostname authenticity, extracted via Cheerio, and hashed via SHA-256 over retrieved text.
- **Live Deterministic Scoring Reconciliation**: LLM judgement references validated database `Evidence` IDs and is bounded conservatively by `computeClaimScoreAndVerdict()` (`lib/scoring/score.js`) based on retrieval status, source authority, source independence, freshness, and conflicts.
- **Durable Background Processing**: Persistent PostgreSQL `PipelineJob` queue with idempotency keys, atomic leases, exponential backoff retries, stale recovery, and optional Inngest Event API dispatch.
- **Human Review Workbench & Audit Ledger**: DB-paginated priority queue (`/reviewer`), optimistic `version` locking against concurrent edits, mandatory evidence gates on categorical approvals, and append-only `ReviewAction` + `AuditLog` tracking.
- **Honest Public Analytics (`/analytics`)**: Aggregates strictly non-demo PostgreSQL observations (distinguishing total submissions, extracted/reviewed/published claims, pipeline failures, and retrieval failures; reporting `Insufficient data` when zero reviewed observations exist).

---

## 2. Quickstart — Local Development Setup

### Prerequisites
- Node.js v20+
- PostgreSQL (Supabase Transaction Pooler + Direct connection URLs)

### Installation & Setup
1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill your Supabase `DATABASE_URL` / `DIRECT_URL`, `AUTH_SECRET` (>= 32 chars), and API keys (`GEMINI_API_KEY`, `SEARCH_API_KEY`, `GOOGLE_FACTCHECK_API_KEY`, `STORAGE_URL`, `STORAGE_KEY`).
3. **Apply schema migration & generate Prisma Client**:
   ```bash
   npx prisma validate
   npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/202611300001_production_integrity_hardening/migration.sql
   npx prisma generate
   ```
4. **Optional idempotent dev seed (never runs in production)**:
   ```bash
   ALLOW_DEV_SEED=true npm run db:seed
   ```
5. **Start the server**:
   ```bash
   npm run dev
   ```

---

## 3. Running Tests, Lint & Build

```bash
# Run all 12 automated verification suites (offline deterministic mock mode)
USE_MOCKS=true npm test

# Build & lint checks
npm run lint
npm run build
```

Detailed test suites cover RBAC/registration (`rbac.test.js`), submission validation (`submissions.test.js`), extraction (`claim-extraction.test.js`), evidence gathering (`evidence-gathering.test.js`), image analysis (`image-analysis.test.js`), scoring (`scoring-judgement.test.js`), human review concurrency & evidence gates (`human-review.test.js`), duplicate detection (`duplicate-claims.test.js`), analytics/i18n (`analytics-multilingual.test.js`), API authorization/non-leakage (`authorization-security.test.js`), real provenance/scoring reconciliation (`evidence-provenance.test.js`), and durable jobs/storage/SSRF (`pipeline-storage-ssrf.test.js`).

---

## 4. Deployment Configuration (Vercel + Supabase)

Set these environment variables in Vercel before production deployment:
- `DATABASE_URL` & `DIRECT_URL` (Supabase pooler + direct URL)
- `AUTH_SECRET` (required, minimum 32 random chars; production fails closed without it)
- `AUTH_TRUST_HOST="true"`
- `USE_MOCKS="false"` (production rejects `USE_MOCKS=true`)
- `GEMINI_API_KEY`, `SEARCH_API_KEY`, `GOOGLE_FACTCHECK_API_KEY`
- `STORAGE_URL`, `STORAGE_KEY`, `STORAGE_BUCKET` (private Supabase Storage bucket for binary image uploads)
- Optional: `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (defaults cleanly to shared Supabase PostgreSQL `RateLimitBucket`), `INNGEST_EVENT_KEY`, `CRON_SECRET`

---

## 5. Known Limitations & Architecture Docs

- See [`docs/architecture.md`](docs/architecture.md) for the complete system diagram, **API Authorization Matrix**, evidence provenance flow, durable job lifecycle, and SQL rollback steps.
- See [`docs/security-review.md`](docs/security-review.md) for security controls and explicit limitations (including absence of AV binary scanning and reliance on configured object storage / API keys for live binary uploads and reverse-image lookups).
- See [`docs/evaluation-report.md`](docs/evaluation-report.md) for benchmark scope vs live evaluation caveats.
