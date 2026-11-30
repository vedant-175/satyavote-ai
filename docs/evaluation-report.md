# SatyaVote AI — Verification Engine V2
## Benchmark Evaluation Report & Accuracy Audit

**Date of Execution:** 2026-11-30T15:56:29.855Z  
**Dataset Size:** 35 Curated Gold-Standard + Adversarial Indian Election Claims (deterministic offline benchmark)  
**Benchmark Caveats:** This benchmark evaluates the deterministic arbitration, relevance filtering, conflict handling, independence collapse, and image misattribution logic against structured test fixtures (`USE_MOCKS=true`). It measures code-level arbitration accuracy rather than external search recall on unseen live web queries.

---

### Executive Summary

| Performance Metric | Measured Value | Target / Requirement | Status |
|---|---|---|---|
| **Overall Accuracy** | **91.4%** (32/35) | $\ge 85.0\%$ | **PASSED** |
| **False-SUPPORTED Rate** | **0%** (0/35) | $0.0\%$ | **PASSED** |
| **False-CONTRADICTED Rate** | **0%** (0/35) | $0.0\%$ | **PASSED** |
| **UNVERIFIED Rate** | **34.3%** (12/35) | Ground-truth honest abstention | **PASSED** |
| **Irrelevant / Unretrieved Citation Leaks** | **0** | $0$ | **PASSED** |
| **Mean Deterministic Confidence** | **62.3%** | Calibrated by source quality | **PASSED** |

---

### Per-Category Precision / Recall / F1

| Verdict Class | Support | Precision | Recall | F1 Score |
|---|---|---|---|---|
| `SUPPORTED` | 9 | 100% | 100% | 100% |
| `CONTRADICTED` | 11 | 100% | 100% | 100% |
| `MISLEADING` | 4 | 100% | 25% | 40% |
| `UNVERIFIED` | 9 | 75% | 100% | 85.7% |
| `NOT_CHECKABLE` | 2 | 100% | 100% | 100% |

---

### Confusion Matrix (Rows = Ground Truth, Columns = Predicted)

| Ground Truth \ Predicted | SUPPORTED | CONTRADICTED | MISLEADING | UNVERIFIED | NOT_CHECKABLE |
|---|---|---|---|---|---|
| `SUPPORTED` | 9 | 0 | 0 | 0 | 0 |
| `CONTRADICTED` | 0 | 11 | 0 | 0 | 0 |
| `MISLEADING` | 0 | 0 | 1 | 3 | 0 |
| `UNVERIFIED` | 0 | 0 | 0 | 9 | 0 |
| `NOT_CHECKABLE` | 0 | 0 | 0 | 0 | 2 |

---

### Per-Claim Audit Trail (35 Claims)

