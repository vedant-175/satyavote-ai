import crypto from "crypto";

/**
 * Computes a deterministic SHA-256 content hash over evidence text and URL
 * to preserve verifiable provenance and detect post-retrieval tampering.
 */
export function computeEvidenceContentHash(item) {
  const payload = [
    (item.url || "").trim(),
    (item.sourceName || "").trim(),
    (item.title || "").trim(),
    (item.snippet || "").trim(),
  ].join("|");

  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Enriches gathered evidence items with SHA-256 provenance metadata.
 */
export function attachEvidenceProvenance(items, retrievalMode = "LIVE") {
  const retrievedAt = new Date().toISOString();
  return (items || []).map((item) => ({
    ...item,
    rawJson: {
      ...(item.rawJson && typeof item.rawJson === "object" ? item.rawJson : {}),
      contentHash: computeEvidenceContentHash(item),
      retrievalMode,
      retrievedAt,
    },
  }));
}
