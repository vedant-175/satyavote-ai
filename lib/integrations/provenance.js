import crypto from "crypto";
import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/security/ssrf";
import {
  extractDomain,
  getSourceCredibility,
  detectLookalikeDomain,
} from "@/config/sources";

/**
 * Computes a deterministic SHA-256 content hash over actual retrieved source text & canonical URL.
 */
export function computeEvidenceContentHash({ canonicalUrl, actualHostname, retrievedText }) {
  if (!retrievedText || String(retrievedText).trim().length === 0) {
    return null;
  }

  const payload = [
    (canonicalUrl || "").trim(),
    (actualHostname || "").trim().toLowerCase(),
    String(retrievedText).replace(/\s+/g, " ").trim(),
  ].join("|");

  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

function parseOptionalDate(raw) {
  if (!raw || typeof raw !== "string") return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  // Sanity bounds: 1995 to now + 1 day (never accept fabricated/invalid future dates)
  const minTime = new Date("1995-01-01T00:00:00Z").getTime();
  const maxTime = Date.now() + 24 * 60 * 60 * 1000;
  if (parsed.getTime() < minTime || parsed.getTime() > maxTime) return null;
  return parsed;
}

/**
 * Extracts clean text, title, publication timestamp (only if explicitly present), canonical URL,
 * and the most claim-relevant passage from a retrieved document.
 */
export function extractVerifiedPageData(rawBody, contentType, pageUrl, claimText = "") {
  let title = "";
  let canonicalUrl = pageUrl;
  let publicationTimestamp = null;
  let cleanText = "";

  if (contentType?.includes("html") || /<html|<body|<article|<p/i.test(rawBody)) {
    const $ = cheerio.load(rawBody);
    $("script, style, noscript, svg, iframe, header, footer, nav, aside, form").remove();

    title =
      $('meta[property="og:title"]').attr("content")?.trim() ||
      $("title").text().trim() ||
      $("h1").first().text().trim() ||
      "";

    const rawCanonical = $('link[rel="canonical"]').attr("href")?.trim();
    if (rawCanonical) {
      try {
        const resolved = new URL(rawCanonical, pageUrl);
        if (extractDomain(resolved.toString()) === extractDomain(pageUrl)) {
          canonicalUrl = resolved.toString();
        }
      } catch {
        // Ignore malformed canonical tag
      }
    }

    const rawDate =
      $('meta[property="article:published_time"]').attr("content") ||
      $('meta[name="publish-date"]').attr("content") ||
      $('meta[name="date"]').attr("content") ||
      $("time").first().attr("datetime") ||
      null;
    publicationTimestamp = parseOptionalDate(rawDate);

    const blocks = $("article p, main p, p, li")
      .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get()
      .filter((t) => t.length >= 25);

    cleanText = blocks.length > 0
      ? blocks.join(" ")
      : $("body").text().replace(/\s+/g, " ").trim();
  } else {
    cleanText = String(rawBody || "").replace(/\s+/g, " ").trim();
  }

  cleanText = cleanText.slice(0, 15000);
  if (!cleanText || cleanText.length < 30) {
    return {
      empty: true,
      title,
      canonicalUrl,
      publicationTimestamp,
      cleanText: "",
      exactPassage: null,
    };
  }

  // Extract the sentence window with highest lexical relevance to the claim
  const sentences = cleanText
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  const keywords = (claimText || "")
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  let exactPassage = cleanText.slice(0, 500);
  if (sentences.length > 0 && keywords.length > 0) {
    let bestScore = -1;
    let bestIdx = 0;
    for (let i = 0; i < sentences.length; i++) {
      const lower = sentences[i].toLowerCase();
      let overlap = 0;
      for (const kw of keywords) {
        if (lower.includes(kw)) overlap++;
      }
      if (overlap > bestScore) {
        bestScore = overlap;
        bestIdx = i;
      }
    }
    exactPassage = sentences.slice(bestIdx, bestIdx + 3).join(" ").slice(0, 700);
  }

  return {
    empty: false,
    title,
    canonicalUrl,
    publicationTimestamp,
    cleanText,
    exactPassage,
  };
}

/**
 * Verifies a discovered evidence lead by performing a real SSRF-safe retrieval of the target document,
 * validating hostname/publisher authenticity, and computing a content hash over actual retrieved text.
 * Never promotes an unretrieved search snippet to a verified retrieved document.
 */
export async function verifyAndEnrichEvidenceLead(lead, options = {}) {
  const { claimText = "", fetcher = safeFetch, expectedDomains = [] } = options;
  const retrievedAt = new Date();
  const originalUrl = lead?.url ? String(lead.url).trim() : null;

  if (!originalUrl) {
    return {
      ...lead,
      originalUrl: null,
      canonicalUrl: null,
      actualHostname: null,
      publisher: lead?.sourceName || "Unknown",
      sourceCategory: "UNVERIFIED_LEAD",
      exactPassage: null,
      publicationTimestamp: parseOptionalDate(lead?.publicationDate) || null,
      contentHash: null,
      retrievalStatus: "DISCOVERED_UNRETRIEVED",
      retrievalMethod: "DISCOVERY_LEAD_ONLY",
      httpStatus: null,
      contentType: null,
      sourceAuthority: "UNKNOWN",
      stance: "NEUTRAL",
      isIndependent: true,
      snippet: lead?.snippet ? `[UNRETRIEVED LEAD] ${lead.snippet}` : "[UNRETRIEVED LEAD] No URL supplied.",
      rawJson: {
        ...(lead?.rawJson && typeof lead.rawJson === "object" ? lead.rawJson : {}),
        retrievalStatus: "DISCOVERED_UNRETRIEVED",
        retrievedAt: retrievedAt.toISOString(),
      },
    };
  }

  let initialHostname = extractDomain(originalUrl);
  const lookalikeCheck = detectLookalikeDomain(initialHostname);
  const credibility = getSourceCredibility(initialHostname);

  // Reject lookalike / impersonating hostnames immediately
  if (lookalikeCheck.isSuspicious) {
    return {
      ...lead,
      kind: "SOURCE_CREDIBILITY",
      sourceName: `Rejected Lookalike Source (${initialHostname})`,
      originalUrl,
      canonicalUrl: null,
      actualHostname: initialHostname,
      publisher: initialHostname,
      sourceCategory: "IMPERSONATION_REJECTED",
      exactPassage: null,
      publicationTimestamp: null,
      contentHash: null,
      retrievalStatus: "FETCH_FAILED",
      retrievalMethod: "HOSTNAME_VERIFICATION",
      httpStatus: null,
      contentType: null,
      sourceAuthority: "UNRELIABLE",
      stance: "NEUTRAL",
      isIndependent: true,
      snippet: `Lookalike domain rejected before retrieval: ${lookalikeCheck.reason}`,
      rawJson: {
        lookalike: lookalikeCheck,
        retrievedAt: retrievedAt.toISOString(),
      },
    };
  }

  // Verify publisher matches allowed domains when searching official portals (ECI / PIB)
  if (expectedDomains.length > 0) {
    const hostMatchesExpected = expectedDomains.some(
      (d) => initialHostname === d || initialHostname.endsWith(`.${d}`)
    );
    if (!hostMatchesExpected) {
      return {
        ...lead,
        kind: "WEB",
        originalUrl,
        canonicalUrl: null,
        actualHostname: initialHostname,
        publisher: credibility.name || initialHostname,
        sourceCategory: "UNEXPECTED_PUBLISHER",
        exactPassage: null,
        publicationTimestamp: null,
        contentHash: null,
        retrievalStatus: "DISCOVERED_UNRETRIEVED",
        retrievalMethod: "HOSTNAME_MISMATCH",
        httpStatus: null,
        contentType: null,
        sourceAuthority: credibility.tier || "UNKNOWN",
        stance: "NEUTRAL",
        isIndependent: true,
        snippet: `Search result hostname '${initialHostname}' did not match expected official portal [${expectedDomains.join(", ")}].`,
        rawJson: {
          rejectedOfficialClaim: true,
          actualHostname: initialHostname,
          expectedDomains,
          retrievedAt: retrievedAt.toISOString(),
        },
      };
    }
  }

  try {
    const fetched = await fetcher(originalUrl, {
      timeoutMs: 7000,
      maxBytes: 1.5 * 1024 * 1024,
      maxRedirects: 3,
    });

    const finalHostname = fetched.resolvedHostname || extractDomain(fetched.finalUrl || originalUrl);
    const finalCredibility = getSourceCredibility(finalHostname);
    const finalLookalike = detectLookalikeDomain(finalHostname);

    if (finalLookalike.isSuspicious) {
      throw new Error(`Redirected to lookalike domain '${finalHostname}'.`);
    }

    if (expectedDomains.length > 0) {
      const finalMatches = expectedDomains.some(
        (d) => finalHostname === d || finalHostname.endsWith(`.${d}`)
      );
      if (!finalMatches) {
        throw new Error(`Redirected outside expected domain allowlist to '${finalHostname}'.`);
      }
    }

    const extracted = extractVerifiedPageData(
      fetched.text,
      fetched.contentType,
      fetched.finalUrl || originalUrl,
      claimText
    );

    if (extracted.empty) {
      return {
        ...lead,
        url: fetched.finalUrl || originalUrl,
        originalUrl,
        canonicalUrl: extracted.canonicalUrl,
        actualHostname: finalHostname,
        publisher: finalCredibility.name || lead.sourceName || finalHostname,
        sourceCategory: lead.kind === "OFFICIAL" ? "OFFICIAL_PORTAL" : "WEB_ARTICLE",
        title: extracted.title || lead.title || finalHostname,
        exactPassage: null,
        publicationTimestamp: extracted.publicationTimestamp || parseOptionalDate(lead?.publicationDate),
        contentHash: null,
        retrievalStatus: "FETCH_FAILED",
        retrievalMethod: "SAFE_HTTP_SCRAPE",
        httpStatus: fetched.status ?? 200,
        contentType: fetched.contentType || null,
        sourceAuthority: finalCredibility.tier || "UNKNOWN",
        stance: "NEUTRAL",
        isIndependent: true,
        snippet: `[EMPTY SOURCE CONTENT] Target page at ${finalHostname} returned no extractable text.`,
        rawJson: {
          retrievalStatus: "FETCH_FAILED",
          httpStatus: fetched.status ?? 200,
          actualHostname: finalHostname,
          retrievedAt: retrievedAt.toISOString(),
        },
      };
    }

    const contentHash = computeEvidenceContentHash({
      canonicalUrl: extracted.canonicalUrl,
      actualHostname: finalHostname,
      retrievedText: extracted.cleanText,
    });

    const authorityTier = finalCredibility.tier || "UNKNOWN";
    const resolvedKind =
      lead.kind === "FACT_CHECK"
        ? "FACT_CHECK"
        : authorityTier === "OFFICIAL"
        ? "OFFICIAL"
        : "WEB";

    return {
      ...lead,
      kind: resolvedKind,
      sourceName: finalCredibility.name || lead.sourceName || finalHostname,
      url: fetched.finalUrl || originalUrl,
      originalUrl,
      canonicalUrl: extracted.canonicalUrl,
      actualHostname: finalHostname,
      publisher: finalCredibility.name || finalHostname,
      sourceCategory:
        resolvedKind === "OFFICIAL"
          ? "OFFICIAL_ELECTION_AUTHORITY"
          : resolvedKind === "FACT_CHECK"
          ? "IFCN_FACT_CHECKER"
          : "INDEPENDENT_WEB_REPORT",
      title: extracted.title || lead.title || finalHostname,
      snippet: extracted.exactPassage,
      exactPassage: extracted.exactPassage,
      publicationTimestamp: extracted.publicationTimestamp || parseOptionalDate(lead?.publicationDate),
      contentHash,
      retrievalStatus: "RETRIEVED",
      retrievalMethod: "SAFE_HTTP_SCRAPE",
      httpStatus: fetched.status ?? 200,
      contentType: fetched.contentType || null,
      sourceAuthority: authorityTier,
      stance: lead.stance || "NEUTRAL",
      retrievedAt,
      isIndependent: true,
      rawJson: {
        ...(lead?.rawJson && typeof lead.rawJson === "object" ? lead.rawJson : {}),
        contentHash,
        retrievalMode: "LIVE_RETRIEVED",
        retrievalStatus: "RETRIEVED",
        actualHostname: finalHostname,
        canonicalUrl: extracted.canonicalUrl,
        httpStatus: fetched.status ?? 200,
        contentType: fetched.contentType,
        retrievedAt: retrievedAt.toISOString(),
      },
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    // Do NOT treat failed page retrieval as supporting/contradicting evidence
    return {
      ...lead,
      url: originalUrl,
      originalUrl,
      canonicalUrl: null,
      actualHostname: initialHostname,
      publisher: credibility.name || lead.sourceName || initialHostname,
      sourceCategory: "UNVERIFIED_DISCOVERY_LEAD",
      exactPassage: null,
      publicationTimestamp: parseOptionalDate(lead?.publicationDate),
      contentHash: null,
      retrievalStatus: "DISCOVERED_UNRETRIEVED",
      retrievalMethod: "DISCOVERY_LEAD_ONLY",
      httpStatus: null,
      contentType: null,
      sourceAuthority: credibility.tier || "UNKNOWN",
      stance: "NEUTRAL",
      retrievedAt,
      isIndependent: true,
      snippet: `[UNRETRIEVED DISCOVERY LEAD - NOT VERIFIED] Source page could not be independently fetched (${errMsg.slice(0, 120)}).`,
      rawJson: {
        retrievalStatus: "DISCOVERED_UNRETRIEVED",
        retrievalError: errMsg.slice(0, 200),
        discoverySnippet: lead?.snippet ? String(lead.snippet).slice(0, 400) : null,
        actualHostname: initialHostname,
        retrievedAt: retrievedAt.toISOString(),
      },
    };
  }
}

/**
 * Ensures multiple hits from the same hostname or identical contentHash are marked non-independent
 * so duplicate or syndicated copies cannot inflate verification confidence.
 */
export function markSourceIndependence(items = []) {
  const seenHostnames = new Set();
  const seenHashes = new Set();

  return items.map((item) => {
    const host = (item.actualHostname || extractDomain(item.url || item.sourceName || "")).toLowerCase();
    const hash = item.contentHash || null;

    const duplicateHost = host && seenHostnames.has(host);
    const duplicateHash = hash && seenHashes.has(hash);

    if (host) seenHostnames.add(host);
    if (hash) seenHashes.add(hash);

    return {
      ...item,
      isIndependent: !(duplicateHost || duplicateHash),
    };
  });
}

/**
 * Legacy helper retained strictly for mock test fixture tagging.
 */
export function attachEvidenceProvenance(items, retrievalMode = "MOCK") {
  const retrievedAt = new Date();
  return (items || []).map((item) => {
    const hostname = extractDomain(item.url || item.sourceName || "");
    const credibility = getSourceCredibility(hostname);
    const hash = computeEvidenceContentHash({
      canonicalUrl: item.url || "",
      actualHostname: hostname,
      retrievedText: item.exactPassage || item.snippet || item.title || "",
    });

    return {
      ...item,
      originalUrl: item.url || null,
      canonicalUrl: item.url || null,
      actualHostname: hostname || null,
      publisher: item.sourceName || credibility.name,
      sourceCategory: retrievalMode === "MOCK" ? "MOCK_FIXTURE" : "LIVE_VERIFIED",
      exactPassage: item.exactPassage || item.snippet || null,
      publicationTimestamp: parseOptionalDate(item.publicationDate),
      contentHash: hash,
      retrievalStatus: retrievalMode === "MOCK" ? "MOCK_VERIFIED" : "RETRIEVED",
      retrievalMethod: retrievalMode === "MOCK" ? "MOCK" : "SAFE_HTTP_SCRAPE",
      httpStatus: retrievalMode === "MOCK" ? 200 : item.httpStatus ?? 200,
      contentType: retrievalMode === "MOCK" ? "text/html" : item.contentType ?? "text/html",
      sourceAuthority: credibility.tier || "UNKNOWN",
      retrievedAt,
      isIndependent: item.isIndependent ?? true,
      rawJson: {
        ...(item.rawJson && typeof item.rawJson === "object" ? item.rawJson : {}),
        contentHash: hash,
        retrievalMode,
        retrievedAt: retrievedAt.toISOString(),
      },
    };
  });
}
