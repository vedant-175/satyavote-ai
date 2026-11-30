import { isMockModeAllowed } from "../../security/env";
import { detectImageMimeFromMagicBytes } from "../../security/upload";
import { classifyElectionRelevanceDeterministic } from "../../domain/election-scope";

const OFF_TOPIC_IMAGE_FIXTURE_RE =
  /\b(cat|kitten|dog|puppy|pizza|burger|biryani|recipe|cricket|ipl|football|soccer|selfie|sunset|landscape|mountain|beach|invoice|receipt|bitcoin|crypto|iphone|laptop|movie|poster|non-election|unrelated|off-topic)\b/i;

function parseVisionScopeResponse(rawText = "") {
  const cleaned = String(rawText || "").trim();
  const stripped = cleaned
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === "object" && typeof parsed.isElectionRelated === "boolean") {
      return {
        visibleText:
          typeof parsed.visibleText === "string" && parsed.visibleText !== "NO_TEXT"
            ? parsed.visibleText.trim()
            : "",
        visualDescription:
          typeof parsed.visualDescription === "string" ? parsed.visualDescription.trim() : "",
        isElectionRelated: parsed.isElectionRelated,
        scopeReason:
          typeof parsed.scopeReason === "string" && parsed.scopeReason.trim()
            ? parsed.scopeReason.trim()
            : parsed.isElectionRelated
            ? "Image contains election-related text or visual content."
            : "Image is not related to elections or voting.",
      };
    }
  } catch {
    // Legacy plain-text fallback
  }

  return null;
}

/**
 * Extracts visible textual content from uploaded/pasted images AND checks visual/textual
 * election relevance via Vision LLM (or deterministic test heuristics in mock mode).
 */
