import { searchWebLeads, buildDiscoveryQueries } from "./search";
import { attachEvidenceProvenance, verifyAndEnrichEvidenceLead } from "./provenance";
import { verifyPublisherHostname } from "../../config/sources";
import { isMockModeAllowed } from "../security/env";

const ALLOWED_PIB_DOMAINS = ["pib.gov.in"];

/**
 * Targeted official query for the Press Information Bureau (PIB) Fact Check Unit.
 * Strictly validates that retrieved URLs belong to pib.gov.in (blocks fakepib.in / impersonators)
 * and verifies actual page content before counting as retrieved official evidence.
 */
export async function searchOfficialPib(claimText, options = {}) {
  const clean = (claimText || "").toLowerCase();

  if (isMockModeAllowed()) {
    if (clean.includes("voter id") || clean.includes("epic") || clean.includes("card") || clean.includes("vote without")) {
      return attachEvidenceProvenance([
        {
          kind: "OFFICIAL",
          sourceName: "PIB Fact Check Unit",
          url: "https://pib.gov.in/PressReleasePage.aspx?PRID=1914285",
          title: "PIB Fact Check: Viral claim on voter identity compulsion is FALSE",
          snippet: "PIB Fact Check Alert: A viral claim asserts that individuals without an EPIC card cannot cast their vote. Fact: This claim is completely false. As clarified by the Election Commission of India, registered voters can vote using 12 approved alternative photo identity cards.",
          stance: "CONTRADICTS",
          rawJson: {
            domain: "pib.gov.in",
            agency: "Press Information Bureau Fact Check",
            rating: "FALSE",
          },
        },
      ], "MOCK");
    }

    if (clean.includes("evm") || clean.includes("battery") || clean.includes("tamper")) {
      return attachEvidenceProvenance([
        {
          kind: "OFFICIAL",
          sourceName: "PIB Fact Check Unit",
          url: "https://pib.gov.in/PressReleasePage.aspx?PRID=2021481",
          title: "PIB Fact Check: Claims of EVM manipulation via battery levels are misleading and false",
          snippet: "PIB Clarification: Social media messages alleging pre-programmed votes based on 99% battery levels are unfounded. Control unit batteries are sealed in presence of candidate polling agents and have no link to vote memory.",
          stance: "CONTRADICTS",
          rawJson: {
            domain: "pib.gov.in",
            agency: "Press Information Bureau Fact Check",
            rating: "FALSE",
          },
        },
      ], "MOCK");
    }

    if (clean.includes("aadhaar") || clean.includes("delete") || clean.includes("list")) {
      return attachEvidenceProvenance([
        {
          kind: "OFFICIAL",
          sourceName: "PIB Fact Check Unit",
          url: "https://pib.gov.in/PressReleasePage.aspx?PRID=1958212",
          title: "PIB Fact Check: No names deleted from voter rolls for unlinked Aadhaar",
          snippet: "PIB Fact Check: Rumors that voters who haven't linked Aadhaar with Form 6B have been removed from electoral roll are false. ECI reiterated that non-submission of Aadhaar is not a ground for deletion.",
          stance: "CONTRADICTS",
          rawJson: {
            domain: "pib.gov.in",
            agency: "Press Information Bureau Fact Check",
            rating: "FALSE",
          },
        },
      ], "MOCK");
    }

    return [];
  }

  if (!process.env.SEARCH_API_KEY) {
    console.warn("[PIB Search] SEARCH_API_KEY missing in live mode; skipping.");
    return [];
  }

  const discoveryQueries = buildDiscoveryQueries(claimText, options);
  const query = `site:pib.gov.in "Fact Check" ${discoveryQueries[1] || discoveryQueries[0]}`.slice(0, 140);
  try {
    let rawLeads = options.leads || (await searchWebLeads(query, { limit: 3 }));
    if (!options.leads && rawLeads.length === 0) {
      rawLeads = await searchWebLeads(`site:pib.gov.in ${discoveryQueries[0]}`.slice(0, 140), { limit: 3 });
    }
    const results = [];

    for (const lead of rawLeads) {
      const hostCheck = verifyPublisherHostname(lead.url, ALLOWED_PIB_DOMAINS);
      if (!hostCheck.valid) {
        console.warn(`[PIB Search] Rejected non-PIB result URL '${lead.url}': ${hostCheck.reason}`);
        continue;
      }

      const verified = await verifyAndEnrichEvidenceLead(
        {
          ...lead,
          kind: "OFFICIAL",
          sourceName: "PIB Fact Check Unit",
        },
        {
          claimText,
          fetcher: options.fetcher,
          expectedDomains: ALLOWED_PIB_DOMAINS,
        }
      );
      results.push(verified);
    }

    return results;
  } catch (err) {
    console.warn(`[PIB Search] Error querying pib.gov.in:`, err);
    return [];
  }
}
