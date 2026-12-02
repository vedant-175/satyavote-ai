# SatyaVote AI — AI-Assisted Election Information Verification Platform

> **Human-in-the-Loop Election Verification Platform (India)**  
> Built with Next.js 16 (App Router, JavaScript/JSX), React 19, Auth.js v5, Prisma ORM, Supabase PostgreSQL, and Supabase Private Storage.

SatyaVote AI enables citizens to submit election-related news links, text claims, and flyers/posters for structured atomic claim decomposition, SSRF-pinned source retrieval, evidence-grounded provisional AI evaluation, and mandatory accredited human reviewer adjudication prior to public publication.

**Governing Principle:** AI outputs remain provisional (`AI_SUGGESTED`). Accredited human reviewers retain final publication authority (`PUBLISHED`). Claims lacking retrieved evidence remain `UNVERIFIED`.

---

## 1. Key Architecture & Security Controls

- **Citizen Privacy & API Authorization:** Strict server-side ownership and role isolation across `/api/submissions`, `/api/submissions/[id]`, `/api/submissions/[id]/image`, `/api/submitter/submissions`, `/api/pipeline/run`, and `/api/reviewer/*`. Unauthenticated callers only see sanitized `PUBLISHED` records; cross-citizen probing returns uniform non-leaking responses (`401`/`404`).
- **Evidence Provenance Pipeline:** Search hits from ECI, PIB, Google Fact Check, and Tavily web search are verified by exact publisher hostname (blocking lookalikes like `eci-gov-in.example.com`, `eci.gov.in.attacker.example`, `fakepib.in`), fetched through the SSRF-pinned `safeFetch` layer, extracted via Cheerio, and hashed via SHA-256 over retrieved text. Unretrieved leads stay `DISCOVERED_UNRETRIEVED` (`NEUTRAL`).
- **Verification Engine V2.1 & Deterministic Arbitration:** Strict election-domain intake & auto-rejection gate (`lib/domain/election-scope.js`, preventing `userProvidedHint` from rescuing non-election images in `ocr.js`/`image/index.js`), atomic claim extraction (`claim-extraction.v2`) with zero 250-char fallback synthesis, English-only normalization gate, entity/date/location-aware evidence queries across ECI/PIB/Fact Check/Tavily, proposition-level evidence assessment (`lib/evidence/assess.js`), 5-tier Google Fact Check exact-claim scoring (`scoreFactCheckMatch`), syndicated wire copy clustering, image misattribution checks, and authoritative deterministic scoring (`lib/scoring/score.js`) with **no artificial confidence floors**, single-source certainty capping (`<= 0.74 < 0.80`), and `confidenceMeta` factor transparency on `/result/[id]`.
- **Durable Background Job Queue:** Persistent PostgreSQL `PipelineJob` table (`PENDING` -> `RUNNING` -> `COMPLETED` | `FAILED` backoff retries -> `DEAD_LETTER`), idempotent stage tracking via `(submissionId, step, attempt)`, stale lease recovery, and authenticated worker endpoint `/api/pipeline/worker` (`CRON_SECRET`).
- **Private Object Storage:** Binary image uploads (JPG/PNG/WEBP, 5 MB streamed limit, magic-byte & MIME verified) are stored in a **private** Supabase Storage bucket (`submission-images`) outside PostgreSQL and served solely through authenticated proxy `/api/submissions/[id]/image`.
- **Distributed Rate Limiting & Auth Hardening:** Shared Supabase PostgreSQL `RateLimitBucket` rate limiter across serverless instances, `User.tokenVersion` session revocation sync, account suspension (`AccountStatus`), fail-closed `AUTH_SECRET` (>= 32 chars) and `USE_MOCKS=false` runtime guards, and non-destructive seeding (`prisma/seed.js` refuses production).
- **Administrative Governance Portal (`/admin`):** Server-side RBAC-isolated portal (`ADMIN` role only via `requireAdmin`, `isAdmin`, `enforceAdminRbac`) providing live database metrics/visualizations, user search & suspension/reactivation, role lifecycle management (blocking self-demotion and protecting the last active `ADMIN`), read-only submission & reviewer workload oversight (preserving accredited `REVIEWER` exclusive claim adjudication authority), immutable audit log inspection with secret redaction, durable pipeline monitoring & `FAILED`/`DEAD_LETTER` retry controls, and integration health checks.
- **Human Review Workbench & Public Analytics:** DB-paginated reviewer queue (`/reviewer`), duplicate match resolution & support velocity monitoring (`/api/reviewer/duplicates`), optimistic `Claim.version` concurrency lock, mandatory retrieved-evidence gate for categorical approvals, append-only `ReviewAction` + `AuditLog` audit trails, and live non-demo analytics (`/analytics`).
- **Duplicate Claim Detection & Community `+1 Support`:** Pre-submission duplicate detection (`POST /api/claims/check-duplicates`) checks normalized factual propositions, years, dates, constituencies/states, candidates, quantities, and factual polarity (never merging contradictory or unrelated claims). Users can link duplicate submissions (`POST /api/submissions/link-duplicate`) or toggle **Community `+1 Support`** (`POST`/`DELETE /api/claims/[id]/support`, unique `(userId, claimId)` constraint). **Community support signals attention priority only — it is never evidence of truth and never affects AI or reviewer verdicts.**