export async function extractTextFromImage(
  imageBufferOrBase64,
  userProvidedHint,
  options = {}
) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const mockAllowed = isMockModeAllowed();

  let inlineMime = options.mimeType || null;
  let inlineBase64 = null;
  let sample = "";

  if (Buffer.isBuffer(imageBufferOrBase64)) {
    inlineMime = inlineMime || detectImageMimeFromMagicBytes(imageBufferOrBase64) || "image/png";
    inlineBase64 = imageBufferOrBase64.toString("base64");
    sample = imageBufferOrBase64.toString("utf-8", 0, Math.min(1000, imageBufferOrBase64.length));
  } else if (typeof imageBufferOrBase64 === "string") {
    const match = imageBufferOrBase64.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
    if (match) {
      inlineMime = match[1];
      inlineBase64 = match[2];
    }
    const raw = imageBufferOrBase64.replace(/^data:image\/[a-z]+;base64,/, "");
    try {
      sample = Buffer.from(raw, "base64").toString("utf-8", 0, 1000);
    } catch {
      sample = imageBufferOrBase64.slice(0, 1000);
    }
  }

  if (!mockAllowed && geminiKey && inlineBase64 && inlineMime) {
    try {
      const modelsToTry = Array.from(
        new Set([process.env.GEMINI_MODEL || "gemini-flash-lite-latest", "gemini-2.5-flash"])
      );

      for (const candidateModel of modelsToTry) {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              generationConfig: {
                responseMimeType: "application/json",
              },
              contents: [
                {
                  parts: [
                    {
                      text:
                        "Inspect this uploaded image for an election fact-checking platform. Output STRICT JSON with keys:\n" +
                        '- "visibleText": Exact transcription of all visible text in the image (empty string "" if there is no text).\n' +
                        '- "visualDescription": Concise 1-sentence factual description of what the image visually depicts.\n' +
                        '- "isElectionRelated": boolean — true ONLY if the image text or visual subject involves elections, voting, EVMs/VVPATs, voter IDs/rolls, ballot papers, polling booths, ECI/government election notices, political candidates/campaigns/rallies, or election misinformation. Return false for pets, selfies, landscapes, food, sports, generic memes, invoices, product ads, or unrelated topics.\n' +
                        '- "scopeReason": Concise 1-sentence justification for isElectionRelated.',
                    },
                    {
                      inline_data: {
                        mime_type: inlineMime,
                        data: inlineBase64,
                      },
                    },
                  ],
                },
              ],
            }),
          }
        );

        if (response.ok) {
          const json = await response.json();
          const rawOut = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          const parsedVision = parseVisionScopeResponse(rawOut);
          if (parsedVision) {
            const combinedText = parsedVision.visibleText || userProvidedHint?.trim() || "";
            return {
              text: combinedText,
              visibleImageText: parsedVision.visibleText,
              visualDescription: parsedVision.visualDescription,
              visionScope: {
                isElectionRelated: parsedVision.isElectionRelated,
                reason: parsedVision.scopeReason,
                source: "GEMINI_VISION",
              },
              confidence: 0.95,
              engine: "VISION_LLM",
              lineCount: combinedText ? combinedText.split("\n").length : 0,
            };
          }
        } else if (response.status !== 503 && response.status !== 404 && response.status !== 429) {
          break;
        }
      }
    } catch (err) {
      console.warn("[OCR] Vision LLM transcription failed:", err);
    }
  }

  const detSample = classifyElectionRelevanceDeterministic(sample);

  // Only emit synthetic mock text in explicit test/mock mode
  if (mockAllowed) {
    // Check the actual image bytes/payload ONLY — never let userProvidedHint rescue a non-election image!
    if (OFF_TOPIC_IMAGE_FIXTURE_RE.test(sample) && !detSample.isElectionRelated) {
      const offTopicText =
        (sample.match(/[A-Za-z0-9 ,.!?'-]{8,}/g)?.join(" ") || "Unrelated non-election image content").trim();
      return {
        text: offTopicText,
        visibleImageText: offTopicText,
        visualDescription: "Unrelated lifestyle, pet, sports, or commercial visual asset.",
        visionScope: {
          isElectionRelated: false,
          reason: "Image text and visual subject are unrelated to elections, voting, or civic electoral rules.",
          source: "MOCK_VISION",
        },
        confidence: 0.9,
        engine: "MOCK_OCR",
        lineCount: 1,
      };
    }

    if (OFF_TOPIC_IMAGE_FIXTURE_RE.test(userProvidedHint || "") && !detSample.isElectionRelated && !/2019|2024|2026|booth|poster|flyer|graphic/i.test(sample)) {
      return {
        text: userProvidedHint.trim(),
        visibleImageText: "",
        visualDescription: "Image submission without verified election visual subject.",
        visionScope: {
          isElectionRelated: false,
          reason: "Image contains no election-related visual content or text.",
          source: "MOCK_VISION",
        },
        confidence: 0.85,
        engine: "MOCK_OCR",
        lineCount: 1,
      };
    }

    let text =
      "Election Commission of India Urgent Notice: All registered electors must bring their physical EPIC card to cast their vote on polling day. No other identification will be accepted.";
    if (sample.toLowerCase().includes("evm") || sample.toLowerCase().includes("battery")) {
      text =
        "WARNING: 99% Battery in EVM Control Units indicates that machines are pre-loaded with bogus votes for the ruling candidate.";
    } else if (sample.toLowerCase().includes("aadhaar") || sample.toLowerCase().includes("delete")) {
      text =
        "Voter list names deleted without warning: ECI cancels voter registration for all citizens whose Aadhaar is not linked.";
    }

    return {
      text,
      visibleImageText: text,
      visualDescription: "Mock election-related graphic fixture.",
      visionScope: {
        isElectionRelated: true,
        reason: "Election-related mock fixture matched.",
        source: "MOCK_VISION",
      },
      confidence: 0.85,
      engine: "MOCK_OCR",
      lineCount: 1,
    };
  }

  // Live OCR unavailable fallback: NEVER let userProvidedHint establish image election relevance alone
  return {
    text: "",
    visibleImageText: "",
    visualDescription: null,
    visionScope: {
      isElectionRelated: false,
      reason:
        "Image OCR/Vision inspection could not confirm election-related visual content (user hint alone cannot override visual verification).",
      source: "OCR_UNAVAILABLE",
    },
    confidence: 0.0,
    engine: "OCR_UNAVAILABLE",
    lineCount: 0,
  };
}
