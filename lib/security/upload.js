import { validateUrlForSsrf } from "@/lib/security/ssrf";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Inspects binary magic bytes to identify genuine image formats.
 * Rejects SVG, HTML, scripts, executables, and spoofed MIME types.
 */
export function detectImageMimeFromMagicBytes(buffer) {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Validates an uploaded binary Buffer (e.g. from multipart/form-data).
 */
export function validateImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, reason: "Image payload is empty." };
  }

  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      reason: `Image size (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB) exceeds 5 MB limit.`,
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    return {
      valid: false,
      reason: "Unsupported or invalid image file signature. Only genuine JPG, PNG, and WEBP images are allowed.",
    };
  }

  return {
    valid: true,
    mimeType: detectedMime,
    byteLength: buffer.byteLength,
  };
}

/**
 * Validates either a base64 Data URI or an external http(s) imageUrl.
 */
export async function validateImagePayload(imageUrl) {
  if (!imageUrl || typeof imageUrl !== "string") {
    return { valid: false, reason: "Missing image payload." };
  }

  const trimmed = imageUrl.trim();

  // Case 1: Base64 Data URI
  if (trimmed.startsWith("data:")) {
    const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return {
        valid: false,
        reason: "Invalid image data URI. Only base64-encoded JPG, PNG, or WEBP images are permitted.",
      };
    }

    const declaredMime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
    const base64Body = match[2].replace(/\s+/g, "");

    // Quick pre-decode length check (~1.37x overhead for base64)
    if (base64Body.length > Math.ceil(MAX_IMAGE_BYTES * 1.4)) {
      return {
        valid: false,
        reason: "Encoded image payload exceeds 5 MB maximum limit.",
      };
    }

    const buffer = Buffer.from(base64Body, "base64");
    const bufferCheck = validateImageBuffer(buffer);
    if (!bufferCheck.valid) {
      return bufferCheck;
    }

    if (bufferCheck.mimeType !== declaredMime) {
      return {
        valid: false,
        reason: `Image header mismatch: declared '${declaredMime}' but binary signature is '${bufferCheck.mimeType}'.`,
      };
    }

    return {
      valid: true,
      kind: "DATA_URI",
      mimeType: bufferCheck.mimeType,
      byteLength: bufferCheck.byteLength,
      normalizedValue: `data:${bufferCheck.mimeType};base64,${base64Body}`,
    };
  }

  // Case 2: External URL (must pass SSRF guard)
  const ssrf = await validateUrlForSsrf(trimmed);
  if (!ssrf.valid) {
    return {
      valid: false,
      reason: `Image URL blocked by security policy: ${ssrf.reason}`,
    };
  }

  return {
    valid: true,
    kind: "EXTERNAL_URL",
    normalizedValue: ssrf.normalizedUrl || trimmed,
  };
}
