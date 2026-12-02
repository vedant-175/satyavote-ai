import net from "net";
import { prisma } from "@/lib/db/prisma";

export const RATE_LIMIT_POLICIES = {
  REGISTER: { limit: 5, windowSeconds: 15 * 60 },
  LOGIN: { limit: 10, windowSeconds: 15 * 60 },
  PASSWORD_RESET: { limit: 5, windowSeconds: 15 * 60 },
  PASSWORD_CHANGE: { limit: 10, windowSeconds: 15 * 60 },
  SUBMISSION: { limit: 15, windowSeconds: 60 },
  UPLOAD: { limit: 10, windowSeconds: 60 },
  PIPELINE: { limit: 6, windowSeconds: 60 },
  PUBLIC_CLAIMS: { limit: 60, windowSeconds: 60 },
  PUBLIC_ANALYTICS: { limit: 60, windowSeconds: 60 },
  REVIEWER: { limit: 60, windowSeconds: 60 },
  ADMIN: { limit: 120, windowSeconds: 60 },
  ADMIN_MUTATION: { limit: 30, windowSeconds: 60 },
  SUPPORT: { limit: 30, windowSeconds: 60 },
};

// Local emergency fallback ONLY if both Redis and Postgres fail
const emergencyLocalStore = new Map();

function normalizeCandidateIp(raw) {
  if (!raw || typeof raw !== "string") return null;
  let candidate = raw.trim();
  if (candidate.startsWith("[") && candidate.endsWith("]")) {
    candidate = candidate.slice(1, -1);
  }
  const zoneIdx = candidate.indexOf("%");
  if (zoneIdx !== -1) candidate = candidate.slice(0, zoneIdx);
  return net.isIP(candidate) !== 0 ? candidate : null;
}

/**
 * Extracts client IP safely, preferring platform-controlled edge headers over raw X-Forwarded-For.
 */
export function getClientIp(req) {
  if (!req?.headers) return "127.0.0.1";

  // Edge headers injected by Vercel / Cloudflare are authoritative
  const vercelIp = normalizeCandidateIp(req.headers.get("x-vercel-forwarded-for")?.split(",")[0]);
  if (vercelIp) return vercelIp;

  const cfIp = normalizeCandidateIp(req.headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = normalizeCandidateIp(req.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => normalizeCandidateIp(s)).filter(Boolean);
    if (parts.length > 0) {
      // Rightmost non-private proxy hop is harder to spoof unless TRUST_PROXY_FIRST_IP=true
      if (process.env.TRUST_PROXY_FIRST_IP === "true" || process.env.NODE_ENV !== "production") {
        return parts[0];
      }
      return parts[parts.length - 1];
    }
  }

  return "127.0.0.1";
}

/**
 * Shared Redis/Upstash fixed-window atomic counter when configured.
 */
async function checkUpstashRateLimit(key, limit, windowSeconds) {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!baseUrl || !token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const res = await fetch(`${baseUrl}/pipeline`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["PEXPIRE", key, windowSeconds * 1000, "NX"],
        ["PTTL", key],
      ]),
    });

    if (!res.ok) {
      throw new Error(`Upstash HTTP ${res.status}`);
    }

    const results = await res.json();
    const count = Number(results?.[0]?.result ?? 1);
    const pttl = Math.max(1000, Number(results?.[2]?.result ?? windowSeconds * 1000));
    const resetAt = Date.now() + pttl;

    return {
      backend: "UPSTASH_REDIS",
      success: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared PostgreSQL fixed-window atomic rate limiter via Supabase database.
 * Works across all Vercel serverless instances with zero extra infrastructure.
 */
async function checkPostgresRateLimit(key, limit, windowSeconds) {
  const rows = await prisma.$queryRaw`
    INSERT INTO "RateLimitBucket" ("key", "count", "windowStart", "expiresAt")
    VALUES (${key}, 1, NOW(), NOW() + (${windowSeconds} * INTERVAL '1 second'))
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN 1
        ELSE "RateLimitBucket"."count" + 1
      END,
      "windowStart" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN NOW()
        ELSE "RateLimitBucket"."windowStart"
      END,
      "expiresAt" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN NOW() + (${windowSeconds} * INTERVAL '1 second')
        ELSE "RateLimitBucket"."expiresAt"
      END
    RETURNING "count", "expiresAt";
  `;

  const row = rows?.[0];
  const count = Number(row?.count ?? 1);
  const resetAt = row?.expiresAt ? new Date(row.expiresAt).getTime() : Date.now() + windowSeconds * 1000;

  return {
    backend: "POSTGRES",
    success: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt,
  };
}

/**
 * Distributed rate limiter:
 * 1. Uses Upstash Redis if UPSTASH_REDIS_REST_URL + TOKEN are configured.
 * 2. Otherwise uses atomic Supabase PostgreSQL row locking via RateLimitBucket.
 * 3. Uses local memory only as last-resort circuit breaker during tests/local outage.
 */
export async function checkRateLimit(
  identifier,
  options = { limit: 10, windowSeconds: 60 }
) {
  const { limit = 10, windowSeconds = 60 } = options;
  const key = `rl:${identifier}`;

  // Allow fast isolated test counters when testing in-process without DB contention if explicitly requested
  if (process.env.FORCE_INMEMORY_RATE_LIMIT === "true") {
    return checkLocalFallback(key, limit, windowSeconds);
  }

  try {
    const upstash = await checkUpstashRateLimit(key, limit, windowSeconds);
    if (upstash) return upstash;
  } catch (err) {
    console.warn("[RateLimit] Upstash error, falling back to PostgreSQL store:", err?.message || err);
  }

  try {
    return await checkPostgresRateLimit(key, limit, windowSeconds);
  } catch (dbErr) {
    console.warn("[RateLimit] PostgreSQL limiter failed, using local emergency fallback:", dbErr?.message || dbErr);
    return checkLocalFallback(key, limit, windowSeconds);
  }
}

function checkLocalFallback(key, limit, windowSeconds) {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const existing = emergencyLocalStore.get(key);

  if (!existing || existing.resetAt <= now) {
    const entry = { count: 1, resetAt: now + windowMs };
    emergencyLocalStore.set(key, entry);
    return {
      backend: "LOCAL_FALLBACK",
      success: true,
      limit,
      remaining: limit - 1,
      resetAt: entry.resetAt,
    };
  }

  existing.count += 1;
  return {
    backend: "LOCAL_FALLBACK",
    success: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function buildRateLimitErrorResponse(NextResponse, rateLimit, message) {
  return NextResponse.json(
    {
      error: {
        code: "RATE_LIMITED",
        message: message || "Too many requests. Please wait before trying again.",
      },
    },
    {
      status: 429,
      headers: {
        "Retry-After": Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000)).toString(),
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    }
  );
}
