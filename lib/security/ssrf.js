import dns from "dns/promises";
import net from "net";
import http from "http";
import https from "https";

const DEFAULT_DNS_TIMEOUT_MS = 3000;

/**
 * Checks if an IPv4 address is within private, loopback, CGNAT, or reserved IP blocks.
 */
export function isPrivateOrReservedIpv4(ip) {
  const parts = String(ip).split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }

  const [a, b, c] = parts;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 Loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-local / Metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // Multicast & Reserved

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
  const zoneIdx = ip.indexOf("%");
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }

  if (!ip) return true;

  if (ip === "::" || ip === "::1" || ip === "0:0:0:0:0:0:0:1" || ip === "0:0:0:0:0:0:0:0") {
    return true;
  }

  // IPv4-mapped IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      const low = parseInt(hexMatch[2], 16);
      const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
      return isPrivateOrReservedIpv4(ipv4);
    }
    return true;
  }

  // NAT64 well-known prefix (64:ff9b::/96)
  if (ip.startsWith("64:ff9b:")) return true;
  // Unique local addresses (fc00::/7)
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  // Link-local unicast (fe80::/10)
  if (/^fe[89ab][0-9a-f]?:/.test(ip)) return true;
  // Multicast (ff00::/8)
  if (ip.startsWith("ff")) return true;
  // Documentation prefix (2001:db8::/32)
  if (ip.startsWith("2001:db8:")) return true;

  return false;
}

export function isUnsafeIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]);
}

/**
 * Validates a target URL against SSRF attacks and returns pinned IP resolution metadata.
 */
