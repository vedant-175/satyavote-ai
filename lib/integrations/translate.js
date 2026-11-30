const NON_ENGLISH_SCRIPT_RANGES = [
  { code: "hi", name: "Devanagari", start: 0x0900, end: 0x097f },
  { code: "bn", name: "Bengali", start: 0x0980, end: 0x09ff },
  { code: "pa", name: "Gurmukhi", start: 0x0a00, end: 0x0a7f },
  { code: "gu", name: "Gujarati", start: 0x0a80, end: 0x0aff },
  { code: "or", name: "Odia", start: 0x0b00, end: 0x0b7f },
  { code: "ta", name: "Tamil", start: 0x0b80, end: 0x0bff },
  { code: "te", name: "Telugu", start: 0x0c00, end: 0x0c7f },
  { code: "kn", name: "Kannada", start: 0x0c80, end: 0x0cff },
  { code: "ml", name: "Malayalam", start: 0x0d00, end: 0x0d7f },
  { code: "ur", name: "Perso-Arabic/Urdu", start: 0x0600, end: 0x06ff },
];

const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const GURMUKHI_DIGITS = "੦੧੨੩੪੫੬੭੮੯";

const ENGLISH_NEGATION_RE =
  /\b(not|never|no|cannot|can't|couldn't|didn't|doesn't|without|prohibited|denied|false|refused|zero|unable|neither|nor)\b/i;

/**
 * Normalizes non-ASCII Indic digits into ASCII digits.
 */
