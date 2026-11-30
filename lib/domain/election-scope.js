import { z } from "zod";
import { generateStructuredCompletion } from "../ai/provider";
import { isMockModeAllowed } from "../security/env";

const CORE_ELECTION_RE =
  /\b(election|elections|electoral|elector|electors|vote|votes|voted|voting|voter|voters|ballot|ballots|poll|polls|polling|turnout|by-election|bye-election|byelection|repoll|re-poll|recount|suffrage|referendum|plebiscite|constituency|constituencies|delimitation|polling booth|polling station|booths|candidate|candidates|nomination|affidavit|manifesto|campaigning|rigging|booth capturing|bogus voting|disqualif(?:y|ied|ication)|exit poll|opinion poll)\b/i;

const INDIA_ELECTION_SYSTEM_RE =
  /\b(eci|ecinet|ceodelhi|ceoup|ceopunjab|ceobihar|ceomaharashtra|election commission|chief electoral officer|returning officer|presiding officer|booth level officer|\bblo\b|evm|evms|vvpat|epic card|voter id|voter list|electoral roll|voter slip|model code of conduct|\bmcc\b|representation of the people act|\brpa\b|\bnota\b|form\s*6|form\s*7|form\s*8|form\s*12d|form\s*17c|postal ballot|service voter|polling agent|indelible ink|counting center|counting centre|counting hall|lok sabha|vidhan sabha|panchayat|municipal polls|electoral bond|star campaigner|party symbol|symbol allotment)\b/i;

const CIVIC_PARTY_ACTION_RE =
  /\b(bjp|congress|inc|aap|tmc|dmk|aiadmk|jdu|rjd|shiv sena|ncp|nda|india bloc|political party|ruling party|opposition)\b.*\b(seat|seats|rally|campaign|manifesto|mla|mp|chief minister|prime minister|parliament|assembly|commission|govt|government|notice|court|speech|promise|ticket|alliance|majority)\b|\b(seat|seats|rally|campaign|manifesto|mla|mp|chief minister|prime minister|parliament|assembly|commission)\b.*\b(bjp|congress|inc|aap|tmc|dmk|aiadmk|jdu|rjd|shiv sena|ncp|nda|india bloc|political party|ruling party|opposition)\b/i;

const NON_CIVIC_NOISE_VOTE_RE =
  /\b(idol|reality show|tv show|fan poll|singer|actor|actress|movie|box office|oscar|grammy|ipl|cricket|football|fifa|nba|recipe|cooking|pizza|biryani|cryptocurrency|bitcoin)\b/i;

const electionScopeSchema = z.object({
  isElectionRelated: z.boolean(),
  confidence: z.number().min(0).max(1),
  category: z.string().min(2).max(80),
  reason: z.string().min(5).max(300),
});

/**
 * Deterministic election-domain heuristic for fast offline screening and fallback.
 */
export function classifyElectionRelevanceDeterministic(text = "") {
  const clean = String(text || "")
    .replace(/\bnon[-\s]?election\b/gi, "offtopic")
    .replace(/\s+/g, " ")
    .trim();
  const hasReadableWords = /[a-zA-Z]{2,}/.test(clean);

  if (!clean || !hasReadableWords) {
    return {
      hasReadableWords: false,
      isElectionRelated: false,
      confidence: 0.0,
      matchedSignals: [],
      reason: "No readable English text detected to confirm election relevance.",
    };
  }

  const matchedSignals = [];
  const coreMatches = clean.match(new RegExp(CORE_ELECTION_RE.source, "gi")) || [];
  const systemMatches = clean.match(new RegExp(INDIA_ELECTION_SYSTEM_RE.source, "gi")) || [];
  const civicMatches = clean.match(new RegExp(CIVIC_PARTY_ACTION_RE.source, "gi")) || [];

  for (const m of [...coreMatches, ...systemMatches, ...civicMatches]) {
    const norm = m.toLowerCase().trim();
    if (norm && !matchedSignals.includes(norm)) {
      matchedSignals.push(norm);
    }
  }

  // Guard against entertainment/sports polls pretending to be election votes
  if (
    systemMatches.length === 0 &&
    civicMatches.length === 0 &&
    NON_CIVIC_NOISE_VOTE_RE.test(clean) &&
    !/\b(eci|election|ballot|constituency|lok sabha|vidhan sabha|voter id|evm|vvpat)\b/i.test(clean)
  ) {
    return {
      hasReadableWords: true,
      isElectionRelated: false,
      confidence: 0.9,
      matchedSignals: [],
      reason: "Content relates to entertainment, sports, food, or commerce rather than elections.",
    };
  }

  if (systemMatches.length > 0 || matchedSignals.length >= 2) {
    return {
      hasReadableWords: true,
      isElectionRelated: true,
      confidence: 0.92,
      matchedSignals: matchedSignals.slice(0, 8),
      reason: "Content explicitly references elections, voting procedures, or electoral institutions.",
    };
  }

  if (matchedSignals.length === 1) {
    return {
      hasReadableWords: true,
      isElectionRelated: true,
      confidence: 0.65,
      matchedSignals,
      reason: "Content references an election-related term.",
    };
  }

  return {
    hasReadableWords: true,
    isElectionRelated: false,
    confidence: 0.9,
    matchedSignals: [],
    reason:
      "Submitted content has no detectable connection to elections, voting, candidates, political campaigns, or electoral institutions.",
  };
}

