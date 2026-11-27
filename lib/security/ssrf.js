import dns from "dns/promises";
import net from "net";

/**
 * Checks if an IPv4 address is within private, loopback, CGNAT, or reserved IP blocks.
 */
export function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return true;
  }

  const [a, b] = parts;

  if (a === 0) return true; // 0.0.0.0/8 ("This network")
  if (a === 10) return true; // 10.0.0.0/8 (Private RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (Carrier-grade NAT / Tailscale)
  if (a === 127) return true; // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local & Cloud Metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (Private RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (Private RFC 1918)
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (a === 192 && b === 0 && parts[2] === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (Benchmarking)
  if (a >= 224) return true; // Multicast & Reserved (224.0.0.0/4+)

  return false;
}

/**
 * Checks if an IPv6 address is loopback, link-local, unique-local, multicast, or IPv4-mapped private.
 */
export function isPrivateOrReservedIpv6(rawIp) {
  let ip = (rawIp || "").toLowerCase().trim();
  if (ip.startsWith("[") && ip.endsWith("]")) {
    ip = ip.slice(1, -1);
  }
  // Strip IPv6 zone index (e.g. %eth0)
  const zoneIdx = ip.indexOf("%");
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }

  if (!ip) return true;

  // Unspecified & Loopback
  if (ip === "::" || ip === "::1" || ip === "0:0:0:0:0:0:0:1" || ip === "0:0:0:0:0:0:0:0") {
    return true;
  }

  // IPv4-mapped IPv6 in dotted form (e.g. ::ffff:127.0.0.1)
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    // Hex IPv4-mapped form (e.g. ::ffff:7f00:1 or ::ffff:7f00:0001)
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      const low = parseInt(hexMatch[2], 16);
      const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
      return isPrivateOrReservedIpv4(ipv4);
    }
  }

  // Unique local addresses (fc00::/7 -> starts with fc or fd)
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;

  // Link-local unicast (fe80::/10 -> fe8, fe9, fea, feb)
  if (/^fe[89ab][0-9a-f]:/.test(ip)) return true;

  // Multicast (ff00::/8)
  if (ip.startsWith("ff")) return true;

  // Documentation prefix (2001:db8::/32)
  if (ip.startsWith("2001:db8:")) return true;

  return false;
}

/**
 * Validates any IP address string (IPv4 or IPv6).
 */
function isUnsafeIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

/**
 * Validates a target URL against SSRF attacks (IPv4, IPv6, schemes, hostnames, DNS lookup).
 */
export async function validateUrlForSsrf(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: "Invalid URL syntax." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Disallowed protocol '${parsed.protocol}'. Only http and https are permitted.`,
    };
  }

  // Strip IPv6 brackets from URL hostname if present
  let hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    hostname = hostname.slice(1, -1);
  }

  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    return { valid: false, reason: "Localhost and internal hostnames are blocked." };
  }

  // If hostname is a literal IP address, validate it immediately
  if (net.isIP(hostname) !== 0) {
    if (isUnsafeIp(hostname)) {
      return {
        valid: false,
        reason: `Literal IP (${hostname}) belongs to a private, loopback, or reserved range.`,
        resolvedIp: hostname,
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  // Allow simulated testing domain only in explicit mock/test environment
  if (
    process.env.USE_MOCKS === "true" &&
    (hostname === "example.com" || hostname.endsWith(".example.com"))
  ) {
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  try {
    const lookup = await dns.lookup(hostname, { all: true });
    if (!lookup || lookup.length === 0) {
      return { valid: false, reason: `Domain '${hostname}' did not resolve to any IP address.` };
    }

    for (const entry of lookup) {
      if (isUnsafeIp(entry.address)) {
        return {
          valid: false,
          reason: `Resolved IP (${entry.address}) belongs to a private, loopback, or reserved network range.`,
          resolvedIp: entry.address,
        };
      }
    }
  } catch {
    if (process.env.USE_MOCKS === "true") {
      return { valid: true, normalizedUrl: parsed.toString() };
    }
    return { valid: false, reason: `Failed to resolve domain '${hostname}'.` };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

const ALLOWED_CONTENT_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "text/plain",
  "application/xml",
  "text/xml",
  "application/json",
];

/**
 * SSRF-guarded fetch wrapper:
 * - Validates every HTTP redirect hop manually against SSRF rules
 * - Enforces strict timeouts
 * - Validates Content-Type
 * - Streams response body with a strict byte ceiling to prevent OOM DoS
 */
export async function safeFetch(url, options = {}) {
  const { timeoutMs = 8000, maxBytes = 3 * 1024 * 1024, maxRedirects = 3 } = options;

  let currentUrl = url;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response = null;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const validation = await validateUrlForSsrf(currentUrl);
      if (!validation.valid) {
        throw new Error(`SSRF Blocked: ${validation.reason}`);
      }

      response = await fetch(validation.normalizedUrl || currentUrl, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "SatyaVoteAI/1.0 (Election Verification Crawler; +https://electionverify.org)",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      // Handle 3xx Redirects securely
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          throw new Error(`HTTP ${response.status} redirect without Location header.`);
        }
        currentUrl = new URL(location, currentUrl).toString();
        if (hop === maxRedirects) {
          throw new Error(`Too many redirects (exceeded ${maxRedirects} hops).`);
        }
        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      throw new Error(`HTTP Error ${response?.status || 500}: ${response?.statusText || "Request failed"}`);
    }

    const contentType = (response.headers.get("content-type") || "text/plain").toLowerCase();
    const isAllowedType = ALLOWED_CONTENT_TYPES.some((allowed) => contentType.includes(allowed));
    if (!isAllowedType) {
      throw new Error(`Unsupported content-type '${contentType}' for article extraction.`);
    }

    // Stream response with strict byte cap to protect memory
    const reader = response.body?.getReader();
    if (!reader) {
      const fallbackText = await response.text();
      return {
        text: fallbackText.slice(0, maxBytes),
        contentType,
        truncated: fallbackText.length > maxBytes,
      };
    }

    const chunks = [];
    let totalBytes = 0;
    let truncated = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (totalBytes + value.byteLength > maxBytes) {
        const remaining = maxBytes - totalBytes;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
        }
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }

    const decoder = new TextDecoder("utf-8", { fatal: false });
    let text = "";
    for (const chunk of chunks) {
      text += decoder.decode(chunk, { stream: true });
    }
    text += decoder.decode();

    return { text, contentType, truncated };
  } finally {
    clearTimeout(timeoutId);
  }
}
