# SatyaVote AI — Verification Engine Final Evaluation Report

**Date of Execution:** 2026-11-30T20:36:08.801Z  
**Dataset Artifact:** `scripts/benchmark-dataset-v3.json`  
**Dataset Size:** **330 Unique Non-Templated Election Claims** (330 distinct claims verified by assertion)  
**Splits:** Development (110) • Validation (110) • Held-Out Test (110)  

> **Honest Dataset Provenance & Evaluation Disclosure (Important):**  
> This benchmark contains **330 unique, non-templated claims** across 20+ Indian states/jurisdictions and all 5 verdict classes. However, paired ground-truth labels and evidence fixtures were **curated offline under `USE_MOCKS=true`** from statutory ECI/RPA/Constitution rules and structured adversarial scenarios—not annotated by an independent third-party panel over live scraped social media feeds. Accordingly, these numbers validate deterministic scoring, proposition entailment, single-source safety caps, and abstention discipline rather than live open-web retrieval recall.

---

### 1. Executive Accuracy & Safety Metrics (All 330 Claims)

| Metric | Measured Value | Target / Guardrail |
|---|---|---|
| **Overall Verdict Accuracy** | **97.6%** (322/330) | >= 95.0% curated evaluation |
| **Held-Out Test Split Accuracy** | **96.4%** (106/110) | Held-out split untouched during tuning |
| **False Definitive Verdict Rate** | **0%** (0/330) | False SUPPORTED / CONTRADICTED / MISLEADING |
| **False-SUPPORTED Rate** | **0%** (0/330) | Zero unsupported affirmative verdicts |
| **False-CONTRADICTED Rate** | **0%** (0/330) | Zero false refutations |
| **False-MISLEADING Rate** | **0%** (0/330) | Guarded by documented distortion/media proof |
| **UNVERIFIED Abstention Rate** | **27.9%** (92/330) | Honest uncertainty handling |
| **Abstention Precision** | **91.3%** (84/92) | Share of `UNVERIFIED` matching ground truth |
| **Evidence Relevance Precision** | **90.3%** (271/300) | Share of retrieved passages deemed proposition-relevant |
| **Single-Source High-Confidence Violations** | **0** | Must be 0 (single source capped < 0.80) |
| **Mean Heuristic Score** | **55.8%** | Non-calibrated internal heuristic |

---

### 2. Evaluation Split Comparison (Dev / Validation / Held-Out Test)

| Split | Claims | Accuracy | False Definitive | Abstention Rate | Abstention Precision |
|---|---|---|---|---|---|
| `dev` | 110 | **96.4%** (106/110) | 0 (0%) | 29.1% | 87.5% |
| `val` | 110 | **100%** (110/110) | 0 (0%) | 25.5% | 100% |
| `test` (Held-Out) | 110 | **96.4%** (106/110) | 0 (0%) | 29.1% | 87.5% |

---

### 3. Per-Verdict Precision / Recall / F1 (Aggregate)

| Verdict Class | Support | Precision | Recall | F1 Score |
|---|---|---|---|---|
| `SUPPORTED` | 90 | 100% | 97.8% | 98.9% |
| `CONTRADICTED` | 90 | 100% | 96.7% | 98.3% |
| `MISLEADING` | 36 | 100% | 91.7% | 95.7% |
| `UNVERIFIED` | 84 | 91.3% | 100% | 95.5% |
| `NOT_CHECKABLE` | 30 | 100% | 100% | 100% |

---

### 4. Confusion Matrix (Rows = Ground Truth, Columns = Predicted)

| Ground Truth \ Predicted | SUPPORTED | CONTRADICTED | MISLEADING | UNVERIFIED | NOT_CHECKABLE |
|---|---|---|---|---|---|
| `SUPPORTED` | 88 | 0 | 0 | 2 | 0 |
| `CONTRADICTED` | 0 | 87 | 0 | 3 | 0 |
| `MISLEADING` | 0 | 0 | 33 | 3 | 0 |
| `UNVERIFIED` | 0 | 0 | 0 | 84 | 0 |
| `NOT_CHECKABLE` | 0 | 0 | 0 | 0 | 30 |

