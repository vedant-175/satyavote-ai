# SatyaVote AI — Verification Engine V2.1
## Reproducible Curated Benchmark Evaluation Report

**Date of Execution:** 2026-11-30T19:02:08.418Z  
**Dataset Size:** 220 Curated Election Claims (`scripts/benchmark-dataset-v21.json`)  
**Dataset Provenance & Caveats (Preliminary Results):** This dataset was internally curated from documented ECI/PIB/Supreme Court statutory rules and structured adversarial test cases (`USE_MOCKS=true`). Because labels were not produced by an external panel of independent human fact-checkers on unseen wild social media feeds, **these metrics represent preliminary deterministic regression & safety measurements, not real-world live recall proof.**

---

### Executive Safety & Accuracy Metrics

| Metric | Measured Value | Notes |
|---|---|---|
| **Overall Verdict Accuracy** | **95.9%** (211/220) | Deterministic V2.1 engine |
| **False-SUPPORTED Rate** | **0%** (0/220) | Critical hallucination safety metric |
| **False-CONTRADICTED Rate** | **0%** (0/220) | Critical false-refutation safety metric |
| **False-MISLEADING Rate** | **0%** (0/220) | Guarded by distortion/attribution proof |
| **UNVERIFIED Abstention Rate** | **33.6%** (74/220) | Honest uncertainty handling |
| **Abstention Precision** | **87.8%** (65/74) | Share of `UNVERIFIED` matching ground truth |
| **Mean Internal Heuristic Confidence** | **58.4%** | Non-calibrated heuristic score |

---

### Per-Category Precision / Recall / F1

| Verdict Class | Support | Precision | Recall | F1 Score |
|---|---|---|---|---|
| `SUPPORTED` | 55 | 100% | 100% | 100% |
| `CONTRADICTED` | 55 | 100% | 100% | 100% |
| `MISLEADING` | 25 | 100% | 64% | 78% |
| `UNVERIFIED` | 65 | 87.8% | 100% | 93.5% |
| `NOT_CHECKABLE` | 20 | 100% | 100% | 100% |

---

### Confusion Matrix (Rows = Ground Truth, Columns = Predicted)

| Ground Truth \ Predicted | SUPPORTED | CONTRADICTED | MISLEADING | UNVERIFIED | NOT_CHECKABLE |
|---|---|---|---|---|---|
| `SUPPORTED` | 55 | 0 | 0 | 0 | 0 |
| `CONTRADICTED` | 0 | 55 | 0 | 0 | 0 |
| `MISLEADING` | 0 | 0 | 16 | 9 | 0 |
| `UNVERIFIED` | 0 | 0 | 0 | 65 | 0 |
| `NOT_CHECKABLE` | 0 | 0 | 0 | 0 | 20 |

---

### Performance by Language

| Language | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `en` | 215 | 95.8% | 0 |
| `non-en` | 5 | 100% | 0 |

---

### Performance by Claim Category

| Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `Verified Official Rule / Court Order` | 55 | 100% | 0 |
| `Debunked Election Misinformation` | 55 | 100% | 0 |
| `Out-of-Context / Distorted Attribution` | 25 | 64% | 0 |
| `Zero Retrieved Evidence` | 5 | 100% | 0 |
| `Irrelevant Official Page` | 5 | 100% | 0 |
| `Unretrieved Discovery Lead` | 5 | 100% | 0 |
| `Conflicting Fact-Checkers` | 5 | 100% | 0 |
| `Single Partisan Allegation` | 5 | 100% | 0 |
| `Syndicated Wire Single Cluster` | 5 | 100% | 0 |
| `Wrong Year / Phase / Candidate Scope` | 5 | 100% | 0 |
| `Proposed Rule vs Implemented Rule` | 5 | 100% | 0 |
| `Rumour Reported Without Verification` | 5 | 100% | 0 |
| `Unsupported Non-English Input Gate` | 5 | 100% | 0 |
| `Honestly Labeled Historical Image + AI Detector Alone` | 5 | 100% | 0 |
| `Topic-Only FactCheck Mismatch` | 5 | 100% | 0 |
| `Conflicting Official & News Reports` | 5 | 100% | 0 |
| `Political Slogan` | 4 | 100% | 0 |
| `Question / Prediction` | 4 | 100% | 0 |
| `Subjective Opinion` | 4 | 100% | 0 |
| `Future Prediction` | 4 | 100% | 0 |
| `Satire` | 4 | 100% | 0 |

---

### Performance by Source Category & Jurisdiction

| Source Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `OFFICIAL` | 100 | 100% | 0 |
| `FACT_CHECK` | 70 | 87.1% | 0 |
| `NONE` | 30 | 100% | 0 |
| `WEB` | 15 | 100% | 0 |
| `POLITICAL_SOURCE` | 5 | 100% | 0 |

| Jurisdiction | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
| `Maharashtra` | 30 | 100% | 0 |
| `Uttar Pradesh` | 30 | 70% | 0 |
| `National` | 22 | 100% | 0 |
| `Punjab` | 19 | 100% | 0 |
| `Tamil Nadu` | 19 | 100% | 0 |
| `West Bengal` | 19 | 100% | 0 |
| `Gujarat` | 17 | 100% | 0 |
| `Karnataka` | 17 | 100% | 0 |
| `Kerala` | 17 | 100% | 0 |
| `Delhi` | 12 | 100% | 0 |
| `Bihar` | 9 | 100% | 0 |
| `Rajasthan` | 9 | 100% | 0 |
