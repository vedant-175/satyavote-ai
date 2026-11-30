# SatyaVote AI — Verification Evaluation & Benchmark Documentation

> **Important Methodological Notice:** Automated accuracy numbers from `scripts/evaluate-benchmark.js` evaluate the **deterministic scoring engine (`computeClaimScoreAndVerdict`) against 25 curated synthetic `mockEvidence` fixtures** in offline mode. They do **not** measure live web-retrieval precision, live LLM extraction recall, or end-to-end production accuracy against noisy real-world election rumors.

---

## 1. Benchmark Architecture (`scripts/evaluate-benchmark.js`)

- **Dataset**: 25 fixed test claims (`BM-01` to `BM-25`) covering Indian election rules (`SUPPORTED`, `CONTRADICTED`, `MISLEADING`, `UNVERIFIED`).
- **Scope**: Tests how deterministic evidence weighting responds to synthetic ECI/PIB/fact-check fixture inputs, zero-evidence fallbacks, and recycled media flags.
- **Provider / Model**: Uses deterministic scoring rules (`config/scoring.js`, `lib/scoring/score.js`) in offline mode; does NOT call Gemini APIs during script execution unless separately instrumented.
- **Reproducible Execution Command**:
  ```bash
  USE_MOCKS=true npx tsx --tsconfig jsconfig.json scripts/evaluate-benchmark.js
  ```

---

## 2. Live Production Safeguards Evaluated Separately

Live AI judgement quality and evidence integrity are governed by the 6-layer verification pipeline (`lib/pipeline/orchestrator.js` + `lib/scoring/score.js`):

1. **Retrieval Provenance Gate**: Unretrieved search snippets (`DISCOVERED_UNRETRIEVED` or `FETCH_FAILED`) carry zero supporting or contradicting weight and cannot elevate a claim above `UNVERIFIED`.
2. **Evidence-ID Validation**: `validateReturnedEvidenceIds()` discards any evidence ID returned by the LLM that is not present in the claim's persisted PostgreSQL `Evidence` rows.
3. **Deterministic Confidence Ceiling**: Live confidence is capped at `Math.min(llmConfidence, deterministicCap)` derived from actual source authority, host independence, and freshness.
4. **Conflict Preservation**: Simultaneous credible supporting and contradicting evidence within `0.25` normalized weight forces `UNVERIFIED` so accredited human reviewers adjudicate the dispute.
5. **Human Authority**: No pipeline output advances to `PUBLISHED` without explicit `APPROVE` or `OVERRIDE` adjudication recorded in `ReviewAction` and `AuditLog`.

---

## 3. Benchmark Baseline Status

`scripts/evaluate-benchmark.js` tests deterministic scoring on 25 synthetic mock fixtures (`USE_MOCKS=true`). Live web/LLM accuracy should be measured separately once production credentials and curated labeled web datasets are supplied.

---

## 4. Known Evaluation Gaps

- No live-web human-labeled evaluation run has been recorded in CI against noisy social media screenshots or unindexed regional-language rumors.
- Offline test suites (`npm test`) validate code paths with `USE_MOCKS=true` for determinism and cost control; live API key connectivity requires manual staging verification with real `GEMINI_API_KEY`, `SEARCH_API_KEY`, `GOOGLE_FACTCHECK_API_KEY`, `STORAGE_URL`, and `STORAGE_KEY` credentials.