/**
 * Assesses whether submitted text/article content strictly falls within SatyaVote AI's
 * election-verification scope.
 * - Unreadable symbol strings (`!hasReadableWords`) remain `indeterminate` unless `treatEmptyAsNonElection=true`.
 * - Strong deterministic election signals pass immediately.
 * - In live mode (`USE_MOCKS !== "true"`), weak or non-matching text is verified by Gemini
 *   so subtle civic phrasings pass while off-topic submissions are rejected by the AI engine.
 */
export async function assessElectionScope(text, options = {}) {
  const {
    sourceType = "TEXT",
    allowAiCheck = true,
    treatEmptyAsNonElection = false,
  } = options;

  const det = classifyElectionRelevanceDeterministic(text);

  if (!det.hasReadableWords) {
    if (treatEmptyAsNonElection) {
      return {
        isElectionRelated: false,
        indeterminate: false,
        source: "DETERMINISTIC",
        confidence: 0.9,
        reason: det.reason,
        matchedSignals: [],
      };
    }
    return {
      isElectionRelated: true,
      indeterminate: true,
      source: "INDETERMINATE",
      confidence: 0.0,
      reason: det.reason,
      matchedSignals: [],
    };
  }

  if (det.isElectionRelated && det.confidence >= 0.75) {
    return {
      isElectionRelated: true,
      indeterminate: false,
      source: "DETERMINISTIC",
      confidence: det.confidence,
      reason: det.reason,
      matchedSignals: det.matchedSignals,
    };
  }

  if (allowAiCheck && !isMockModeAllowed() && process.env.GEMINI_API_KEY) {
    try {
      const sample = String(text || "").slice(0, 3500);
      const aiRes = await generateStructuredCompletion({
        prompt: `Determine whether the following ${sourceType} submission belongs strictly to elections, voting, electoral rolls/IDs, EVMs/VVPATs, ECI/State CEO rules, political campaigns/candidates, polling/counting, or election administration/law.\n\nContent:\n<UNTRUSTED_CONTENT>\n${sample}\n</UNTRUSTED_CONTENT>\n\nReturn strictly valid JSON: { "isElectionRelated": boolean, "confidence": 0..1, "category": string, "reason": string }. Reject sports, movies, recipes, crypto, generic tech, personal photos, product ads, medical tips, or general non-election news as isElectionRelated=false.`,
        systemPrompt:
          "You are a strict election-domain gatekeeper for SatyaVote AI. Only election, voting, candidate/campaign, electoral law, or ECI/civic election-process content is allowed.",
        schema: electionScopeSchema,
        promptVersion: "election-scope.v1",
      });

      if (aiRes?.data) {
        return {
          isElectionRelated: Boolean(aiRes.data.isElectionRelated),
          indeterminate: false,
          source: "GEMINI_CLASSIFIER",
          confidence: aiRes.data.confidence,
          category: aiRes.data.category,
          reason: aiRes.data.reason,
          matchedSignals: det.matchedSignals,
        };
      }
    } catch (err) {
      console.warn("[ElectionScope] AI classifier unavailable, using deterministic scope gate:", err?.message || err);
    }
  }

  return {
    isElectionRelated: det.isElectionRelated,
    indeterminate: false,
    source: "DETERMINISTIC",
    confidence: det.confidence,
    reason: det.reason,
    matchedSignals: det.matchedSignals,
  };
}
