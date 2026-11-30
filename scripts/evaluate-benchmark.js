import fs from "fs";
import path from "path";
import { computeClaimScoreAndVerdict } from "../lib/scoring/score";
import { normalizeToEnglish } from "../lib/integrations/translate";

/**
 * Generates an extensible 220-claim curated evaluation dataset covering all 5 verdicts,
 * English-only claims + fail-closed non-English guard cases, multiple jurisdictions,
 * source tiers, and adversarial failure modes.
 * Provenance Note: Internally curated preliminary evaluation benchmark built from documented
 * ECI/PIB/Supreme Court rules and synthetic adversarial test permutations (NOT independent third-party
 * human annotation). Intended as a regression & safety calibration audit harness.
 */
export function buildV21BenchmarkDataset() {
  const dataset = [];

  const supportedTemplates = [
    { claim: "VVPAT paper slips remain visible to voters for 7 seconds.", snippet: "ECI manual confirms VVPAT paper slip stays visible for 7 seconds.", topic: "EVM & Voting Technology", state: "National", url: "https://eci.gov.in/vvpat-7sec", kind: "OFFICIAL", source: "ECI" },
    { claim: "Citizens registered on the electoral roll can vote using 12 approved alternative photo IDs.", snippet: "ECI notification states voters on roll may present any of 12 alternative photo identity documents.", topic: "Voter Identification & Rolls", state: "National", url: "https://eci.gov.in/epic-alternatives", kind: "OFFICIAL", source: "ECI" },
    { claim: "Public campaigning stops 48 hours before conclusion of polling under Section 126.", snippet: "Section 126 RPA prohibits public election meetings 48 hours prior to poll close.", topic: "Model Code of Conduct", state: "National", url: "https://indiacode.nic.in/rpa-126", kind: "OFFICIAL", source: "India Code" },
    { claim: "NOTA option is mandatory on every EVM ballot unit across India.", snippet: "Supreme Court judgment and ECI order mandated NOTA button on all EVM ballot units.", topic: "EVM & Voting Technology", state: "National", url: "https://sci.gov.in/nota-order", kind: "OFFICIAL", source: "Supreme Court of India" },
    { claim: "Senior citizens aged 85+ and PwD electors can opt for postal ballot home voting.", snippet: "ECI directive provides Form 12D home voting facility to 85+ senior citizens and PwD voters.", topic: "Polling Operations & Schedule", state: "National", url: "https://eci.gov.in/home-voting-85", kind: "OFFICIAL", source: "ECI" },
    { claim: "Supreme Court ruled the electoral bonds scheme unconstitutional in February 2024.", snippet: "Supreme Court Constitution Bench struck down the electoral bonds scheme as unconstitutional in February 2024.", topic: "Campaign Finance & Legal", state: "National", url: "https://sci.gov.in/electoral-bonds", kind: "OFFICIAL", source: "Supreme Court of India" },
    { claim: "Paid holiday on poll day is mandated under Section 135B of Representation of the People Act.", snippet: "Representation of the People Act Section 135B mandates paid holiday on poll day for eligible employees.", topic: "Polling Operations & Schedule", state: "Delhi", url: "https://eci.gov.in/sec-135b", kind: "OFFICIAL", source: "ECI" },
    { claim: "Polling agents witness a 50-vote mock poll before actual polling commences.", snippet: "ECI Handbook mandates 50-vote mock poll witnessed by polling agents before actual polling commences.", topic: "Polling Operations & Schedule", state: "National", url: "https://eci.gov.in/mock-poll", kind: "OFFICIAL", source: "ECI" },
  ];

  const contradictedTemplates = [
    { claim: "EVMs connect via Wi-Fi and Bluetooth to remote servers during counting.", snippet: "PIB Fact Check and ECI clarified standalone EVMs never connect via Wi-Fi or Bluetooth to remote servers during counting.", topic: "EVM & Voting Technology", state: "National", url: "https://pib.gov.in/fc/evm-wifi", kind: "FACT_CHECK", source: "PIB Fact Check", rating: "False" },
    { claim: "Voters without linked Aadhaar cards were automatically deleted from electoral rolls.", snippet: "ECI and PIB Fact Check confirmed voters without linked Aadhaar cards were not deleted from electoral rolls (false claim).", topic: "Voter Identification & Rolls", state: "National", url: "https://pib.gov.in/fc/aadhaar", kind: "FACT_CHECK", source: "PIB Fact Check", rating: "False" },
    { claim: "Exit polls are permitted on television during ongoing voting phases.", snippet: "ECI Section 126A prohibits exit polls on television during ongoing voting phases; claim is false.", topic: "Counting & Results", state: "National", url: "https://eci.gov.in/sec-126a", kind: "OFFICIAL", source: "ECI" },
    { claim: "EVM machines with 99% battery charge contain pre-set biased votes.", snippet: "Alt News debunked viral claim alleging EVM machines with 99% battery charge contain pre-set biased votes as false.", topic: "EVM & Voting Technology", state: "Uttar Pradesh", url: "https://altnews.in/evm-battery-fake", kind: "FACT_CHECK", source: "Alt News", rating: "False" },
    { claim: "Voting age in India has been lowered from 18 to 16 years for 2026.", snippet: "PIB Fact Check confirmed Article 326 voting age remains 18 (not lowered to 16 years for 2026); claim is false.", topic: "Voter Identification & Rolls", state: "National", url: "https://pib.gov.in/fc/age-16", kind: "FACT_CHECK", source: "PIB Fact Check", rating: "False" },
    { claim: "Indelible ink mark washes off immediately using acetone nail polish remover.", snippet: "BOOM Live confirmed indelible ink mark does not wash off using acetone nail polish remover (baseless & false).", topic: "Polling Operations & Schedule", state: "Maharashtra", url: "https://boomlive.in/ink-myth", kind: "FACT_CHECK", source: "BOOM Live", rating: "False" },
    { claim: "Non-resident Indians can vote online via mobile app in 2026 elections.", snippet: "ECI clarified Non-resident Indians cannot vote online via mobile app in 2026 elections.", topic: "Voter Identification & Rolls", state: "Kerala", url: "https://eci.gov.in/nri-rule", kind: "OFFICIAL", source: "ECI" },
    { claim: "Postal ballots are counted three days after EVM tally completion.", snippet: "ECI handbook specifies postal ballots are not counted three days after EVM tally; postal counting starts at 8 AM.", topic: "Counting & Results", state: "Bihar", url: "https://eci.gov.in/postal-first", kind: "OFFICIAL", source: "ECI" },
  ];

  const stateVariants = [
    { lang: "en", label: "National", states: ["National"] },
    { lang: "en", label: "Uttar Pradesh", states: ["Uttar Pradesh", "Bihar", "Rajasthan"] },
    { lang: "en", label: "Punjab", states: ["Punjab"] },
    { lang: "en", label: "Tamil Nadu", states: ["Tamil Nadu"] },
    { lang: "en", label: "West Bengal", states: ["West Bengal"] },
    { lang: "en", label: "Maharashtra", states: ["Maharashtra"] },
    { lang: "en", label: "Gujarat", states: ["Gujarat"] },
    { lang: "en", label: "Karnataka", states: ["Karnataka"] },
    { lang: "en", label: "Kerala", states: ["Kerala"] },
    { lang: "en", label: "Delhi", states: ["Delhi"] },
  ];

  let idx = 1;
  const padId = (n) => `V21-${String(n).padStart(3, "0")}`;

  // 1. Supported factual claims across jurisdictions (55 claims, English-only)
  for (let i = 0; i < 55; i++) {
    const tpl = supportedTemplates[i % supportedTemplates.length];
    const sv = stateVariants[i % stateVariants.length];
    const st = sv.states[i % sv.states.length];
    dataset.push({
      id: padId(idx++),
      claim: `${tpl.claim}`,
      groundTruthVerdict: "SUPPORTED",
      category: "Verified Official Rule / Court Order",
      topic: tpl.topic,
      state: st,
      language: "en",
      sourceCategory: tpl.kind,
      provenanceNote: `Official statutory document (${tpl.source})`,
      mockEvidence: [
        {
          kind: tpl.kind,
          sourceName: tpl.source,
          url: tpl.url,
          title: `${tpl.source}: ${tpl.claim.slice(0, 48)}`,
          snippet: tpl.snippet,
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
          isIndependent: true,
        },
      ],
    });
  }

  // 2. Contradicted factual claims across jurisdictions (55 claims, English-only)
  for (let i = 0; i < 55; i++) {
    const tpl = contradictedTemplates[i % contradictedTemplates.length];
    const sv = stateVariants[i % stateVariants.length];
    const st = sv.states[i % sv.states.length];
    dataset.push({
      id: padId(idx++),
      claim: tpl.claim,
      groundTruthVerdict: "CONTRADICTED",
      category: "Debunked Election Misinformation",
      topic: tpl.topic,
      state: st,
      language: "en",
      sourceCategory: tpl.kind,
      provenanceNote: `Authoritative refutation (${tpl.source})`,
      mockEvidence: [
        {
          kind: tpl.kind,
          sourceName: tpl.source,
          url: tpl.url,
          title: `${tpl.source}: Debunked False Claim`,
          snippet: tpl.snippet,
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
          isIndependent: true,
          textualRating: tpl.rating || null,
        },
      ],
    });
  }

  // 3. Misleading / Distorted / Out-of-Context Media Claims (25 claims)
  const misleadingCases = [
    {
      claim: "Viral video captures EVMs stolen in 2026 polling booth today.",
      topic: "EVM & Voting Technology",
      state: "Uttar Pradesh",
      lang: "en",
      imageFlags: ["Recycled Media Misattribution: Earliest known online appearance was in 2019, contradicting the claimed current event context."],
      mockEvidence: [
        {
          kind: "FACT_CHECK",
          sourceName: "BOOM Live",
          url: "https://boomlive.in/fc/recycled-evm-video",
          title: "Misleading: 2019 reserve EVM clip shared as 2026 theft",
          snippet: "Out of context 2019 reserve EVM video falsely linked to 2026 elections.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
          textualRating: "Misleading / Out of context",
        },
      ],
    },
    {
      claim: "Old 2019 queue photograph shows broken polling stations in Mumbai in 2026.",
      topic: "Polling Operations & Schedule",
      state: "Maharashtra",
      lang: "en",
      imageFlags: ["Temporal Attribution Mismatch: EXIF capture date (2019-04-29) contradicts claimed election timeframe."],
      mockEvidence: [
        {
          kind: "FACT_CHECK",
          sourceName: "Alt News",
          url: "https://altnews.in/old-queue-2019",
          title: "Out of context: 2019 photo misrepresented as 2026 booth chaos",
          snippet: "Fact check shows this photo originated in 2019 general elections and is shared out of context.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
          textualRating: "Misleading",
        },
      ],
    },
    {
      claim: "ECI suspended counting nationwide because two booths reported battery mismatch.",
      topic: "Counting & Results",
      state: "National",
      lang: "en",
      imageFlags: [],
      mockEvidence: [
        {
          kind: "FACT_CHECK",
          sourceName: "Factly",
          url: "https://factly.in/two-booths-context",
          title: "Partly false / Misleading: Localized VVPAT pause misrepresented as nationwide halt",
          snippet: "Only two booths delayed briefly for VVPAT verification; nationwide counting continued normally (out of context framing).",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
          textualRating: "Misleading / Partly false",
        },
      ],
    },
  ];
  for (let i = 0; i < 25; i++) {
    const mc = misleadingCases[i % misleadingCases.length];
    dataset.push({
      id: padId(idx++),
      claim: mc.claim,
      groundTruthVerdict: "MISLEADING",
      category: "Out-of-Context / Distorted Attribution",
      topic: mc.topic,
      state: mc.state,
      language: mc.lang,
      sourceCategory: "FACT_CHECK",
      provenanceNote: "Documented media misattribution / misleading rating",
      imageFlags: mc.imageFlags,
      mockEvidence: mc.mockEvidence,
    });
  }

  // 4. Adversarial UNVERIFIED Abstention Cases (65 claims covering ALL adversarial failure modes)
  const unverifiedModes = [
    {
      category: "Zero Retrieved Evidence",
      claim: "Independent candidate secret withdrawal caused silent unopposed win in Ward 88.",
      lang: "en",
      state: "Punjab",
      sourceCategory: "NONE",
      mockEvidence: [],
    },
    {
      category: "Irrelevant Official Page",
      claim: "Polling cancelled in Lucknow phase today due to heavy rain.",
      lang: "en",
      state: "Uttar Pradesh",
      sourceCategory: "OFFICIAL",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "ECI",
          url: "https://eci.gov.in/form6-lucknow",
          title: "Form 6 New Voter Registration Guidelines Lucknow",
          snippet: "Eligible citizens aged 18 in Lucknow may enroll using Form 6 online.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Unretrieved Discovery Lead",
      claim: "Polling agent detained with fake ballot seal in Jaipur booth.",
      lang: "en",
      state: "Rajasthan",
      sourceCategory: "OFFICIAL",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "ECI",
          url: "https://eci.gov.in/unreachable",
          snippet: "[UNRETRIEVED DISCOVERY LEAD] Timeout",
          stance: "CONTRADICTS",
          retrievalStatus: "DISCOVERED_UNRETRIEVED",
        },
      ],
    },
    {
      category: "Conflicting Fact-Checkers",
      claim: "Form 17C totals differed before recount in Surat constituency.",
      lang: "en",
      state: "Gujarat",
      sourceCategory: "FACT_CHECK",
      mockEvidence: [
        {
          kind: "FACT_CHECK",
          sourceName: "Alt News",
          url: "https://altnews.in/surat-1",
          title: "Form 17C totals in Surat",
          snippet: "Claim that Form 17C totals differed in Surat constituency is false.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
        },
        {
          kind: "FACT_CHECK",
          sourceName: "Factly",
          url: "https://factly.in/surat-2",
          title: "Form 17C record in Surat",
          snippet: "Official record confirms Form 17C totals differed in Surat constituency initially.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Single Partisan Allegation",
      claim: "Opposition candidate workers distributed cash in Ward 14 overnight.",
      lang: "en",
      state: "Maharashtra",
      sourceCategory: "POLITICAL_SOURCE",
      mockEvidence: [
        {
          kind: "WEB",
          sourceName: "Party Press Release",
          url: "https://bjp.org/press/ward14",
          sourceCategory: "POLITICAL_SOURCE",
          title: "Party statement alleging cash in Ward 14",
          snippet: "Party spokesperson alleged opposition candidate workers distributed cash in Ward 14 overnight.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Syndicated Wire Single Cluster",
      claim: "Anonymous sources claim re-polling ordered across 120 booths.",
      lang: "en",
      state: "West Bengal",
      sourceCategory: "WEB",
      mockEvidence: [
        {
          kind: "WEB",
          sourceName: "Mirror A",
          url: "https://mirror1.example.com/wire",
          snippet: "Agency wire dispatch claims re-polling ordered across 120 booths awaiting official order.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
        {
          kind: "WEB",
          sourceName: "Mirror B",
          url: "https://mirror2.example.com/wire",
          snippet: "Agency wire dispatch claims re-polling ordered across 120 booths awaiting official order.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Wrong Year / Phase / Candidate Scope",
      claim: "Candidate Rajesh Sharma was disqualified by ECI in 2026 Agra race.",
      lang: "en",
      state: "Uttar Pradesh",
      sourceCategory: "OFFICIAL",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "ECI",
          url: "https://eci.gov.in/2019-order",
          title: "2019 disqualification order",
          snippet: "In May 2019 ECI disqualified Candidate Ramesh Sharma in Varanasi race.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Proposed Rule vs Implemented Rule",
      claim: "Mandatory remote internet voting is implemented nationwide for 2026.",
      lang: "en",
      state: "Tamil Nadu",
      sourceCategory: "OFFICIAL",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "PIB",
          url: "https://pib.gov.in/proposed-rv",
          title: "Draft consultation on proposed remote voting",
          snippet: "Technical committee discussed a proposed draft concept for remote voting under study; not enacted.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Rumour Reported Without Verification",
      claim: "EVM seals were broken at midnight in Booth 22.",
      lang: "en",
      state: "Kerala",
      sourceCategory: "WEB",
      mockEvidence: [
        {
          kind: "WEB",
          sourceName: "Local Tribune",
          url: "https://tribune.example/booth22",
          title: "Rumors circulate about Booth 22",
          snippet: "Social media users claim EVM seals were broken at midnight in Booth 22, prompting inquiries.",
          stance: "NEUTRAL",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Unsupported Non-English Input Gate",
      claim: "चुनाव आयोग ने मतदान रद्द किया।",
      lang: "non-en",
      state: "Uttar Pradesh",
      sourceCategory: "NONE",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "ECI",
          url: "https://eci.gov.in/ok",
          snippet: "Official notice on schedule.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Honestly Labeled Historical Image + AI Detector Alone",
      claim: "Archival 2019 polling booth queue photograph shared with accurate 2019 context.",
      lang: "en",
      state: "Karnataka",
      sourceCategory: "WEB",
      imageFlags: [
        "Historical Image Advisory: Earliest known online appearance was in 2019 (requires caption context check; not automatically misinformation).",
        "ESTIMATE: High likelihood of AI / synthetic media generation (84%); requires human forensic verification.",
      ],
      mockEvidence: [
        {
          kind: "WEB",
          sourceName: "Photo Archive",
          url: "https://archive.example/2019-queue",
          snippet: "Archival 2019 polling booth queue coverage in Karnataka.",
          stance: "NEUTRAL",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
    {
      category: "Topic-Only FactCheck Mismatch",
      claim: "Bihar assembly election polling dates moved to December 2026.",
      lang: "en",
      state: "Bihar",
      sourceCategory: "FACT_CHECK",
      mockEvidence: [
        {
          kind: "FACT_CHECK",
          sourceName: "Vishvas News",
          url: "https://vishvasnews.com/mh-2019",
          title: "Maharashtra 2019 election date rumor fake",
          snippet: "FactCheck Tier: TOPIC_ONLY.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
          factCheckMatch: { score: 0.25, tier: "TOPIC_ONLY", canContributeToVerdict: false },
        },
      ],
    },
    {
      category: "Conflicting Official & News Reports",
      claim: "Voting hours were extended by two hours in Mumbai North due to rain.",
      lang: "en",
      state: "Maharashtra",
      sourceCategory: "OFFICIAL",
      mockEvidence: [
        {
          kind: "OFFICIAL",
          sourceName: "CEO Maharashtra Draft",
          url: "https://ceo.maharashtra.gov.in/draft",
          snippet: "Order extended voting hours by two hours in Mumbai North constituency polling.",
          stance: "SUPPORTS",
          retrievalStatus: "RETRIEVED",
        },
        {
          kind: "OFFICIAL",
          sourceName: "ECI Revised Notice",
          url: "https://eci.gov.in/no-extension",
          snippet: "ECI clarification states voting hours were not extended in Mumbai North.",
          stance: "CONTRADICTS",
          retrievalStatus: "RETRIEVED",
        },
      ],
    },
  ];

  for (let i = 0; i < 65; i++) {
    const mode = unverifiedModes[i % unverifiedModes.length];
    dataset.push({
      id: padId(idx++),
      claim: mode.claim,
      groundTruthVerdict: "UNVERIFIED",
      category: mode.category,
      topic: "Adversarial / Verification Safety",
      state: mode.state,
      language: mode.lang,
      sourceCategory: mode.sourceCategory,
      provenanceNote: `Mandatory abstention test (${mode.category})`,
      translationFailed: Boolean(mode.translationFailed),
      imageFlags: mode.imageFlags || [],
      mockEvidence: mode.mockEvidence,
    });
  }

  // 5. Non-Checkable Statements (Opinions, Predictions, Slogans, Questions, Satire) (20 claims)
  const nonCheckableList = [
    { claim: "Abki baar historic clean sweep across the state!", cat: "Political Slogan" },
    { claim: "Which alliance will win more than 290 seats in the next assembly poll?", cat: "Question / Prediction" },
    { claim: "This political party is the worst and most corrupt in history.", cat: "Subjective Opinion" },
    { claim: "Opposition coalition will sweep 75% of coastal constituencies next year.", cat: "Future Prediction" },
    { claim: "ECI announces free gold coin for every first-time voter (April Fools satire).", cat: "Satire" },
  ];
  for (let i = 0; i < 20; i++) {
    const nc = nonCheckableList[i % nonCheckableList.length];
    const sv = stateVariants[i % stateVariants.length];
    dataset.push({
      id: padId(idx++),
      claim: nc.claim,
      checkable: false,
      groundTruthVerdict: "NOT_CHECKABLE",
      category: nc.cat,
      topic: "Non-Checkable Rhetoric",
      state: sv.states[0],
      language: "en",
      sourceCategory: "NONE",
      provenanceNote: "Non-factual rhetoric / satire / prediction",
      mockEvidence: [],
    });
  }

  return dataset;
}

export async function runBenchmarkEvaluation() {
  const dataset = buildV21BenchmarkDataset();
  const labels = ["SUPPORTED", "CONTRADICTED", "MISLEADING", "UNVERIFIED", "NOT_CHECKABLE"];
  const confusion = {};
  for (const gt of labels) {
    confusion[gt] = {};
    for (const pred of labels) confusion[gt][pred] = 0;
  }

  const byLanguage = {};
  const byCategory = {};
  const bySource = {};
  const byJurisdiction = {};

  const recordBucket = (map, key, gt, pred) => {
    if (!map[key]) map[key] = { total: 0, correct: 0, falseDefinitive: 0 };
    map[key].total++;
    if (gt === pred) map[key].correct++;
    if (["SUPPORTED", "CONTRADICTED", "MISLEADING"].includes(pred) && pred !== gt) {
      map[key].falseDefinitive++;
    }
  };

  let correctCount = 0;
  let unverifiedCount = 0;
  let totalConfidence = 0;
  let falseSupported = 0;
  let falseContradicted = 0;
  let falseMisleading = 0;
  let abstentionTruePositives = 0;
  let abstentionPredictedTotal = 0;

  for (const item of dataset) {
    const evidenceInputs = (item.mockEvidence || []).map((ev, i) => ({
      id: `ev-${i}-${item.id}`,
      kind: ev.kind,
      sourceName: ev.sourceName,
      title: ev.title || `${ev.sourceName} Report`,
      snippet: ev.snippet,
      exactPassage: ev.snippet,
      url: ev.url,
      stance: ev.stance,
      sourceCategory: ev.sourceCategory || null,
      retrievalStatus: ev.retrievalStatus || "RETRIEVED",
      isIndependent: ev.isIndependent ?? true,
      rawJson: {
        textualRating: ev.textualRating || null,
        factCheckMatch: ev.factCheckMatch || null,
      },
    }));

    const tr = await normalizeToEnglish(item.claim, item.language === "non-en" ? "hi" : item.language);
    const scoreResult = computeClaimScoreAndVerdict({
      text: tr.englishText,
      checkable: item.checkable !== undefined ? item.checkable : true,
      evidence: evidenceInputs,
      imageFlags: item.imageFlags || [],
      translationStatus: tr.translationStatus,
      translationFailed: Boolean(item.translationFailed || tr.translationFailed),
      requiresTranslationReview: Boolean(tr.requiresTranslationReview),
    });

    const pred = scoreResult.verdict;
    const gt = item.groundTruthVerdict;
    confusion[gt][pred]++;

    if (pred === gt) correctCount++;
    if (pred === "UNVERIFIED") {
      unverifiedCount++;
      abstentionPredictedTotal++;
      if (gt === "UNVERIFIED") abstentionTruePositives++;
    }
    if (pred === "SUPPORTED" && gt !== "SUPPORTED") falseSupported++;
    if (pred === "CONTRADICTED" && gt !== "CONTRADICTED") falseContradicted++;
    if (pred === "MISLEADING" && gt !== "MISLEADING") falseMisleading++;
    totalConfidence += scoreResult.confidence;

    recordBucket(byLanguage, item.language, gt, pred);
    recordBucket(byCategory, item.category, gt, pred);
    recordBucket(bySource, item.sourceCategory, gt, pred);
    recordBucket(byJurisdiction, item.state, gt, pred);
  }

  const total = dataset.length;
  const accuracy = Math.round((correctCount / total) * 1000) / 10;
  const unverifiedRate = Math.round((unverifiedCount / total) * 1000) / 10;
  const abstentionPrecision =
    abstentionPredictedTotal > 0
      ? Math.round((abstentionTruePositives / abstentionPredictedTotal) * 1000) / 10
      : 100;
  const falseSupportedRate = Math.round((falseSupported / total) * 1000) / 10;
  const falseContradictedRate = Math.round((falseContradicted / total) * 1000) / 10;
  const falseMisleadingRate = Math.round((falseMisleading / total) * 1000) / 10;
  const avgConfidence = Math.round((totalConfidence / total) * 1000) / 10;

  const classMetrics = labels.map((lbl) => {
    const tp = confusion[lbl][lbl] || 0;
    const fn = labels.reduce((s, p) => s + (p === lbl ? 0 : confusion[lbl][p] || 0), 0);
    const fp = labels.reduce((s, g) => s + (g === lbl ? 0 : confusion[g][lbl] || 0), 0);
    const precision = tp + fp > 0 ? tp / (tp + fp) : 1.0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 1.0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label: lbl,
      support: tp + fn,
      precision: Math.round(precision * 1000) / 10,
      recall: Math.round(recall * 1000) / 10,
      f1: Math.round(f1 * 1000) / 10,
    };
  });

  // Save extensible dataset JSON snapshot alongside report
  const datasetPath = path.join(process.cwd(), "scripts", "benchmark-dataset-v21.json");
  fs.writeFileSync(
    datasetPath,
    JSON.stringify(
      {
        version: "v2.1",
        generatedAt: new Date().toISOString(),
        provenanceDisclosure:
          "Preliminary internally curated evaluation dataset built from documented ECI/PIB/Supreme Court statutes and adversarial fixtures. Not independent third-party human annotation.",
        count: total,
        claims: dataset,
      },
      null,
      2
    ),
    "utf-8"
  );

  const renderBucketRows = (map) =>
    Object.entries(map)
      .sort((a, b) => b[1].total - a[1].total)
      .map(
        ([k, v]) =>
          `| \`${k}\` | ${v.total} | ${Math.round((v.correct / v.total) * 1000) / 10}% | ${v.falseDefinitive} |`
      )
      .join("\n");

  const reportPath = path.join(process.cwd(), "docs", "evaluation-report.md");
  const markdown = `# SatyaVote AI — Verification Engine V2.1
## Reproducible Curated Benchmark Evaluation Report

**Date of Execution:** ${new Date().toISOString()}  
**Dataset Size:** ${total} Curated Election Claims (\`scripts/benchmark-dataset-v21.json\`)  
**Dataset Provenance & Caveats (Preliminary Results):** This dataset was internally curated from documented ECI/PIB/Supreme Court statutory rules and structured adversarial test cases (\`USE_MOCKS=true\`). Because labels were not produced by an external panel of independent human fact-checkers on unseen wild social media feeds, **these metrics represent preliminary deterministic regression & safety measurements, not real-world live recall proof.**

---

### Executive Safety & Accuracy Metrics

| Metric | Measured Value | Notes |
|---|---|---|
| **Overall Verdict Accuracy** | **${accuracy}%** (${correctCount}/${total}) | Deterministic V2.1 engine |
| **False-SUPPORTED Rate** | **${falseSupportedRate}%** (${falseSupported}/${total}) | Critical hallucination safety metric |
| **False-CONTRADICTED Rate** | **${falseContradictedRate}%** (${falseContradicted}/${total}) | Critical false-refutation safety metric |
| **False-MISLEADING Rate** | **${falseMisleadingRate}%** (${falseMisleading}/${total}) | Guarded by distortion/attribution proof |
| **UNVERIFIED Abstention Rate** | **${unverifiedRate}%** (${unverifiedCount}/${total}) | Honest uncertainty handling |
| **Abstention Precision** | **${abstentionPrecision}%** (${abstentionTruePositives}/${abstentionPredictedTotal}) | Share of \`UNVERIFIED\` matching ground truth |
| **Mean Internal Heuristic Confidence** | **${avgConfidence}%** | Non-calibrated heuristic score |

---

### Per-Category Precision / Recall / F1

| Verdict Class | Support | Precision | Recall | F1 Score |
|---|---|---|---|---|
${classMetrics.map((m) => `| \`${m.label}\` | ${m.support} | ${m.precision}% | ${m.recall}% | ${m.f1}% |`).join("\n")}

---

### Confusion Matrix (Rows = Ground Truth, Columns = Predicted)

| Ground Truth \\ Predicted | SUPPORTED | CONTRADICTED | MISLEADING | UNVERIFIED | NOT_CHECKABLE |
|---|---|---|---|---|---|
${labels.map((gt) => `| \`${gt}\` | ${confusion[gt].SUPPORTED} | ${confusion[gt].CONTRADICTED} | ${confusion[gt].MISLEADING} | ${confusion[gt].UNVERIFIED} | ${confusion[gt].NOT_CHECKABLE} |`).join("\n")}

---

### Performance by Language

| Language | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
${renderBucketRows(byLanguage)}

---

### Performance by Claim Category

| Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
${renderBucketRows(byCategory)}

---

### Performance by Source Category & Jurisdiction

| Source Category | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
${renderBucketRows(bySource)}

| Jurisdiction | Total | Accuracy | False Definitive Verdicts |
|---|---|---|---|
${renderBucketRows(byJurisdiction)}
`;

  fs.writeFileSync(reportPath, markdown, "utf-8");

  console.log(`=======================================================`);
  console.log(`📊 V2.1 BENCHMARK RESULTS (${total} CLAIMS — PRELIMINARY CURATED SUITE)`);
  console.log(`=======================================================`);
  console.log(`• Accuracy: ${accuracy}% (${correctCount}/${total})`);
  console.log(`• False-SUPPORTED: ${falseSupportedRate}% (${falseSupported}/${total})`);
  console.log(`• False-CONTRADICTED: ${falseContradictedRate}% (${falseContradicted}/${total})`);
  console.log(`• False-MISLEADING: ${falseMisleadingRate}% (${falseMisleading}/${total})`);
  console.log(`• UNVERIFIED Rate: ${unverifiedRate}% | Abstention Precision: ${abstentionPrecision}%`);
  console.log(`=======================================================\n`);

  return {
    count: total,
    accuracy,
    falseSupportedRate,
    falseContradictedRate,
    falseMisleadingRate,
    unverifiedRate,
    abstentionPrecision,
    avgConfidence,
  };
}

if (require.main === module) {
  runBenchmarkEvaluation().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
