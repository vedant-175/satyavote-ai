import { z } from "zod";
import { isMockModeAllowed } from "../security/env";

/**
 * Normalizes and cleans raw LLM response text that may contain markdown JSON code blocks.
 */
function cleanJsonMarkdown(raw) {
  let cleaned = (raw || "").trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith("```")) {
    cleaned = cleaned.slice(0, -3);
  }
  return cleaned.trim();
}

/**
 * Calls Google Gemini REST API for structured JSON generation.
 */
async function callGemini(
  apiKey,
  systemPrompt,
  userPrompt,
  model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest"
) {
  const contents = [
    ...(systemPrompt
      ? [
          {
            role: "user",
            parts: [{ text: `SYSTEM INSTRUCTIONS:\n${systemPrompt}` }],
          },
          {
            role: "model",
            parts: [{ text: "Understood. I will strictly output valid JSON complying with your instructions." }],
          },
        ]
      : []),
    {
      role: "user",
      parts: [{ text: userPrompt }],
    },
  ];

  const modelsToTry = Array.from(new Set([model, "gemini-flash-lite-latest", "gemini-2.5-flash"]));
  let lastError = null;

  for (const candidateModel of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${candidateModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000); // 20s timeout

    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        lastError = new Error(`Gemini API error (${res.status} on ${candidateModel}): ${errText}`);
        if (res.status === 503 || res.status === 404 || res.status === 429) {
          continue; // Try fallback model on transient capacity spike or deprecated model
        }
        throw lastError;
      }

      const data = await res.json();
      const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!candidateText) {
        throw new Error(`Gemini (${candidateModel}) returned empty candidate response.`);
      }

      return candidateText;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error("Gemini API request failed.");
}

/**
 * Calls Anthropic Claude REST API for structured JSON generation.
 */
