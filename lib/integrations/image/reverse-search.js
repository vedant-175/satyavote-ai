/**
 * Heuristic fallback for testing election image debunks (e.g. recycled 2019 booth photos).
 */
function generateMockReverseSearchResult(claimedEventYear, sampleStr) {
  const isRecycledSample = sampleStr.includes("recycled") || sampleStr.includes("2019") || sampleStr.includes("old");

  if (isRecycledSample) {
    return {
      earliestAppearanceDate: "2019-04-18",
      earliestUrl: "https://archive.example.org/news/2019/lok-sabha-phase-2-voting-photo.html",
      totalMatches: 8,
      isRecycledMedia: true,
      notes: "Recycled Media: Image first appeared online during the 2019 General Elections, but is currently circulating with claims about the 2024 election.",
      matches: [
        {
          url: "https://archive.example.org/news/2019/lok-sabha-phase-2-voting-photo.html",
          title: "Lok Sabha Elections 2019: Polling agents at polling station #44",
          domain: "archive.example.org",
          publishDate: "2019-04-18",
          contextSnippet: "Voters queuing during Phase 2 of 2019 Lok Sabha elections in Uttar Pradesh.",
        },
        {
          url: "https://factcheck.example.com/2022/recycled-booth-image-debunk",
          title: "Old 2019 election picture falsely linked to subsequent assembly polls",
          domain: "factcheck.example.com",
          publishDate: "2022-03-10",
          contextSnippet: "Fact check debunking previous recirculation of the same photograph.",
        },
      ],
    };
  }

  return {
    earliestAppearanceDate: "2024-03-20",
    earliestUrl: "https://news.example.com/elections/voter-awareness-campaign-poster",
    totalMatches: 3,
    isRecycledMedia: false,
    notes: "No conflicting historical occurrences found before the current election cycle.",
    matches: [
      {
        url: "https://news.example.com/elections/voter-awareness-campaign-poster",
        title: "Social media distribution of election voter slip notices",
        domain: "news.example.com",
        publishDate: "2024-03-20",
        contextSnippet: "Graphic poster circulating across WhatsApp groups in Punjab and Delhi.",
      },
    ],
  };
}

import { isMockModeAllowed } from "../../security/env";

/**
 * Searches for historical web occurrences of an image via reverse search abstraction.
 */
export async function searchReverseImage(
  imageBufferOrBase64,
  claimedEventYear = new Date().getFullYear()
) {
  const apiKey = process.env.REVERSE_IMAGE_API_KEY;

  let bufferStr = "";
  if (typeof imageBufferOrBase64 === "string") {
    const raw = imageBufferOrBase64.replace(/^data:image\/[a-z]+;base64,/, "");
    try {
      bufferStr = Buffer.from(raw, "base64").toString("utf-8", 0, 500);
    } catch {
      bufferStr = imageBufferOrBase64.slice(0, 500);
    }
  } else if (Buffer.isBuffer(imageBufferOrBase64)) {
    bufferStr = imageBufferOrBase64.toString("utf-8", 0, Math.min(500, imageBufferOrBase64.length));
  }

  if (isMockModeAllowed()) {
    return generateMockReverseSearchResult(claimedEventYear, bufferStr);
  }

  if (!apiKey) {
    return {
      earliestAppearanceDate: null,
      earliestUrl: null,
      totalMatches: 0,
      matches: [],
      isRecycledMedia: false,
      notes: "Reverse image search unavailable: REVERSE_IMAGE_API_KEY is not configured.",
    };
  }

  const isPublicUrl = typeof imageBufferOrBase64 === "string" && !imageBufferOrBase64.startsWith("data:");
  if (!isPublicUrl) {
    return {
      earliestAppearanceDate: null,
      earliestUrl: null,
      totalMatches: 0,
      matches: [],
      isRecycledMedia: false,
      notes: "Reverse image search skipped: direct binary/data-URI uploads require public URL hosting for external visual lookup.",
    };
  }

  try {
    const res = await fetch("https://serpapi.com/search?engine=google_lens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        url: imageBufferOrBase64,
      }),
    });

    if (!res.ok) {
      return {
        earliestAppearanceDate: null,
        earliestUrl: null,
        totalMatches: 0,
        matches: [],
        isRecycledMedia: false,
        notes: `Reverse image search failed (HTTP ${res.status}). Manual visual check recommended.`,
      };
    }

    const data = await res.json();
    const visualMatches = data.visual_matches || [];

    const matches = visualMatches.slice(0, 5).map((m) => ({
      url: m.link,
      title: m.title || "Visual Match Page",
      domain: m.source || new URL(m.link).hostname,
      publishDate: m.date || null,
      contextSnippet: m.snippet || null,
    }));

    const earliestDate = matches.find((m) => m.publishDate)?.publishDate || null;
    const isRecycled = earliestDate ? new Date(earliestDate).getFullYear() < claimedEventYear : false;

    return {
      earliestAppearanceDate: earliestDate,
      earliestUrl: matches[0]?.url || null,
      totalMatches: visualMatches.length,
      matches,
      isRecycledMedia: isRecycled,
      notes: isRecycled
        ? `Recycled Media: This visual asset was indexed prior to the ${claimedEventYear} election cycle.`
        : "Visual reverse search returned matches consistent with current events.",
    };
  } catch (err) {
    console.warn("[Reverse Search] Network error in live mode:", err);
    return {
      earliestAppearanceDate: null,
      earliestUrl: null,
      totalMatches: 0,
      matches: [],
      isRecycledMedia: false,
      notes: "Reverse image search network timeout or error. Manual verification required.",
    };
  }
}
