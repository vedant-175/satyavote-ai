import { searchWebLeads, buildDiscoveryQueries } from "./search";
import { attachEvidenceProvenance, verifyAndEnrichEvidenceLead } from "./provenance";
import { OFFICIAL_ELECTION_DOMAINS, verifyPublisherHostname } from "../../config/sources";
import { isMockModeAllowed } from "../security/env";

const ALLOWED_ECI_DOMAINS = [
  "eci.gov.in",
  ...OFFICIAL_ELECTION_DOMAINS.filter((d) => d.domain.includes("ceo")).map((d) => d.domain),
];

/**
 * Targeted official query for the Election Commission of India (ECI)
 * and State Chief Electoral Officer portals.
 * Never classifies a URL as OFFICIAL based solely on a search query filter:
 * verifies exact hostname ownership and retrieves the actual source page.
 */
export async function searchOfficialEci(claimText, options = {}) {
  const clean = (claimText || "").toLowerCase();

  if (isMockModeAllowed()) {
    if (clean.includes("voter id") || clean.includes("epic") || clean.includes("photo") || clean.includes("roll")) {
      return attachEvidenceProvenance([
        {
          kind: "OFFICIAL",
          sourceName: "Election Commission of India (ECI)",
          url: "https://eci.gov.in/voter-education/faq-identification",
          title: "ECI Handbook & FAQ: Electors Photo Identity Card (EPIC) & Alternative Documents",
          snippet: "Official ECI Notification: All electors who have been issued EPIC shall produce the EPIC for their identification at the polling station. Those electors who are not able to produce the EPIC shall produce one of the following 12 alternative photo identity documents: Aadhaar Card, MNREGA Job Card, Passbooks with photo, Driving License, PAN Card, Indian Passport, Pension document, Service ID cards, etc.",
          stance: "CONTRADICTS",
          rawJson: {
            domain: "eci.gov.in",
            authorityTier: "CONSTITUTIONAL_BODY",
            directiveRef: "ECI/LET/FUNC/EPS/2024",
          },
        },
      ], "MOCK");
    }

    if (clean.includes("evm") || clean.includes("battery") || clean.includes("tamper")) {
      return attachEvidenceProvenance([
        {
          kind: "OFFICIAL",
          sourceName: "Election Commission of India (ECI)",
          url: "https://eci.gov.in/evm-facts/status-of-evm-batteries",
          title: "ECI Manual on Electronic Voting Machine (EVM) and VVPAT Protocols",
          snippet: "Technical Clarification: The power pack (battery) inside the Control Unit is an ordinary non-rechargeable alkaline pack (7.5V) designed purely to operate the electronic circuitry without any external power grid connection. Battery percentage does not affect firmware logic or vote counts.",
          stance: "CONTRADICTS",
          rawJson: {
            domain: "eci.gov.in",
            authorityTier: "CONSTITUTIONAL_BODY",
            chapter: "EVM Hardware & Power Specification",
          },
        },
      ], "MOCK");
    }

    return attachEvidenceProvenance([
      {
        kind: "OFFICIAL",
        sourceName: "Election Commission of India (ECI)",
        url: "https://eci.gov.in/important-instructions",
        title: "Election Commission of India Official Compendium of Instructions",
        snippet: "Official guidelines, statutory notices, and standard operating procedures published by the Election Commission of India.",
        stance: "NEUTRAL",
        rawJson: { domain: "eci.gov.in" },
      },
    ], "MOCK");
  }

  if (!process.env.SEARCH_API_KEY) {
    console.warn("[ECI Search] SEARCH_API_KEY missing in live mode; skipping.");
    return [];
  }

  const discoveryQueries = buildDiscoveryQueries(claimText, options);
  const query = `site:eci.gov.in ${discoveryQueries[1] || discoveryQueries[0]}`.slice(0, 140);
  try {
    let rawLeads = options.leads || (await searchWebLeads(query, { limit: 3 }));
    if (!options.leads && rawLeads.length === 0 && discoveryQueries.length > 1) {
      rawLeads = await searchWebLeads(`site:eci.gov.in ${discoveryQueries[0]}`.slice(0, 140), { limit: 3 });
    }
    const results = [];

    for (const lead of rawLeads) {
      const hostCheck = verifyPublisherHostname(lead.url, ALLOWED_ECI_DOMAINS);
      if (!hostCheck.valid) {
        // Reject lookalikes or unexpected third-party domains cleanly — NEVER label as ECI
        console.warn(`[ECI Search] Rejected non-ECI result URL '${lead.url}': ${hostCheck.reason}`);
        continue;
      }

      const verified = await verifyAndEnrichEvidenceLead(
        {
          ...lead,
          kind: "OFFICIAL",
          sourceName: "Election Commission of India (ECI)",
        },
        {
          claimText,
          fetcher: options.fetcher,
          expectedDomains: ALLOWED_ECI_DOMAINS,
        }
      );
      results.push(verified);
    }

    return results;
  } catch (err) {
    console.warn(`[ECI Search] Error querying eci.gov.in:`, err);
    return [];
  }
}