---

## 2. Core Application Surfaces

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Platform landing overview & navigation |
| `/claims`, `/claims/[id]` | Public | Certified human-published election claims catalog & shareable verification reports |
| `/analytics` | Public | Live database metrics (concordance, review turnaround, topic/state breakdown, failure counts) |
| `/methodology` | Public | Verification methodology, ethics notice, and platform limitations |
| `/login`, `/register` | Public | Submitter sign-in / registration and Fact-Check Reviewer sign-in |
| `/forgot-password`, `/reset-password` | Public | Self-service password reset request & token-verified credential update |
| `/settings` | Submitter, Reviewer & Admin | Authenticated profile settings (display name & current-password-verified change) |
| `/dashboard` | Submitter | Personal submission tracker & metrics |
| `/submit` | Submitter / Reviewer | Authenticated LINK / TEXT / IMAGE intake form |
| `/result/[id]` | Owner / Reviewer (or Public if `PUBLISHED`) | Stepper progress, forensic summary, retry button (`FAILED`/`RECEIVED`), and cited evidence |
| `/reviewer`, `/reviewer/claim/[id]` | Reviewer | DB-paginated priority review desk, provenance inspection, Approve / Override / Escalate |
| `/admin`, `/admin/users`, `/admin/roles`, `/admin/submissions`, `/admin/reviewers`, `/admin/audit-logs`, `/admin/monitoring`, `/admin/settings` | Admin | Operational oversight, user suspension, RBAC role changes, pipeline monitoring, immutable audit logs & integration health |

---

## 3. Quickstart — Local Development Setup

### Prerequisites
- Node.js v20+
- Supabase PostgreSQL (Transaction Pooler `:6543` for `DATABASE_URL` and Direct `:5432` for `DIRECT_URL`)
- Private Supabase Storage bucket named `submission-images` (`5 MB` limit, MIME types: `image/jpeg, image/png, image/webp`)

### Installation & Setup
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill all 17 variables (`DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST`, `NEXTAUTH_URL`, `NEXT_PUBLIC_APP_URL`, `AI_PROVIDER`, `GEMINI_API_KEY`, `GOOGLE_FACTCHECK_API_KEY`, `SEARCH_PROVIDER`, `SEARCH_API_KEY`, `REVERSE_IMAGE_API_KEY`, `STORAGE_BUCKET`, `STORAGE_URL`, `STORAGE_KEY`, `CRON_SECRET`, `USE_MOCKS`).
3. **Apply schema migrations & generate Prisma Client:**
   ```bash
   npx prisma validate
   npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/202611300001_production_integrity_hardening/migration.sql
   npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/202612030001_admin_portal_rbac_and_status/migration.sql
   npx prisma generate
   ```
4. **Provision the initial administrator account (one-time server CLI, never automatic on startup):**
   First register or create an existing account, then run from a server shell with `.env` loaded:
   ```bash
   npm run admin:provision -- --email <existing-account-email> --confirm
   ```
5. **Optional idempotent dev seed (strictly disabled in production):**
   ```bash
   ALLOW_DEV_SEED=true npm run db:seed
   ```
6. **Start the development server:**
   ```bash
   npm run dev
   ```

---

## 4. Running Tests, Lint & Production Build

All tests are written in JavaScript (`.test.js`) and executed via `tsx --tsconfig jsconfig.json` to resolve `@/` path aliases.

