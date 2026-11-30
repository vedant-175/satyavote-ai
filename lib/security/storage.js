import crypto from "crypto";
import { isProductionRuntime } from "@/lib/security/env";

const DEFAULT_BUCKET = process.env.STORAGE_BUCKET || "submission-images";

// Ephemeral in-process test store used ONLY when USE_MOCKS=true and real storage isn't configured
const testObjectStore = new Map();

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isObjectStorageConfigured() {
  const url = (process.env.STORAGE_URL || process.env.SUPABASE_URL || "").trim();
  const key = (process.env.STORAGE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return Boolean(url && key);
}

function getStorageConfig() {
  const rawUrl = (process.env.STORAGE_URL || process.env.SUPABASE_URL || "").trim();
  const baseUrl = rawUrl
    .replace(/\/+(rest|storage)\/v1\/?$/i, "")
    .replace(/\/+$/, "");
  const serviceKey = (process.env.STORAGE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { baseUrl, serviceKey, bucket: DEFAULT_BUCKET };
}

export function buildStorageReference(bucket, objectKey) {
  return `storage://${bucket}/${objectKey}`;
}

export function parseStorageReference(ref) {
  if (!ref || typeof ref !== "string" || !ref.startsWith("storage://")) {
    return null;
  }
  const rest = ref.slice("storage://".length);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) return null;
  return {
    bucket: rest.slice(0, slashIdx),
    objectKey: rest.slice(slashIdx + 1),
  };
}

/**
 * Uploads validated image bytes to private object storage (Supabase Storage)
 * with randomized non-guessable keys and never stores raw base64 in PostgreSQL.
 */
export async function uploadPrivateImage({
  buffer,
  mimeType,
  ownerId,
  fetchImpl = fetch,
}) {
  const ext = MIME_TO_EXT[mimeType];
  if (!ext) {
    throw new Error(`Unsupported MIME type '${mimeType}' for object storage.`);
  }

  const safeOwner = (ownerId || "system").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "user";
  const objectKey = `submissions/${safeOwner}/${crypto.randomUUID()}.${ext}`;
  const bucket = DEFAULT_BUCKET;

  if (isObjectStorageConfigured()) {
    const { baseUrl, serviceKey } = getStorageConfig();
    const uploadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectKey}`;

    const res = await fetchImpl(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": mimeType,
        "x-upsert": "false",
      },
      body: buffer,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Object storage upload failed (HTTP ${res.status}): ${detail.slice(0, 150)}`);
    }

    return {
      storageRef: buildStorageReference(bucket, objectKey),
      bucket,
      objectKey,
      mimeType,
      byteLength: buffer.byteLength,
      provider: "SUPABASE_STORAGE",
    };
  }

  if (process.env.USE_MOCKS === "true") {
    const storageRef = buildStorageReference("test-private-bucket", objectKey);
    testObjectStore.set(storageRef, {
      buffer: Buffer.from(buffer),
      mimeType,
      byteLength: buffer.byteLength,
      createdAt: new Date().toISOString(),
    });
    return {
      storageRef,
      bucket: "test-private-bucket",
      objectKey,
      mimeType,
      byteLength: buffer.byteLength,
      provider: "TEST_EPHEMERAL_STORAGE",
    };
  }

  if (isProductionRuntime() || !isObjectStorageConfigured()) {
    throw new Error(
      "STORAGE_NOT_CONFIGURED: Private object storage (STORAGE_URL / STORAGE_KEY) must be configured before accepting binary image uploads."
    );
  }
}

/**
 * Deletes an uploaded object (used for transactional rollback cleanup when DB persistence fails).
 */
export async function deleteStoredImage(storageRef, fetchImpl = fetch) {
  const parsed = parseStorageReference(storageRef);
  if (!parsed) return false;

  if (parsed.bucket === "test-private-bucket") {
    return testObjectStore.delete(storageRef);
  }

  if (!isObjectStorageConfigured()) return false;

  const { baseUrl, serviceKey } = getStorageConfig();
  const deleteUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(parsed.bucket)}`;

  const res = await fetchImpl(deleteUrl, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: [parsed.objectKey] }),
  });

  return res.ok;
}

/**
 * Downloads private image bytes on behalf of an authorized server caller or pipeline worker.
 */
export async function readStoredImageBuffer(storageRef, fetchImpl = fetch) {
  const parsed = parseStorageReference(storageRef);
  if (!parsed) {
    throw new Error("Invalid private storage reference.");
  }

  if (parsed.bucket === "test-private-bucket") {
    const record = testObjectStore.get(storageRef);
    if (!record) {
      throw new Error("Stored image object not found in test store.");
    }
    return { buffer: record.buffer, mimeType: record.mimeType };
  }

  if (!isObjectStorageConfigured()) {
    throw new Error("STORAGE_NOT_CONFIGURED: Cannot read private object without storage credentials.");
  }

  const { baseUrl, serviceKey } = getStorageConfig();
  const downloadUrl = `${baseUrl}/storage/v1/object/${encodeURIComponent(parsed.bucket)}/${parsed.objectKey}`;

  const res = await fetchImpl(downloadUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch stored image object (HTTP ${res.status}).`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "application/octet-stream";
  return { buffer: Buffer.from(arrayBuffer), mimeType };
}

/**
 * Generates a short-lived signed URL ONLY for external pipeline analysis when real object storage is configured.
 * Never exposed publicly on submission responses.
 */
export async function createEphemeralSignedImageUrl(storageRef, expiresInSeconds = 60, fetchImpl = fetch) {
  const parsed = parseStorageReference(storageRef);
  if (!parsed || parsed.bucket === "test-private-bucket" || !isObjectStorageConfigured()) {
    return null;
  }

  const { baseUrl, serviceKey } = getStorageConfig();
  const signUrl = `${baseUrl}/storage/v1/object/sign/${encodeURIComponent(parsed.bucket)}/${parsed.objectKey}`;

  const res = await fetchImpl(signUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });

  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const signedPath = data?.signedURL;
  if (!signedPath) return null;
  return signedPath.startsWith("http") ? signedPath : `${baseUrl}/storage/v1${signedPath}`;
}