export function normalizeNumeralsToAscii(text = "") {
  let out = "";
  for (const ch of String(text || "")) {
    const devIdx = DEVANAGARI_DIGITS.indexOf(ch);
    if (devIdx >= 0) {
      out += String(devIdx);
      continue;
    }
    const gurIdx = GURMUKHI_DIGITS.indexOf(ch);
    if (gurIdx >= 0) {
      out += String(gurIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Inspects Unicode character blocks to distinguish English (Latin) input from
 * unsupported non-English scripts cleanly.
 */
export function analyzeLanguageProfile(text, hintLanguage = null) {
  const raw = String(text || "").trim();
  const normalizedHint = hintLanguage ? String(hintLanguage).toLowerCase().trim() : null;

  if (!raw) {
    return {
      detectedLanguage: normalizedHint || "en",
      scriptCounts: {},
      latinRatio: 0,
      dominantIndicRatio: 0,
      isMixedLanguage: false,
      hintMismatch: Boolean(normalizedHint && normalizedHint !== "en"),
      isEnglishOnly: !normalizedHint || normalizedHint === "en",
    };
  }

  const counts = {};
  let latinCount = 0;
  let letterCount = 0;

  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      latinCount++;
      letterCount++;
      continue;
    }
    for (const range of NON_ENGLISH_SCRIPT_RANGES) {
      if (code >= range.start && code <= range.end) {
        counts[range.code] = (counts[range.code] || 0) + 1;
        letterCount++;
        break;
      }
    }
  }

  const denom = Math.max(1, letterCount);
  let topNonEnglishCode = null;
  let topNonEnglishCount = 0;
  for (const [code, count] of Object.entries(counts)) {
    if (count > topNonEnglishCount) {
      topNonEnglishCount = count;
      topNonEnglishCode = code;
    }
  }

  const dominantIndicRatio = topNonEnglishCount / denom;
  const latinRatio = latinCount / denom;
  const detectedLanguage = topNonEnglishCode && dominantIndicRatio >= 0.15 ? topNonEnglishCode : "en";
  const isMixedLanguage = Boolean(topNonEnglishCode && dominantIndicRatio >= 0.10 && latinRatio >= 0.15);
  const hintMismatch = Boolean(normalizedHint && normalizedHint !== detectedLanguage);
  const isEnglishOnly =
    detectedLanguage === "en" && !isMixedLanguage && (!normalizedHint || normalizedHint === "en");

  return {
    detectedLanguage,
    scriptCounts: counts,
    latinRatio: Math.round(latinRatio * 100) / 100,
    dominantIndicRatio: Math.round(dominantIndicRatio * 100) / 100,
    isMixedLanguage,
    hintMismatch,
    isEnglishOnly,
  };
}

/**
 * Detects whether text is English ("en") or identifies non-English script codes so
 * English-only gates can fail closed safely.
 */
export function detectLanguage(text) {
  return analyzeLanguageProfile(text).detectedLanguage;
}

export function validateTranslationFidelity(originalText, candidateText) {
  const cleanOriginal = normalizeNumeralsToAscii(originalText);
  const cleanCandidate = String(candidateText || "").trim();
  const profile = analyzeLanguageProfile(cleanOriginal);

  if (profile.detectedLanguage !== "en" || profile.isMixedLanguage) {
    const issue = "Non-English script is not supported; SatyaVote AI operates in English-only mode.";
    return { valid: false, passed: false, score: 0, issues: [issue], reason: issue };
  }

  if (!cleanCandidate || cleanCandidate.length < 4) {
    const issue = "Normalized text was empty or truncated.";
    return { valid: false, passed: false, score: 0, issues: [issue], reason: issue };
  }

  const origNumbers = cleanOriginal.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const candNumbers = cleanCandidate.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const missingNumbers = origNumbers.filter((n) => !candNumbers.includes(n));
  const issues = [];
  if (missingNumbers.length > 0) {
    issues.push(`Normalized text dropped numeric token(s): ${missingNumbers.join(", ")}`);
  }

  if (ENGLISH_NEGATION_RE.test(cleanOriginal) && !ENGLISH_NEGATION_RE.test(cleanCandidate)) {
    issues.push("Negation detected in original text was dropped.");
  }

  const passed = issues.length === 0;
  return {
    valid: passed,
    passed,
    score: passed ? 1.0 : 0.0,
    issues,
    reason: passed ? null : issues.join(" "),
  };
}

/**
 * English-only normalization gate.
 * Passes English content through directly without calling external translation,
 * and fails closed (`translationStatus: "UNSUPPORTED_LANGUAGE"`) on non-English input.
 */
export async function normalizeToEnglish(text, hintLanguage = "en") {
  const profile = analyzeLanguageProfile(text, hintLanguage);
  const normalizedHint = hintLanguage ? String(hintLanguage).toLowerCase().trim() : "en";
  const detected =
    normalizedHint && normalizedHint !== "en" && profile.detectedLanguage === "en"
      ? normalizedHint
      : profile.detectedLanguage;

  if (detected === "en" && !profile.isMixedLanguage && (!normalizedHint || normalizedHint === "en")) {
    return {
      supported: true,
      originalText: text,
      originalLanguage: "en",
      detectedLanguage: "en",
      hintLanguage: "en",
      hintMismatch: false,
      isMixedLanguage: false,
      englishText: text,
      translated: false,
      translationProvider: "ENGLISH_ONLY",
      translationStatus: "NOT_NEEDED",
      translationFidelity: { passed: true, score: 1.0, issues: [] },
      translationLimitations: [],
      translationError: null,
      requiresTranslationReview: false,
      translationFailed: false,
      originalLanguageSearchRecommended: false,
    };
  }

  const reason = `Non-English content (${detected}) is not supported; SatyaVote AI verifies English-only claims.`;
  return {
    supported: false,
    originalText: text,
    originalLanguage: detected,
    detectedLanguage: detected,
    hintLanguage: normalizedHint || detected,
    hintMismatch: profile.hintMismatch,
    isMixedLanguage: profile.isMixedLanguage,
    englishText: text,
    translated: false,
    translationProvider: "DISABLED_ENGLISH_ONLY",
    translationStatus: "UNSUPPORTED_LANGUAGE",
    translationFidelity: { passed: false, score: 0.0, issues: [reason] },
    translationLimitations: [reason],
    translationError: reason,
    requiresTranslationReview: true,
    translationFailed: true,
    originalLanguageSearchRecommended: false,
  };
}