```bash
# Linux / macOS
USE_MOCKS=true npm test

# Windows PowerShell
$env:USE_MOCKS="true"; npm test

# Individual phase suites
npm run test:phase0    # DB & RBAC security + registration sandboxing
npm run test:phase1    # SSRF guard, distributed rate limiter, upload magic-bytes
npm run test:phase2    # Article scraping, language detection, embeddings
npm run test:phase3    # Multi-source evidence gathering & lookalike blocking
npm run test:phase4    # Perceptual hashing, EXIF GPS redaction, OCR
npm run test:phase5    # Deterministic scoring & judgement aggregation
npm run test:phase6    # Reviewer queue, evidence gates & concurrency conflict
npm run test:phase7    # Semantic duplicate detection & jurisdiction guards
npm run test:phase8    # English-only UI checks & live analytics metrics

# Lint & Build verification
npm run lint
npm run build
```

Additional security/provenance suites included in `npm test`:
- `tests/admin-portal.test.js` (`npm run test:admin`) — ADMIN RBAC boundaries, initial CLI provisioning (`--confirm` safety), role lifecycle & last-admin protection, account suspension & `tokenVersion` revocation, oversight projections, audit log immutability/redaction, monitoring retry safety, and health check secret non-disclosure
- `tests/authorization-security.test.js` — endpoint RBAC, non-leaking cross-citizen isolation, pipeline retry restrictions, production fail-closed checks
- `tests/evidence-provenance.test.js` — live retrieval SHA-256 hashing, lookalike rejection, unretrieved-snippet neutralization, ID validation & conservative score reconciliation
- `tests/pipeline-storage-ssrf.test.js` — DNS rebinding/redirect-loop SSRF, private object storage upload/read/cleanup, PostgreSQL rate limiter, durable job backoff & `DEAD_LETTER`
- `tests/verification-v2.test.js` (`npm run test:v2`) — V2.1 claim quality gates, English-only fail-closed checks, proposition entailment, 5-tier Google FactCheck exact matching, syndication collapse, worker lease fencing, image misattribution separation, and empty-extraction `IN_REVIEW` fallback
- `scripts/evaluate-benchmark.js` — 330-claim unique non-templated evaluation (`dev: 110`, `val: 110`, `held-out test: 110`) offline under `USE_MOCKS=true` measuring confusion matrix, precision/recall/F1, false-definitive rate (`0%`), single-source caps (`0` violations), and `96.4%` held-out test (`97.6%` overall) accuracy (see `docs/evaluation-report.md` for offline provenance disclosure)
- `scripts/smoke-live-providers.js` — live provider smoke test (`USE_MOCKS=false` against Gemini, Fact Check, Tavily, and SSRF-pinned retrieval)

---

## 5. Deployment Configuration (Vercel + Supabase)

Configure all 17 variables from `.env.example` in **Vercel → Project → Settings → Environment Variables** for both **Production** and **Preview**:

- `DATABASE_URL`, `DIRECT_URL`
- `AUTH_SECRET` (>= 32 chars random secret; runtime fails closed if missing), `AUTH_TRUST_HOST="true"`
- `NEXTAUTH_URL="https://satyavote-ai.vercel.app"`, `NEXT_PUBLIC_APP_URL="https://satyavote-ai.vercel.app"`
- `AI_PROVIDER="gemini"`, `GEMINI_API_KEY`
- `GOOGLE_FACTCHECK_API_KEY`, `SEARCH_PROVIDER="tavily"`, `SEARCH_API_KEY`, `REVERSE_IMAGE_API_KEY`
- `STORAGE_BUCKET="submission-images"`, `STORAGE_URL="https://<project-ref>.supabase.co"`, `STORAGE_KEY` *(Supabase `service_role` / `sb_secret_` server key)*
- `CRON_SECRET` *(64-char random secret protecting `POST /api/pipeline/worker`)*
- `USE_MOCKS="false"` *(production rejects `USE_MOCKS=true`)*

`vercel.json` automatically runs `prisma generate && next build` and applies security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`).

---

## 6. Architecture Docs & Limitations

- **PostgreSQL Migration Files:** Apply additive migrations in `prisma/migrations/` (`202611300001_production_integrity_hardening`, `202612010001_duplicate_detection_community_support`, `202612020001_password_reset_tokens`, and `202612030001_admin_portal_rbac_and_status`) via `prisma db execute --schema prisma/schema.prisma --file ...` before `npx prisma generate`.

- **Architecture, API Auth Matrix, Provenance & Rollback:** [`docs/architecture.md`](docs/architecture.md)
- **Security Audit & Limitations:** [`docs/security-review.md`](docs/security-review.md)
- **Evaluation Methodology & Benchmark Scope:** [`docs/evaluation-report.md`](docs/evaluation-report.md)
