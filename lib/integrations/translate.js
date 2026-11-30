import { z } from "zod";
import { generateStructuredCompletion } from "../ai/provider";
import { isMockModeAllowed } from "../security/env";

const INDIC_SCRIPT_RANGES = [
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

/**
 * Normalizes Indic Unicode digits into ASCII digits so numeric preservation
 * checks across translations compare numbers accurately.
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
 * Detailed script-based language detection supporting major Indian scripts
 * and mixed-language social media claims.
 */
export function analyzeLanguageProfile(text, hintLanguage = null) {
  const raw = String(text || "").trim();
  if (!raw) {
    return {
      detectedLanguage: hintLanguage || "en",
      scriptCounts: {},
      latinRatio: 0,
      dominantIndicRatio: 0,
      isMixedLanguage: false,
      hintMismatch: false,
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
    for (const range of INDIC_SCRIPT_RANGES) {
      if (code >= range.start && code <= range.end) {
        counts[range.code] = (counts[range.code] || 0) + 1;
        letterCount++;
        break;
      }
    }
  }

  const denom = Math.max(1, letterCount);
  let topIndicCode = null;
  let topIndicCount = 0;
  for (const [code, count] of Object.entries(counts)) {
    if (count > topIndicCount) {
      topIndicCount = count;
      topIndicCode = code;
    }
  }

  const dominantIndicRatio = topIndicCount / denom;
  const latinRatio = latinCount / denom;
  const detectedLanguage = topIndicCode && dominantIndicRatio >= 0.15 ? topIndicCode : "en";
  const isMixedLanguage = Boolean(topIndicCode && dominantIndicRatio >= 0.10 && latinRatio >= 0.15);
  const normalizedHint = hintLanguage ? String(hintLanguage).toLowerCase().trim() : null;
  const hintMismatch = Boolean(
    normalizedHint &&
      normalizedHint !== detectedLanguage &&
      !(normalizedHint === "mr" && detectedLanguage === "hi") // Marathi shares Devanagari
  );

  return {
    detectedLanguage,
    scriptCounts: counts,
    latinRatio: Math.round(latinRatio * 100) / 100,
    dominantIndicRatio: Math.round(dominantIndicRatio * 100) / 100,
    isMixedLanguage,
    hintMismatch,
  };
}

/**
 * Detects language using Unicode script block analysis (backward-compatible helper).
 */
export function detectLanguage(text) {
  return analyzeLanguageProfile(text).detectedLanguage;
}

const translationSchema = z.object({
  englishTranslation: z.string().min(3),
  detectedLanguage: z.string().min(2),
  preservedNumbers: z.array(z.string()).default([]).optional(),
  hasNegation: z.boolean().optional(),
});

/**
 * Verifies translation did not drop numbers, return placeholder tags, or erase negation.
 */
export function validateTranslationFidelity(originalText, translatedText) {
  const cleanOriginal = normalizeNumeralsToAscii(originalText);
  const cleanTranslated = String(translatedText || "").trim();

  if (!cleanTranslated || cleanTranslated.length < 4) {
    return { valid: false, reason: "Translated text was empty or truncated." };
  }

  if (/^\[(hindi|punjabi|bengali|tamil|telugu|marathi|urdu|regional) translation\]/i.test(cleanTranslated)) {
    return { valid: false, reason: "Placeholder translation markers are disallowed." };
  }

  const origNumbers = cleanOriginal.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const transNumbers = cleanTranslated.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const missingNumbers = origNumbers.filter((n) => !transNumbers.includes(n));
  if (missingNumbers.length > 0) {
    return {
      valid: false,
      reason: `Translation dropped critical numeric token(s): ${missingNumbers.join(", ")}`,
    };
  }

  // Check negation preservation for common Hindi/Punjabi/English negation cues
  const originalNegated = /(?:नहीं|नाही|मत|बिना|कभी नहीं|ਨਹੀਂ|ਬਿਨਾਂ|कदापि नहीं|not|never|cannot|without)/i.test(
    originalText
  );
  const translatedNegated = /(?:not|never|no\b|cannot|can't|without|prohibited|denied|cancelled|canceled|false|refused|zero|unable|neither|nor)/i.test(
    cleanTranslated
  );
  if (originalNegated && !translatedNegated) {
    return {
      valid: false,
      reason: "Negation detected in source text was not preserved in English translation.",
    };
  }

  return { valid: true, reason: null };
}

function mockTranslation(text, detected) {
  let translated = normalizeNumeralsToAscii(text);

  if (detected === "hi") {
    translated = translated
      .replace(/ईवीएम/g, "EVM")
      .replace(/बैटरी/g, "battery")
      .replace(/वोटर आईडी/g, "Voter ID")
      .replace(/चुनाव आयोग/g, "Election Commission")
      .replace(/मतदाता सूची/g, "voter list")
      .replace(/सोशल मीडिया पर दावा किया जा रहा है कि/g, "It is being claimed on social media that")
      .replace(/में पहले से वोट सेट किए गए हैं/g, "have been pre-set with votes")
      .replace(/निष्पक्ष हैं/g, "are fair and untampered")
      .replace(/नहीं/g, "not");
  }

  if (detected === "pa") {
    translated = translated
      .replace(/ਈਵੀਐਮ/g, "EVM")
      .replace(/ਬੈਟਰੀ/g, "battery")
      .replace(/ਵੋਟਰ ਕਾਰਡ/g, "Voter ID Card")
      .replace(/ਚੋਣ ਕਮਿਸ਼ਨ/g, "Election Commission")
      .replace(/ਵੋਟਰ ਸੂਚੀ/g, "electoral roll")
      .replace(/ਆਧਾਰ ਕਾਰਡ/g, "Aadhaar card")
      .replace(/ਦਾਅਵਾ ਕੀਤਾ ਜਾ ਰਿਹਾ ਹੈ ਕਿ/g, "It is claimed that")
      .replace(/ਨਹੀਂ/g, "not");
  }

  // If mock heuristic did not transform Indic text, return untranslated but mark clearly ONLY in mock mode
  const stillSame = translated === normalizeNumeralsToAscii(text);
  return {
    englishTranslation: stillSame ? text : translated,
    detectedLanguage: detected,
    mockUntranslated: stillSame,
  };
}

/**
 * Translates non-English election claims into English while preserving original text.
 * CRITICAL V2 FIX:
 * - Never falls back to fabricated/mock placeholder translations in live mode.
 * - Retries under bounded attempts (max 2) and validates preservation of numbers & negation.
 * - On live failure, sets requiresTranslationReview=true & translated=false so downstream
 *   stages can attempt original-language evidence search or return UNVERIFIED/NEEDS_REVIEW.
 */
export async function normalizeToEnglish(text, hintLanguage, options = {}) {
  const profile = analyzeLanguageProfile(text, hintLanguage);
  const detected =
    hintLanguage &&
    hintLanguage !== "en" &&
    (profile.detectedLanguage === "en" || hintLanguage === "mr")
      ? hintLanguage
      : profile.detectedLanguage;

  if (detected === "en" && !profile.isMixedLanguage) {
    return {
      originalText: text,
      detectedLanguage: "en",
      hintLanguage: hintLanguage || "en",
      hintMismatch: profile.hintMismatch,
      isMixedLanguage: false,
      englishText: text,
      translated: false,
      translationStatus: "NOT_NEEDED",
      translationError: null,
      requiresTranslationReview: false,
      originalLanguageSearchRecommended: false,
    };
  }

  if (isMockModeAllowed() && !options.forceLive) {
    const mocked = mockTranslation(text, detected);
    return {
      originalText: text,
      detectedLanguage: detected,
      hintLanguage: hintLanguage || detected,
      hintMismatch: profile.hintMismatch,
      isMixedLanguage: profile.isMixedLanguage,
      englishText: mocked.englishTranslation,
      translated: !mocked.mockUntranslated,
      translationStatus: mocked.mockUntranslated ? "MOCK_PASSTHROUGH" : "MOCK_TRANSLATED",
      translationError: null,
      requiresTranslationReview: false,
      originalLanguageSearchRecommended: mocked.mockUntranslated,
    };
  }

  const maxAttempts = Number.isInteger(options.maxAttempts) ? Math.min(3, Math.max(1, options.maxAttempts)) : 2;
  let lastError = null;
  const translateFn = options.translator || generateStructuredCompletion;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await translateFn({
        prompt: `Translate the following ${detected} (mixed-script=${profile.isMixedLanguage}) election-related statement accurately into English for fact-checking.\nSTRICT REQUIREMENTS:\n- Preserve ALL numbers, percentages, dates, years, locations, political parties, candidate names, and institutions (ECI, EVM, VVPAT, Aadhaar, PIB).\n- Preserve ALL negation ("not", "never", "without", "cannot"), conditional framing ("allegedly", "if", "might"), and attribution accurately.\n- Do NOT summarize, embellish, or omit facts.\n\nOriginal text:\n"${text}"`,
        systemPrompt:
          "You are an official election multilingual translator. Output strictly valid JSON with { englishTranslation, detectedLanguage, preservedNumbers, hasNegation }.",
        schema: translationSchema,
        promptVersion: "translation.v2",
      });

      const candidateEnglish = result?.data?.englishTranslation?.trim() || "";
      const fidelity = validateTranslationFidelity(text, candidateEnglish);
      if (!fidelity.valid) {
        lastError = fidelity.reason;
        continue;
      }

      return {
        originalText: text,
        detectedLanguage: result?.data?.detectedLanguage || detected,
        hintLanguage: hintLanguage || detected,
        hintMismatch: profile.hintMismatch,
        isMixedLanguage: profile.isMixedLanguage,
        englishText: candidateEnglish,
        translated: true,
        translationStatus: "TRANSLATED",
        translationError: null,
        requiresTranslationReview: profile.hintMismatch,
        originalLanguageSearchRecommended: false,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    originalText: text,
    detectedLanguage: detected,
    hintLanguage: hintLanguage || detected,
    hintMismatch: profile.hintMismatch,
    isMixedLanguage: profile.isMixedLanguage,
    englishText: text, // Keep exact original text; NEVER synthesize placeholder string
    translated: false,
    translationStatus: "FAILED_ORIGINAL_ONLY",
    translationError: lastError || "Live translation unavailable.",
    requiresTranslationReview: true,
    originalLanguageSearchRecommended: true,
  };
}