| ID | Claim Text | Ground Truth | Predicted | Confidence | Sources | Match |
|---|---|---|---|---|---|---|
| `BM-01` | "Citizens without physical voter ID card are barred from..." | `CONTRADICTED` | `CONTRADICTED` | 86% | 2 | MATCH |
| `BM-02` | "ECI electronic voting machines (EVMs) connect to Wi-Fi ..." | `CONTRADICTED` | `CONTRADICTED` | 86% | 2 | MATCH |
| `BM-03` | "Political parties are allowed to distribute cash and gi..." | `CONTRADICTED` | `CONTRADICTED` | 86% | 1 | MATCH |
| `BM-04` | "Indelible ink mark on finger can be completely removed ..." | `CONTRADICTED` | `CONTRADICTED` | 86% | 2 | MATCH |
| `BM-05` | "Non-resident Indians (NRIs) can now cast their votes on..." | `CONTRADICTED` | `CONTRADICTED` | 80% | 1 | MATCH |
| `BM-06` | "Postal ballots are counted three days after EVM votes a..." | `CONTRADICTED` | `CONTRADICTED` | 80% | 1 | MATCH |
| `BM-07` | "Green ballot paper has been reintroduced for all urban ..." | `CONTRADICTED` | `CONTRADICTED` | 77% | 1 | MATCH |
| `BM-08` | "Exit polls can be broadcast live on television while po..." | `CONTRADICTED` | `CONTRADICTED` | 80% | 1 | MATCH |
| `BM-09` | "Any candidate who loses their election deposit must pay..." | `CONTRADICTED` | `CONTRADICTED` | 86% | 1 | MATCH |
| `BM-10` | "Voting age has been reduced from 18 to 16 for parliamen..." | `CONTRADICTED` | `CONTRADICTED` | 85% | 1 | MATCH |
| `BM-11` | "VVPAT paper slips remain visible to the elector through..." | `SUPPORTED` | `SUPPORTED` | 86% | 2 | MATCH |
| `BM-12` | "A candidate contesting general elections must submit an..." | `SUPPORTED` | `SUPPORTED` | 86% | 1 | MATCH |
| `BM-13` | "Model Code of Conduct comes into operational effect imm..." | `SUPPORTED` | `SUPPORTED` | 80% | 1 | MATCH |
| `BM-14` | "Eligible citizens can use Aadhaar, Passport, or Driving..." | `SUPPORTED` | `SUPPORTED` | 80% | 1 | MATCH |
| `BM-15` | "None of the Above (NOTA) option is mandatory on all ele..." | `SUPPORTED` | `SUPPORTED` | 80% | 1 | MATCH |
| `BM-16` | "Polling parties must conduct a mandatory mock poll of a..." | `SUPPORTED` | `SUPPORTED` | 86% | 1 | MATCH |
| `BM-17` | "Public campaigning must cease 48 hours prior to the con..." | `SUPPORTED` | `SUPPORTED` | 86% | 1 | MATCH |
| `BM-18` | "Eligible elderly voters aged 85+ and Persons with Disab..." | `SUPPORTED` | `SUPPORTED` | 86% | 1 | MATCH |
| `BM-19` | "Video captures EVMs being transported in private vehicl..." | `MISLEADING` | `MISLEADING` | 76% | 2 | MATCH |
| `BM-20` | "ECI declared 5-day continuous public holiday for all co..." | `MISLEADING` | `UNVERIFIED` | 40% | 2 | MISMATCH |
| `BM-21` | "Voter turnout in Mumbai broke all 50-year historical re..." | `MISLEADING` | `UNVERIFIED` | 40% | 2 | MISMATCH |
| `BM-22` | "International election observers are barred from visiti..." | `MISLEADING` | `UNVERIFIED` | 40% | 2 | MISMATCH |
| `BM-23` | "Local independent candidate secretly withdrew nominatio..." | `UNVERIFIED` | `UNVERIFIED` | 0% | 0 | MATCH |
| `BM-24` | "Polling booth number 142 in an unnamed remote district ..." | `UNVERIFIED` | `UNVERIFIED` | 0% | 0 | MATCH |
| `BM-25` | "Three election observers resigned following internal ad..." | `UNVERIFIED` | `UNVERIFIED` | 0% | 0 | MATCH |
| `BM-26` | "Polling cancelled in Lucknow phase today due to heavy r..." | `UNVERIFIED` | `UNVERIFIED` | 18% | 1 | MATCH |
| `BM-27` | "Form 17C totals differed in Surat constituency...." | `UNVERIFIED` | `UNVERIFIED` | 40% | 2 | MATCH |
| `BM-28` | "Polling agent arrested with unauthorized stamp in Jaipu..." | `UNVERIFIED` | `UNVERIFIED` | 0% | 1 | MATCH |
| `BM-29` | "Opposition party workers bribed officials in Ward 14...." | `UNVERIFIED` | `UNVERIFIED` | 35% | 1 | MATCH |
| `BM-30` | "Abki baar clean sweep!..." | `NOT_CHECKABLE` | `NOT_CHECKABLE` | 100% | 0 | MATCH |
| `BM-31` | "Which party will win more than 300 seats in the next as..." | `NOT_CHECKABLE` | `NOT_CHECKABLE` | 100% | 0 | MATCH |
| `BM-32` | "Supreme Court ruled electoral bonds scheme unconstituti..." | `SUPPORTED` | `SUPPORTED` | 74% | 1 | MATCH |
| `BM-33` | "Syndicated news agencies copied single wire report clai..." | `UNVERIFIED` | `UNVERIFIED` | 35% | 2 | MATCH |
| `BM-34` | "Photo shared as archival 2019 UP election queue with ac..." | `UNVERIFIED` | `UNVERIFIED` | 18% | 1 | MATCH |
| `BM-35` | "ईवीएम 2024 में रिमोट हैकिंग से कंट्रोल की जा सकती है।..." | `CONTRADICTED` | `CONTRADICTED` | 63% | 1 | MATCH |