export async function validateUrlForSsrf(rawUrl, options = {}) {
  const { dnsTimeoutMs = DEFAULT_DNS_TIMEOUT_MS } = options;

  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return { valid: false, reason: "Invalid URL syntax." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Disallowed protocol '${parsed.protocol}'. Only http and https are permitted.`,
    };
  }

  // Reject embedded URL credentials (e.g., https://user:pass@host/)
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "URLs containing embedded credentials are rejected for security.",
    };
  }

  // Restrict to standard web ports only
  if (parsed.port && !["80", "443"].includes(parsed.port)) {
    return {
      valid: false,
      reason: `Non-standard port ':${parsed.port}' is blocked by SSRF policy.`,
    };
  }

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

  const literalFamily = net.isIP(hostname);
  if (literalFamily !== 0) {
    if (isUnsafeIp(hostname)) {
      return {
        valid: false,
        reason: `Literal IP (${hostname}) belongs to a private, loopback, or reserved range.`,
        resolvedIp: hostname,
      };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname,
      resolvedIp: hostname,
      resolvedFamily: literalFamily,
    };
  }

  if (
    process.env.USE_MOCKS === "true" &&
    (hostname === "example.com" || hostname.endsWith(".example.com") || hostname.endsWith(".example.org"))
  ) {
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname,
      resolvedIp: "93.184.216.34",
      resolvedFamily: 4,
    };
  }

  try {
    const lookupFn = options.dnsLookup || ((h) => dns.lookup(h, { all: true }));
    const lookup = await withTimeout(lookupFn(hostname), dnsTimeoutMs, "DNS resolution");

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

    // Prefer IPv4 first for broad compatibility, else first validated IP
    const preferred = lookup.find((e) => e.family === 4) || lookup[0];

    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname,
      resolvedIp: preferred.address,
      resolvedFamily: preferred.family || net.isIP(preferred.address),
    };
  } catch (err) {
    if (process.env.USE_MOCKS === "true") {
      return {
        valid: true,
        normalizedUrl: parsed.toString(),
        hostname,
        resolvedIp: null,
        resolvedFamily: 4,
      };
    }
    return {
      valid: false,
      reason: `Failed to resolve domain '${hostname}': ${err?.message || "DNS error"}`,
    };
  }
}

const DEFAULT_ALLOWED_CONTENT_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "text/plain",
  "application/xml",
  "text/xml",
  "application/json",
];

/**
 * Performs a single HTTP/HTTPS request pinned strictly to the already-validated IP address
 * (mitigating TOCTOU DNS rebinding) and streams up to `maxBytes`.
 */
function executePinnedHttpRequest(targetUrl, validation, opts) {
  const { timeoutMs, maxBytes, headers, allowedContentTypes } = opts;
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === "https:";
  const transport = isHttps ? https : http;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishError = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const reqOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: "GET",
      headers: {
        Host: parsed.host,
        "User-Agent": "SatyaVoteAI/1.0 (+https://satyavote-ai.vercel.app)",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        "Accept-Encoding": "identity",
        ...(headers || {}),
      },
      timeout: timeoutMs,
      ...(isHttps ? { servername: validation.hostname } : {}),
      // Pin socket DNS resolution strictly to the previously validated IP
      lookup: validation.resolvedIp
        ? (_host, optionsArg, callbackArg) => {
            const cb = typeof optionsArg === "function" ? optionsArg : callbackArg;
            const family = validation.resolvedFamily || 4;
            if (optionsArg && typeof optionsArg === "object" && optionsArg.all) {
              cb(null, [{ address: validation.resolvedIp, family }]);
            } else {
              cb(null, validation.resolvedIp, family);
            }
          }
        : undefined,
    };

    const req = transport.request(reqOptions, (res) => {
      const status = res.statusCode || 500;

      // Redirect response: consume nothing, pass Location upward
      if (status >= 300 && status < 400) {
        res.destroy();
        if (!settled) {
          settled = true;
          resolve({
            isRedirect: true,
            status,
            location: res.headers.location || null,
          });
        }
        return;
      }

      if (status < 200 || status >= 300) {
        res.destroy();
        finishError(new Error(`HTTP Error ${status}: ${res.statusMessage || "Request failed"}`));
        return;
      }

      const contentType = String(res.headers["content-type"] || "text/plain").toLowerCase();
      const isAllowed = allowedContentTypes.some((allowed) => contentType.includes(allowed));
      if (!isAllowed) {
        res.destroy();
        finishError(new Error(`Unsupported content-type '${contentType}' for extraction.`));
        return;
      }

      const declaredLength = parseInt(String(res.headers["content-length"] || "0"), 10);
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        res.destroy();
        finishError(new Error(`Response size (${declaredLength} bytes) exceeds ${maxBytes} byte limit.`));
        return;
      }

      const chunks = [];
      let totalBytes = 0;
      let truncated = false;

      res.on("data", (chunk) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (totalBytes + buf.length > maxBytes) {
          const remaining = maxBytes - totalBytes;
          if (remaining > 0) chunks.push(buf.subarray(0, remaining));
          truncated = true;
          res.destroy();
          const text = Buffer.concat(chunks).toString("utf8");
          settled = true;
          resolve({
            isRedirect: false,
            status,
            contentType,
            finalUrl: targetUrl,
            headers: res.headers,
            text,
            truncated,
          });
          return;
        }
        chunks.push(buf);
        totalBytes += buf.length;
      });

      res.on("end", () => {
        if (settled) return;
        settled = true;
        resolve({
          isRedirect: false,
          status,
          contentType,
          finalUrl: targetUrl,
          headers: res.headers,
          text: Buffer.concat(chunks).toString("utf8"),
          truncated,
        });
      });

      res.on("error", (err) => finishError(err));
    });

    req.on("timeout", () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on("error", (err) => finishError(err));
    req.end();
  });
}

/**
 * SSRF-guarded fetch wrapper:
 * - Validates credentials, port, IPv4/IPv6 blocks, and DNS with timeout
 * - Pins TCP/TLS connection to the validated IP (DNS rebinding mitigation)
 * - Manually checks every redirect hop and blocks redirect loops
 * - Enforces Content-Type allowlists and strict streamed byte caps
 */
export async function safeFetch(url, options = {}) {
  const {
    timeoutMs = 8000,
    dnsTimeoutMs = DEFAULT_DNS_TIMEOUT_MS,
    maxBytes = 3 * 1024 * 1024,
    maxRedirects = 3,
    allowedContentTypes = DEFAULT_ALLOWED_CONTENT_TYPES,
    dnsLookup,
    headers,
    transportImpl,
  } = options;

  let currentUrl = String(url);
  const visitedUrls = new Set();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validation = await validateUrlForSsrf(currentUrl, { dnsTimeoutMs, dnsLookup });
    if (!validation.valid) {
      throw new Error(`SSRF Blocked: ${validation.reason}`);
    }

    const canonical = validation.normalizedUrl || currentUrl;
    if (visitedUrls.has(canonical)) {
      throw new Error("Redirect loop detected and blocked by SSRF guard.");
    }
    visitedUrls.add(canonical);

    const executor = transportImpl || executePinnedHttpRequest;
    const outcome = await executor(canonical, validation, {
      timeoutMs,
      maxBytes,
      headers,
      allowedContentTypes,
    });

    if (outcome.isRedirect) {
      if (!outcome.location) {
        throw new Error(`HTTP ${outcome.status} redirect missing Location header.`);
      }
      if (hop === maxRedirects) {
        throw new Error(`Too many redirects (exceeded ${maxRedirects} hops).`);
      }
      currentUrl = new URL(outcome.location, canonical).toString();
      continue;
    }

    return {
      text: outcome.text,
      contentType: outcome.contentType,
      status: outcome.status,
      finalUrl: outcome.finalUrl || canonical,
      resolvedHostname: validation.hostname,
      resolvedIp: validation.resolvedIp,
      truncated: Boolean(outcome.truncated),
      headers: outcome.headers || {},
    };
  }

  throw new Error(`Too many redirects (exceeded ${maxRedirects} hops).`);
}
