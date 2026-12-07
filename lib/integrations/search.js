import { attachEvidenceProvenance, verifyAndEnrichEvidenceLead } from "./provenance";
import { isMockModeAllowed } from "../security/env";
import { tokenizeSignificantWords, extractYears, extractJurisdictions } from "../evidence/assess";

/**
 * Generates clean multi-angle search queries (canonical claim, entity+year/location query,
 * and optional original-language fallback when translation degraded).
 */
export function buildDiscoveryQueries(claimText, options = {}) {
  const clean = String(claimText || "").replace(/\s+/g, " ").trim();
  const entities = Array.isArray(options.entities) ? options.entities.filter(Boolean) : [];
  const dates = Array.isArray(options.dates) ? options.dates.filter(Boolean) : [];
  const locations = Array.isArray(options.locations) ? options.locations.filter(Boolean) : [];
  const years = extractYears(clean);
  const places = Array.from(
    new Set([...locations, ...extractJurisdictions(clean).filter((p) => p !== "india")])
  );
  const keywords = tokenizeSignificantWords(clean).slice(0, 7);

  const queries = [clean.slice(0, 140)];
  const focusedTokens = Array.from(
    new Set([
      ...entities.slice(0, 3),
      ...keywords.slice(0, 5),
      ...places.slice(0, 2),
      ...dates.slice(0, 2),
      ...years.slice(0, 2),
    ])
  );
  if (focusedTokens.length >= 3) {
    const focusedQuery = `${focusedTokens.join(" ")} India election`.slice(0, 140);
    if (focusedQuery.toLowerCase() !== queries[0].toLowerCase()) {
      queries.push(focusedQuery);
    }
  }

  return Array.from(new Set(queries.filter((q) => q.length >= 5)));
}

/**
 * Mock fallback generator for Web Search (ONLY used when USE_MOCKS=true in non-production).
 */
function mockWebSearch(query) {
  const clean = (query || "").toLowerCase();

  if (clean.includes("voter id") || clean.includes("epic") || clean.includes("alternative")) {
    return [
      {
        kind: "WEB",
        sourceName: "The Hindu News",
        url: "https://thehindu.com/news/national/eci-guidelines-on-voter-identification/article.ece",
        title: "ECI reiterates: 12 photo identity documents valid for voting in Lok Sabha elections",
        snippet: "Voters enrolled in the electoral roll can exercise their franchise even without an EPIC card by presenting any of the 12 prescribed photo ID proofs including Aadhaar, MNREGA card, and driver's license.",
        stance: "SUPPORTS",
        rawJson: { provider: "mock-search", rank: 1 },
      },
      {
        kind: "WEB",
        sourceName: "Times of India",
        url: "https://timesofindia.indiatimes.com/india/how-to-vote-without-epic-card/articleshow.cms",
        title: "Can you vote without a Voter ID card? Here is what Election Commission rules say",
        snippet: "A common misconception during election cycles is that a physical Voter ID is compulsory. The Commission explicitly mandates that inclusion on the voter roll is the sole prerequisite for voting.",
        stance: "SUPPORTS",
        rawJson: { provider: "mock-search", rank: 2 },
      },
    ];
  }

  if (clean.includes("evm") || clean.includes("battery")) {
    return [
      {
        kind: "WEB",
        sourceName: "Deccan Herald",
        url: "https://deccanherald.com/national/how-evm-batteries-function-commission-report.html",
        title: "ECI Technical Experts Committee Explains Power Packs in EVM Control Units",
        snippet: "EVMs run on standalone 7.5V alkaline power packs which merely power the internal processor and display; battery percentage has no influence on cryptographic vote registers.",
        stance: "SUPPORTS",
        rawJson: { provider: "mock-search", rank: 1 },
      },
    ];
  }

  return [
    {
      kind: "WEB",
      sourceName: "National Press Archive",
      url: "https://nationalnews.example.com/elections/report",
      title: `News reports and context regarding: ${query.slice(0, 60)}...`,
      snippet: `General election reporting and public statements related to ${query.slice(0, 80)}.`,
      stance: "NEUTRAL",
      rawJson: { provider: "mock-search", query },
    },
  ];
}

async function searchTavily(query, apiKey, limit = 4, signal) {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      include_answer: false,
      max_results: limit,
    }),
  });

  if (!res.ok) {
    throw new Error(`Tavily error: ${res.status}`);
  }

  const data = await res.json();
  const results = data.results || [];

  return results.map((item) => ({
    kind: "WEB",
    sourceName: new URL(item.url).hostname.replace("www.", ""),
    url: item.url,
    title: item.title,
    snippet: item.content,
    publicationDate: item.published_date || null,
    stance: "NEUTRAL",
    rawJson: item,
  }));
}

async function searchBrave(query, apiKey, limit = 4, signal) {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
  });

  if (!res.ok) {
    throw new Error(`Brave Search error: ${res.status}`);
  }

  const data = await res.json();
  const results = data.web?.results || [];

  return results.map((item) => ({
    kind: "WEB",
    sourceName: new URL(item.url).hostname.replace("www.", ""),
    url: item.url,
    title: item.title,
    snippet: item.description,
    publicationDate: item.page_age || null,
    stance: "NEUTRAL",
    rawJson: item,
  }));
}

/**
 * Discovers raw search leads without skipping target page verification.
 */
export async function searchWebLeads(query, options = {}) {
  const provider = (process.env.SEARCH_PROVIDER || "tavily").toLowerCase();
  const apiKey = process.env.SEARCH_API_KEY;
  const limit = options.limit || 4;

  if (!apiKey) {
    console.warn("[Web Search API] SEARCH_API_KEY is missing in live mode; returning empty results.");
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    return provider === "brave"
      ? await searchBrave(query, apiKey, limit, controller.signal)
      : await searchTavily(query, apiKey, limit, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Provider-agnostic web search that retrieves and verifies discovered documents
 * via SSRF-guarded fetch and computes content hashes over actual retrieved text.
 */
export async function searchWeb(query, options = {}) {
  if (isMockModeAllowed()) {
    return attachEvidenceProvenance(mockWebSearch(query), "MOCK");
  }

  try {
    const queries = options.multiQuery || options.originalText
      ? buildDiscoveryQueries(query, options).slice(0, 2)
      : [query];

    const queryResults = await Promise.all(
      queries.map((q) => searchWebLeads(q, options).catch(() => []))
    );
    const allLeads = [];
    const seenLeadUrls = new Set();

    for (const leads of queryResults) {
      for (const lead of leads) {
        const key = (lead.url || `${lead.sourceName}:${lead.title}`).trim().toLowerCase();
        if (!seenLeadUrls.has(key)) {
          seenLeadUrls.add(key);
          allLeads.push(lead);
        }
      }
      if (allLeads.length >= (options.limit || 5)) break;
    }

    if (allLeads.length === 0) return [];

    const verified = await Promise.all(
      allLeads.slice(0, options.maxVerify || 6).map((lead) =>
        verifyAndEnrichEvidenceLead(lead, {
          claimText: query,
          fetcher: options.fetcher,
          expectedDomains: options.expectedDomains || [],
        })
      )
    );

    return verified;
  } catch (err) {
    console.warn(`[Web Search API] Search failed in live mode:`, err);
    return [];
  }
}