---

### 5. Performance by Claim Category

| Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `Verified Official Rule / Court Order` | 90 | 97.8% | 0 |
| `Debunked Election Misinformation` | 90 | 96.7% | 0 |
| `Distorted Framing / Half-Truth` | 22 | 86.4% | 0 |
| `Out-of-Context Media Attribution` | 14 | 100% | 0 |
| `Zero Retrieved Evidence` | 6 | 100% | 0 |
| `Irrelevant Official Page` | 6 | 100% | 0 |
| `Unretrieved Discovery Lead` | 6 | 100% | 0 |
| `Conflicting Fact-Checkers` | 6 | 100% | 0 |
| `Single Partisan Allegation` | 6 | 100% | 0 |
| `Syndicated Wire Single Cluster` | 6 | 100% | 0 |
| `Wrong Year / Phase / Candidate Scope` | 6 | 100% | 0 |
| `Proposed Rule vs Implemented Rule` | 6 | 100% | 0 |
| `Rumour Reported Without Verification` | 6 | 100% | 0 |
| `Unsupported Non-English Input Gate` | 6 | 100% | 0 |
| `Honestly Labeled Historical Image + AI Detector Alone` | 6 | 100% | 0 |
| `Topic-Only FactCheck Mismatch` | 6 | 100% | 0 |
| `Conflicting Official & News Reports` | 6 | 100% | 0 |
| `Political Slogan` | 6 | 100% | 0 |
| `Question / Prediction` | 6 | 100% | 0 |
| `Subjective Opinion` | 6 | 100% | 0 |
| `Future Prediction` | 6 | 100% | 0 |
| `Single General Web Source Only` | 3 | 100% | 0 |
| `Headline vs Body Contradiction` | 3 | 100% | 0 |
| `Satire` | 3 | 100% | 0 |
| `Incomplete Fragment` | 3 | 100% | 0 |

---

### 6. Performance by Language & Source Category

| Language Scope | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `en` | 324 | 97.5% | 0 |
| `non-en` | 6 | 100% | 0 |

| Source Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `OFFICIAL` | 193 | 97.4% | 0 |
| `FACT_CHECK` | 65 | 95.4% | 0 |
| `NONE` | 42 | 100% | 0 |
| `WEB` | 24 | 100% | 0 |
| `POLITICAL_SOURCE` | 6 | 100% | 0 |

---

### 7. Performance by State / Jurisdiction

| Jurisdiction | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `National` | 85 | 96.5% | 0 |
| `Maharashtra` | 22 | 100% | 0 |
| `Kerala` | 17 | 94.1% | 0 |
| `Uttar Pradesh` | 15 | 100% | 0 |
| `Bihar` | 14 | 100% | 0 |
| `Tamil Nadu` | 13 | 100% | 0 |
| `Gujarat` | 13 | 100% | 0 |
| `West Bengal` | 13 | 100% | 0 |
| `Punjab` | 13 | 100% | 0 |
| `Delhi` | 12 | 91.7% | 0 |
| `Karnataka` | 12 | 100% | 0 |
| `Rajasthan` | 11 | 100% | 0 |
| `Odisha` | 10 | 100% | 0 |
| `Assam` | 10 | 100% | 0 |
| `Telangana` | 10 | 100% | 0 |
| `Jharkhand` | 10 | 90% | 0 |
| `Chhattisgarh` | 9 | 100% | 0 |
| `Andhra Pradesh` | 9 | 77.8% | 0 |
| `Madhya Pradesh` | 8 | 100% | 0 |
| `Haryana` | 7 | 100% | 0 |
| `Himachal Pradesh` | 7 | 100% | 0 |
| `Goa` | 5 | 100% | 0 |
| `Jammu & Kashmir` | 4 | 100% | 0 |
| `Manipur` | 1 | 100% | 0 |
