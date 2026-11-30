import { detectLookalikeDomain, verifyPublisherHostname } from "../config/sources";
import { verifyAndEnrichEvidenceLead, markSourceIndependence, computeEvidenceContentHash, } from "../lib/integrations/provenance";
import { computeClaimScoreAndVerdict, validateReturnedEvidenceIds, reconcileJudgementWithDeterministicScoring, } from "../lib/scoring/score";
async function runEvidenceProvenanceTests() {
    console.log("========================================================");
    console.log("🔍 PHASE M TEST SUITE 2: EVIDENCE PROVENANCE & SCORING");
    console.log("========================================================\n");
    let passed = 0;
    let failed = 0;
    function assert(cond, label) {
        if (cond) {
            console.log(`  ✅ PASS: ${label}`);
            passed++;
        }
        else {
            console.error(`  ❌ FAIL: ${label}`);
            failed++;
        }
    }
    // 1. Impersonation & lookalike domain checks
    assert(detectLookalikeDomain("eci.gov.in.attacker.example").isSuspicious, "Detects impersonating domain eci.gov.in.attacker.example");
    assert(detectLookalikeDomain("eci-gov-in.example.com").isSuspicious, "Detects hyphenated impersonation eci-gov-in.example.com");
    assert(detectLookalikeDomain("fakepib.in").isSuspicious, "Detects fake domain fakepib.in");
    assert(!verifyPublisherHostname("https://eci.gov.in.attacker.example/notice", ["eci.gov.in"]).valid, "verifyPublisherHostname rejects lookalike subdomain mismatch");
    assert(!verifyPublisherHostname("https://fakepib.in/press", ["pib.gov.in"]).valid, "verifyPublisherHostname rejects fakepib.in for PIB official slot");
    assert(verifyPublisherHostname("https://ceodelhi.gov.in/faq", ["eci.gov.in", "ceodelhi.gov.in"]).valid, "verifyPublisherHostname accepts genuine ceodelhi.gov.in");
    // 2. Real page retrieval & SHA-256 content hash computation
    const fakeHtml = `
    <html>
      <head>
        <title>ECI Clarification on EPIC Card</title>
        <link rel="canonical" href="https://eci.gov.in/voter-faq" />
        <meta property="article:published_time" content="2024-04-10T10:00:00Z" />
      </head>
      <body>
        <article>
          <p>The Election Commission of India confirmed registered voters can vote using 12 alternative photo identity documents even without a physical EPIC card.</p>
        </article>
      </body>
    </html>
  `;
    const retrievedOfficial = await verifyAndEnrichEvidenceLead({
        kind: "OFFICIAL",
        sourceName: "Election Commission of India (ECI)",
        url: "https://eci.gov.in/voter-faq",
        title: "Search result title",
        snippet: "Search snippet should NOT be hashed as verified text",
        stance: "CONTRADICTS",
    }, {
        claimText: "Voters cannot vote without physical EPIC card",
        expectedDomains: ["eci.gov.in"],
        fetcher: async () => ({
            status: 200,
            contentType: "text/html; charset=utf-8",
            finalUrl: "https://eci.gov.in/voter-faq",
            resolvedHostname: "eci.gov.in",
            text: fakeHtml,
        }),
    });
    assert(retrievedOfficial.retrievalStatus === "RETRIEVED", "Real page retrieval sets RETRIEVED status");
    assert(retrievedOfficial.actualHostname === "eci.gov.in", "Recorded actualHostname from verified fetch");
    assert(Boolean(retrievedOfficial.exactPassage?.includes("12 alternative photo identity documents")), "Extracted actual page passage rather than keeping search snippet");
    assert(typeof retrievedOfficial.contentHash === "string" && retrievedOfficial.contentHash.length === 64, "Computed 64-char SHA-256 hash over retrieved text");
    const snippetOnlyHash = computeEvidenceContentHash({
        canonicalUrl: "https://eci.gov.in/voter-faq",
        actualHostname: "eci.gov.in",
        retrievedText: "Search snippet should NOT be hashed as verified text",
    });
    assert(retrievedOfficial.contentHash !== snippetOnlyHash, "Content hash comes from retrieved body, not snippet");
    // 3. Lookalike rejected before retrieval & failed retrieval downgraded cleanly
    const lookalikeLead = await verifyAndEnrichEvidenceLead({ kind: "OFFICIAL", url: "https://eci.gov.in.attacker.example/fake", stance: "SUPPORTS" }, { expectedDomains: ["eci.gov.in"] });
    assert(lookalikeLead.retrievalStatus === "FETCH_FAILED" && lookalikeLead.stance === "NEUTRAL", "Lookalike official URL fails closed with NEUTRAL stance and null hash");
    const failedLead = await verifyAndEnrichEvidenceLead({ kind: "WEB", url: "https://thehindu.com/article-404", snippet: "Clickbait search snippet", stance: "SUPPORTS" }, {
        fetcher: async () => {
            throw new Error("HTTP Error 404: Not Found");
        },
    });
    assert(failedLead.retrievalStatus === "DISCOVERED_UNRETRIEVED" &&
        failedLead.stance === "NEUTRAL" &&
        failedLead.contentHash === null, "Failed page fetch records DISCOVERED_UNRETRIEVED, clears hash, and forces NEUTRAL stance");
    const emptyLead = await verifyAndEnrichEvidenceLead({ kind: "WEB", url: "https://thehindu.com/empty", stance: "SUPPORTS" }, {
        fetcher: async () => ({
            status: 200,
            contentType: "text/html",
            finalUrl: "https://thehindu.com/empty",
            resolvedHostname: "thehindu.com",
            text: "<html><body></body></html>",
        }),
    });
    assert(emptyLead.retrievalStatus === "FETCH_FAILED", "Empty source body marked FETCH_FAILED");
    // 4. Source independence deduplication
    const tagged = markSourceIndependence([
        { actualHostname: "eci.gov.in", contentHash: "h1", url: "https://eci.gov.in/a" },
        { actualHostname: "eci.gov.in", contentHash: "h2", url: "https://eci.gov.in/b" },
        { actualHostname: "pib.gov.in", contentHash: "h1", url: "https://pib.gov.in/mirror" },
    ]);
    assert(tagged[0].isIndependent === true && tagged[1].isIndependent === false, "Same hostname marked non-independent");
    assert(tagged[2].isIndependent === false, "Identical contentHash copy marked non-independent");
    // 5. Evidence-ID validation & deterministic scoring reconciliation
    const storedEvidence = [
        {
            id: "ev-real-1",
            kind: "OFFICIAL",
            sourceName: "Election Commission of India (ECI)",
            url: "https://eci.gov.in/voter-faq",
            actualHostname: "eci.gov.in",
            retrievalStatus: "RETRIEVED",
            sourceAuthority: "OFFICIAL",
            stance: "CONTRADICTS",
            publicationTimestamp: new Date(),
            isIndependent: true,
        },
        {
            id: "ev-unretrieved-2",
            kind: "WEB",
            sourceName: "Unreachable Blog",
            url: "https://blog.example/post",
            actualHostname: "blog.example",
            retrievalStatus: "DISCOVERED_UNRETRIEVED",
            stance: "SUPPORTS",
            isIndependent: true,
        },
    ];
    const idCheck = validateReturnedEvidenceIds(["ev-real-1", "hallucinated-id-999"], storedEvidence);
    assert(idCheck.validIds.length === 1 && idCheck.rejectedIds[0] === "hallucinated-id-999", "validateReturnedEvidenceIds strips hallucinated evidence IDs");
    // Only unretrieved evidence present -> MUST force UNVERIFIED
    const onlyUnretrievedResult = reconcileJudgementWithDeterministicScoring({
        llmJudgement: {
            verdict: "SUPPORTED",
            confidence: 0.99,
            reasoning: "Overconfident LLM ignoring retrieval status.",
            usedEvidenceIds: ["ev-unretrieved-2"],
        },
        storedEvidence: [storedEvidence[1]],
        checkable: true,
    });
    assert(onlyUnretrievedResult.verdict === "UNVERIFIED" && onlyUnretrievedResult.confidence === 0, "Unretrieved evidence cannot produce SUPPORTED/high-confidence verdict");
    // Weak single isolated unknown web source -> low confidence / cannot return 0.95
    const weakSingleResult = reconcileJudgementWithDeterministicScoring({
        llmJudgement: {
            verdict: "SUPPORTED",
            confidence: 0.95,
            reasoning: "Single blog mentioned it.",
            usedEvidenceIds: ["ev-weak-1"],
        },
        storedEvidence: [
            {
                id: "ev-weak-1",
                kind: "WEB",
                actualHostname: "smallblog.in",
                retrievalStatus: "RETRIEVED",
                sourceAuthority: "UNKNOWN",
                stance: "SUPPORTS",
                isIndependent: true,
            },
        ],
        checkable: true,
    });
    assert(weakSingleResult.verdict === "UNVERIFIED" && weakSingleResult.confidence < 0.45, "Single unaccredited web source capped below 0.45 and kept UNVERIFIED");
    // Official retrieved evidence validates cleanly
    const officialResult = reconcileJudgementWithDeterministicScoring({
        llmJudgement: {
            verdict: "CONTRADICTED",
            confidence: 0.99,
            reasoning: "Directly debunked by ECI FAQ.",
            usedEvidenceIds: ["ev-real-1", "fake-id"],
        },
        storedEvidence: [storedEvidence[0]],
        checkable: true,
    });
    assert(officialResult.verdict === "CONTRADICTED" &&
        officialResult.confidence <= 0.86 &&
        officialResult.usedEvidenceIds.length === 1 &&
        officialResult.usedEvidenceIds[0] === "ev-real-1", "Live scoring reconciliation caps confidence conservatively and persists validated DB evidence IDs");
    // Stale evidence (>3 years) reduces confidence below fresh evidence
    const freshScore = computeClaimScoreAndVerdict({
        checkable: true,
        evidence: [storedEvidence[0]],
    });
    const staleScore = computeClaimScoreAndVerdict({
        checkable: true,
        evidence: [
            {
                ...storedEvidence[0],
                publicationTimestamp: new Date("2020-01-01T00:00:00Z"),
            },
        ],
    });
    assert(staleScore.confidence < freshScore.confidence, "Stale evidence (>2 yrs) produces lower confidence than fresh evidence");
    console.log(`\nSUMMARY: ${passed} Passed, ${failed} Failed`);
    if (failed > 0)
        process.exit(1);
}
runEvidenceProvenanceTests().catch((err) => {
    console.error("Evidence provenance tests failed:", err);
    process.exit(1);
});