async function callClaude(
  apiKey,
  systemPrompt,
  userPrompt,
  model = "claude-3-haiku-20240307"
) {
  const url = "https://api.anthropic.com/v1/messages";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.1,
        system: systemPrompt || "You are an expert fact-checking AI. Always reply in strictly valid JSON.",
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Claude API error (${res.status}): ${errText}`);
    }

    const data = await res.json();
    const candidateText = data?.content?.[0]?.text;
    if (!candidateText) {
      throw new Error("Claude returned empty response.");
    }

    return candidateText;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Unified AI completion function with Zod validation, retry-once logic,
 * and seamless mock fallback support.
 */
export async function generateStructuredCompletion(options) {
  const { prompt, systemPrompt, schema, promptVersion = "v1", fallbackMock } = options;

  const provider = (process.env.AI_PROVIDER || "gemini").toLowerCase();
  const mockAllowed = isMockModeAllowed();
  const geminiKey = process.env.GEMINI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;

  const hasValidKey =
    (provider === "gemini" && !!geminiKey) ||
    (provider === "claude" && !!anthropicKey);

  // Only use mock fallback when explicitly running in mock/offline mode (never in production)
  if (mockAllowed) {
    if (fallbackMock) {
      const mockData = fallbackMock();
      const parsed = schema.parse(mockData);
      return {
        data: parsed,
        promptVersion,
        provider: "mock-provider",
        model: "mock-deterministic-v1",
      };
    }
    throw new Error(`USE_MOCKS=true is set, but no fallbackMock was supplied for '${promptVersion}'.`);
  }

  if (!hasValidKey) {
    throw new Error(
      `Missing API key for configured AI provider '${provider}'. Set GEMINI_API_KEY or ANTHROPIC_API_KEY (or set USE_MOCKS=true for offline demo mode).`
    );
  }

  const model = provider === "claude"
    ? (process.env.ANTHROPIC_MODEL || "claude-3-haiku-20240307")
    : (process.env.GEMINI_MODEL || "gemini-flash-lite-latest");

  // Attempt 1: Call Provider (never silently substitute mocks on failure in live mode)
  let rawResponse;
  try {
    if (provider === "claude" && anthropicKey) {
      rawResponse = await callClaude(anthropicKey, systemPrompt, prompt, model);
    } else if (geminiKey) {
      rawResponse = await callGemini(geminiKey, systemPrompt, prompt, model);
    } else {
      throw new Error(`Unsupported provider '${provider}'.`);
    }
  } catch (err) {
    console.error(`[AI Provider] Primary API call failed in live mode:`, err);
    throw err;
  }

  // Parse Attempt 1
  let parsedJson;
  try {
    parsedJson = JSON.parse(cleanJsonMarkdown(rawResponse));
  } catch {
    parsedJson = null;
  }

  let validation = schema.safeParse(parsedJson);

  // Attempt 2 (Retry Once if Zod validation failed)
  if (!validation.success) {
    console.warn(
      `[AI Provider] Output validation failed on first attempt. Retrying once with error feedback...`
    );
    const retryPrompt = `${prompt}\n\nIMPORTANT: Your previous output failed JSON validation: ${validation.error.message}. Return ONLY strictly compliant JSON matching the requested schema.`;

    try {
      if (provider === "claude" && anthropicKey) {
        rawResponse = await callClaude(anthropicKey, systemPrompt, retryPrompt, model);
      } else if (geminiKey) {
        rawResponse = await callGemini(geminiKey, systemPrompt, retryPrompt, model);
      }
      parsedJson = JSON.parse(cleanJsonMarkdown(rawResponse));
      validation = schema.safeParse(parsedJson);
    } catch (retryErr) {
      console.error(`[AI Provider] Retry call failed:`, retryErr);
    }

    if (!validation.success) {
      throw new Error(`LLM output validation failed after retry: ${validation.error.message}`);
    }
  }

  return {
    data: validation.data,
    promptVersion,
    provider,
    model,
  };
}

export const NEURAL_EMBEDDING_MODEL = "gemini-embedding-001";
export const MOCK_EMBEDDING_MODEL = "lexical-hash-v1";
export const EMBEDDING_DIMENSIONS = 128;

/**
 * Returns true when genuine multilingual neural embeddings (gemini-embedding-001) are active.
 */
export function isSemanticEmbeddingEnabled() {
  return process.env.USE_MOCKS !== "true" && !!process.env.GEMINI_API_KEY;
}

/**
 * Deterministic lexical token + trigram hash vector used ONLY in offline/mock test mode.
 * Not a semantic embedding; only captures surface lexical overlap.
 */
export function generateLexicalHashVector(text) {
  const DIMENSIONS = 128;
  const vector = new Array(DIMENSIONS).fill(0);

  if (!text || text.trim().length === 0) {
    return vector;
  }

  const clean = text.toLowerCase().trim();
  const words = clean.split(/\s+/);

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let hash = 0;
    for (let j = 0; j < word.length; j++) {
      hash = (hash << 5) - hash + word.charCodeAt(j);
      hash |= 0;
    }
    const idx = Math.abs(hash) % DIMENSIONS;
    vector[idx] += 1.0;
  }

  for (let i = 0; i < clean.length - 2; i++) {
    const trigram = clean.slice(i, i + 3);
    let hash = 0;
    for (let j = 0; j < 3; j++) {
      hash = (hash * 31 + trigram.charCodeAt(j)) | 0;
    }
    const idx = Math.abs(hash) % DIMENSIONS;
    vector[idx] += 0.5;
  }

  let norm = 0;
  for (let i = 0; i < DIMENSIONS; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < DIMENSIONS; i++) {
      vector[i] = Number((vector[i] / norm).toFixed(6));
    }
  }

  return vector;
}

/**
 * Generates an embedding with strict model identity metadata.
 * NEVER falls back silently to lexical hashing in live production mode when the configured provider fails.
 */
export async function generateEmbeddingWithMetadata(text) {
  if (!text || text.trim().length === 0) {
    return {
      vector: [],
      model: null,
      dimensions: 0,
      available: false,
      reason: "Empty input text.",
    };
  }

  if (isMockModeAllowed()) {
    return {
      vector: generateLexicalHashVector(text),
      model: MOCK_EMBEDDING_MODEL,
      dimensions: EMBEDDING_DIMENSIONS,
      available: true,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) {
    return {
      vector: [],
      model: null,
      dimensions: 0,
      available: false,
      reason: "GEMINI_API_KEY missing in live mode; semantic embedding disabled.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${NEURAL_EMBEDDING_MODEL}:embedContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: `models/${NEURAL_EMBEDDING_MODEL}`,
        content: { parts: [{ text: text.slice(0, 4000) }] },
        taskType: "SEMANTIC_SIMILARITY",
        outputDimensionality: EMBEDDING_DIMENSIONS,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini embedding error (${res.status}): ${errText}`);
    }

    const data = await res.json();
    const values = data?.embedding?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`Gemini embedding returned unexpected dimensions (${values?.length || 0}).`);
    }

    return {
      vector: values.map((v) => Number(v.toFixed(6))),
      model: NEURAL_EMBEDDING_MODEL,
      dimensions: values.length,
      available: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates a 128-dimensional embedding vector. Throws in live mode on provider failure rather than returning lexical hashes.
 */
export async function generateEmbedding(text) {
  const result = await generateEmbeddingWithMetadata(text);
  if (!result.available) {
    if (!text || text.trim().length === 0) return new Array(EMBEDDING_DIMENSIONS).fill(0);
    throw new Error(result.reason || "Embedding provider unavailable in live mode.");
  }
  return result.vector;
}

/**
 * Computes cosine similarity between two embedding vectors (0 to 1).
 */
export function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length || vecA.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dotProduct / denom));
}
