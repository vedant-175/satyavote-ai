# Security Review & Hardening Audit — SatyaVote AI

This document accurately reflects the implemented defensive controls, verified boundaries, and remaining operational limitations across SatyaVote AI.

---

## 1. Threat Model & Implemented Controls

| Threat Vector | Control Implemented | Files |
|---|---|---|
| **Private Submission Enumeration / IDOR** | Server-side authorization on `/api/submissions`, `/api/submissions/[id]`, `/api/submissions/[id]/image`, `/api/submitter/submissions`; uniform `401` (anon) / `404` (cross-citizen) prevents probing record existence; sanitized public projections omit `submitterId`, `rawText`, and internal `pipelineRuns`. | `lib/submissions/service.js`, `app/api/submissions/*` |
| **Unauthorized Pipeline Trigger / Lock Bypass** | `POST /api/pipeline/run` enforces auth, role checks, citizen `force=true` rejection, finality protection on `PUBLISHED`/`REJECTED` claims, audit logging (`PIPELINE_RETRY_REQUESTED`), and atomic DB compare-and-swap locks. | `lib/pipeline/trigger-service.js`, `lib/pipeline/queue.js` |
| **SSRF & DNS Rebinding** | Blocks private/reserved IPv4 (`10/8`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, CGNAT `100.64/10`), IPv6 (`::1`, `fc00::/7`, `fe80::/10`, `64:ff9b::/96`, `::ffff:*`), embedded credentials, and non-`80`/`443` ports; enforces DNS timeout; pins resolved IP in Node `http`/`https` `lookup` callback (supporting both single-address & Node 20+/24 `autoSelectFamily` `{ all: true }` lookups); validates redirects hop-by-hop with loop blocking; caps streamed response bytes. | `lib/security/ssrf.js` |
| **Upload Abuse & Base64 DB Bloat** | Streams multipart payloads up to 5 MB cap, verifies JPEG/PNG/WEBP binary magic bytes and declared MIME agreement, stores objects outside PostgreSQL in private object storage (`storage://bucket/key`) with orphan rollback cleanup, serves images solely through authenticated RBAC proxy with `Cache-Control: private, no-store`. | `lib/security/upload.js`, `lib/security/storage.js`, `app/api/submissions/[id]/image/route.js` |
| **Serverless Rate-Limit Bypass** | Distributed atomic rate limiter supporting Upstash Redis REST (`UPSTASH_REDIS_REST_URL`) with shared Supabase PostgreSQL (`RateLimitBucket`) default across serverless instances; prefers edge headers (`x-vercel-forwarded-for`, `cf-connecting-ip`). | `lib/security/rate-limit.js` |
| **Session Secret & Role Revocation Drift** | Production fails closed if `AUTH_SECRET` (< 32 chars) is missing or `USE_MOCKS=true` is enabled; `User.tokenVersion` is checked against live DB records in `getCurrentUser()` and JWT callbacks to enforce immediate session revocation (`SUBMITTER` / `REVIEWER` only). | `lib/security/env.js`, `auth.js`, `lib/security/rbac.js` |
| **Lookalike Official Sources & Fake Provenance** | Strict hostname verification for `eci.gov.in` / `pib.gov.in` rejects lookalikes (`eci-gov-in.example.com`, `eci.gov.in.attacker.example`, `fakepib.in`); target pages retrieved via `safeFetch` before SHA-256 hashing; unretrieved leads forced to `NEUTRAL` stance. | `config/sources.js`, `lib/integrations/provenance.js`, `lib/integrations/eci.js`, `lib/integrations/pib.js` |
| **Off-Topic / Image-Hint Prompt Injection** | `lib/domain/election-scope.js` auto-rejects non-election submissions (`REJECTED`); image scope checks evaluate only actual OCR + neutral visual descriptions, blocking `userProvidedHint` from overriding scope classification. | `lib/domain/election-scope.js`, `lib/integrations/image/ocr.js`, `lib/integrations/image/index.js` |
| **Concurrent / Unverified Adjudication** | Optimistic `Claim.version` lock rejects conflicting concurrent edits (`409`); categorical verdicts cannot be approved with zero usable evidence (`422`); all actions append to `ReviewAction` & `AuditLog`. | `lib/reviewer/service.js` |
| **Duplicate Merging & Support Vote Manipulation** | `evaluateClaimPropositionPair` rejects contradictory polarity, opposing outcomes, year/date/phase/name/constituency/quantity mismatches; `ClaimSupport` enforces PostgreSQL `@@unique([userId, claimId])` plus `SUPPORT` rate limiting (`30 / 60s`); `+1` counts never influence AI scoring or reviewer verdicts; reviewers can inspect bursts and unlink matches via `PATCH /api/reviewer/duplicates/[id]` without deleting submissions. | `lib/claims/matching.js`, `lib/claims/support.js`, `app/api/claims/[id]/support/route.js` |

