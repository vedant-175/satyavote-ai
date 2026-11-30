import { isMockModeAllowed } from "../../security/env";
import { detectImageMimeFromMagicBytes } from "../../security/upload";

/**
 * Extracts visible textual content from election campaign posters, infographics, and flyers.
 * Supports both binary Buffer (from private object storage) and legacy data URI inputs.
 * Never returns fabricated mock election notices in live mode.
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
        new Set([process.env.GEMINI_MODEL || "gemini-flash-lite-latest", "gemini-3.8-flash"])
      );

      for (const candidateModel of modelsToTry) {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: "Transcribe all visible text exactly as written in this image, poster, or document. Maintain line breaks. Do not hallucinate or add commentary. If there is no text, reply with NO_TEXT.",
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
          const extracted = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (extracted && extracted !== "NO_TEXT") {
            return {
              text: extracted,
              confidence: 0.95,
              engine: "VISION_LLM",
              lineCount: extracted.split("\n").length,
            };
          }
          if (extracted === "NO_TEXT") {
            return {
              text: userProvidedHint?.trim() || "",
              confidence: 0.9,
              engine: "VISION_LLM",
              lineCount: userProvidedHint ? 1 : 0,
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

  if (userProvidedHint && userProvidedHint.trim().length > 5) {
    return {
      text: userProvidedHint.trim(),
      confidence: 0.75,
      engine: "USER_CONTEXT_ONLY",
      lineCount: userProvidedHint.trim().split("\n").length,
    };
  }

  // Only emit synthetic mock text in explicit test/mock mode
  if (mockAllowed) {
    let text = "Election Commission of India Urgent Notice: All registered electors must bring their physical EPIC card to cast their vote on polling day. No other identification will be accepted.";
    if (sample.toLowerCase().includes("evm") || sample.toLowerCase().includes("battery")) {
      text = "WARNING: 99% Battery in EVM Control Units indicates that machines are pre-loaded with bogus votes for the ruling candidate.";
    } else if (sample.toLowerCase().includes("aadhaar") || sample.toLowerCase().includes("delete")) {
      text = "Voter list names deleted without warning: ECI cancels voter registration for all citizens whose Aadhaar is not linked.";
    }

    return {
      text,
      confidence: 0.85,
      engine: "MOCK_OCR",
      lineCount: 1,
    };
  }

  return {
    text: "",
    confidence: 0.0,
    engine: "OCR_UNAVAILABLE",
    lineCount: 0,
  };
}
