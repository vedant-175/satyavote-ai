import { prisma } from "../db/prisma";
import {
  extractDomain,
  getSourceCredibility,
  detectLookalikeDomain,
} from "../../config/sources";

/**
 * Analyzes domain credibility, checks allowlist/blocklist tiers and lookalike signals,
 * and persists a SourceProfile in PostgreSQL.
 * Note: A source domain's authority NEVER proves claim truth; stance stays NEUTRAL unless
 * flagged as UNRELIABLE / impersonating an official portal.
 */
export async function analyzeDomainCredibility(domainOrUrl) {
  const domain = extractDomain(domainOrUrl);
  const credibility = getSourceCredibility(domain);
  const lookalike = detectLookalikeDomain(domain);

  let reputationTier = credibility.tier;
  let stance = "NEUTRAL";
  let notes = credibility.notes;

  if (lookalike.isSuspicious) {
    reputationTier = "UNRELIABLE";
    stance = "CONTRADICTS";
    notes = `CRITICAL WARNING: ${lookalike.reason}`;
  } else if (credibility.tier === "UNRELIABLE") {
    stance = "CONTRADICTS";
  } else if (credibility.tier === "OFFICIAL") {
    notes = `${credibility.name} is an official Indian statutory/election portal (context only — claim requires document-level verification).`;
  } else if (credibility.tier === "CREDIBLE") {
    notes = `${credibility.name} is an IFCN-certified independent fact-checker (context only — claim requires document-level verification).`;
  }

  const profileAnalysis = {
    domain,
    reputationTier,
    ageDays: null, // Never fabricate fixed 365-day estimates when RDAP is not queried
    isLookalike: lookalike.isSuspicious,
    lookalikeTarget: lookalike.impersonatingDomain || null,
    notes,
  };

  try {
    await prisma.sourceProfile.upsert({
      where: { domain },
      update: {
        reputationTier,
        notes,
        checkedAt: new Date(),
      },
      create: {
        domain,
        reputationTier,
        ageDays: null,
        notes,
        checkedAt: new Date(),
      },
    });
  } catch (err) {
    console.warn(`[SourceProfile] Failed to upsert profile for ${domain}:`, err);
  }

  const evidence = {
    kind: "SOURCE_CREDIBILITY",
    sourceName: `Domain Credibility Audit: ${domain}`,
    url: `https://${domain}`,
    originalUrl: `https://${domain}`,
    canonicalUrl: `https://${domain}`,
    actualHostname: domain,
    publisher: credibility.name || domain,
    sourceCategory: "DOMAIN_AUDIT",
    title: `Domain Reputation Audit for ${domain} (${reputationTier})`,
    snippet: `Reputation Tier: ${reputationTier}. ${notes}`,
    exactPassage: null,
    stance,
    retrievalStatus: "DOMAIN_PROFILE",
    retrievalMethod: "DOMAIN_ALLOWLIST_CHECK",
    sourceAuthority: reputationTier,
    isIndependent: false, // Domain profile alone never counts as an independent corroborating source
    rawJson: {
      domain,
      reputationTier,
      lookalike,
    },
  };

  return { evidence, profile: profileAnalysis };
}