---

## 2. Environment Configuration Requirements

- **Production Secrets**: `AUTH_SECRET` (>= 32 chars) and `DATABASE_URL` / `DIRECT_URL` are mandatory. Production runtime throws immediately if `USE_MOCKS=true` or `AUTH_SECRET` is absent.
- **Object Storage**: Set `STORAGE_URL` and `STORAGE_KEY` (Supabase service role key) and provision a **private** bucket matching `STORAGE_BUCKET` (default `submission-images`). Without these variables, binary image uploads fail closed in live mode with HTTP `503`.
- **Rate Limiting**: Works across serverless instances immediately using Supabase PostgreSQL (`RateLimitBucket`). Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for dedicated Redis counters.
- **Seeding Guard**: `prisma/seed.js` refuses execution when `NODE_ENV=production` or `VERCEL_ENV=production` and requires `ALLOW_DEV_SEED=true` in development.

---

## 3. Known Security & Infrastructure Limitations

1. **No Malware / AV Binary Scanner**: Uploaded images undergo magic-byte, MIME-consistency, and 5 MB size validation, but no ClamAV/VirusTotal antivirus binary scanning engine is currently integrated.
2. **Image Reverse Search Coverage**: External Google Lens reverse-search via SerpApi requires a short-lived signed HTTPS URL from configured private object storage (`STORAGE_URL` / `STORAGE_KEY`) plus `REVERSE_IMAGE_API_KEY`; direct binary uploads cannot be reverse-searched externally until object storage credentials are configured.
3. **AI Manipulation Detection**: `detectAiGeneratedImage` inspects metadata markers heuristically and MUST only be treated as an unverified signal estimate (no paid third-party deepfake detection model API is active while `AI_IMAGE_DETECT_API_KEY` is unset).
4. **Worker Queue Scheduling Tier**: `vercel.json` registers the `/api/pipeline/worker` cron on `0 0 * * *` for universal Hobby/Pro deploy compatibility; on Vercel Pro or external cron schedulers, set the frequency to `*/5 * * * *`. Inngest dispatch requires `INNGEST_CONSUMER_ENABLED="true"` in addition to `INNGEST_EVENT_KEY`.
5. **Heuristic Scoring Scope**: Claim confidence values are **internal heuristic estimates** (`confidenceMeta.kind = "INTERNAL_HEURISTIC_ESTIMATE"`) reflecting proposition entailment and source authority, not statistically calibrated probabilities. Single authoritative sources are capped below the `highConfidence` threshold (`0.74 < 0.80`) to require corroboration or human review.
6. **Official Government Origin WAF / Binary Constraints**: In live execution, some `pib.gov.in` URLs may return HTTP `403` to automated server fetches and ECI PDF circulars are not parsed into full text without PDF extraction; when inaccessible, `provenance.js` records `DISCOVERED_UNRETRIEVED` (`UNAVAILABLE`) rather than fabricating passage support.
7. **Test Runner Dependency Injection for Session Context**: Standalone `tsx` API authorization tests call both unauthenticated Next.js HTTP Route Handlers (`401` / public `200` checks) and the exact authorized service functions (`getAuthorizedSubmissionDetail`, `getAuthorizedSubmissionImage`, `authorizeAndExecutePipelineRun`) because Auth.js `headers()`/`cookies()` require a live Next.js App Router request store.
