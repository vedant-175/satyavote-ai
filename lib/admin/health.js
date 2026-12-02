import { prisma } from "@/lib/db/prisma";
import { isProductionRuntime } from "@/lib/security/env";
import { isObjectStorageConfigured } from "@/lib/security/storage";
import pkg from "../../package.json";

async function timedProbe(fn, timeoutMs = 2800) {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await fn(controller.signal);
    return { ...result, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      status: err?.name === "AbortError" ? "TIMEOUT" : "UNREACHABLE",
      detail: err?.name === "AbortError" ? "Probe timed out." : "Connection failed.",
      latencyMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Performs safe, read-only health & connectivity checks without exposing credentials or secrets.
 * Distinguishes configuration presence from live connectivity checks.
 */
export async function getAdminSystemHealth() {
  const mockMode = process.env.USE_MOCKS === "true";

  const dbCheck = await timedProbe(async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, status: "CONNECTED", detail: "PostgreSQL query succeeded." };
  });

  const storageConfigured = isObjectStorageConfigured();
  let storageCheck = {
    configured: storageConfigured,
    status: storageConfigured ? "CONFIGURED" : "MISSING_CREDENTIALS",
    verified: false,
    detail: storageConfigured
      ? "Storage configuration present."
      : "STORAGE_URL or STORAGE_KEY is not configured.",
    latencyMs: null,
  };

  if (storageConfigured && !mockMode) {
    const rawUrl = (process.env.STORAGE_URL || process.env.SUPABASE_URL || "")
      .trim()
      .replace(/\/+(rest|storage)\/v1\/?$/i, "")
      .replace(/\/+$/, "");
    const serviceKey = (process.env.STORAGE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    const bucket = process.env.STORAGE_BUCKET || "submission-images";

    const probe = await timedProbe(async (signal) => {
      const res = await fetch(`${rawUrl}/storage/v1/bucket/${encodeURIComponent(bucket)}`, {
        method: "GET",
        signal,
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      });
      if (res.ok) {
        return { ok: true, status: "HEALTHY", detail: `Bucket '${bucket}' reachable.` };
      }
      return {
        ok: false,
        status: "DEGRADED",
        detail: `Storage metadata responded with HTTP ${res.status}.`,
      };
    });

    storageCheck = {
      configured: true,
      status: probe.status,
      verified: probe.ok,
      detail: probe.detail,
      latencyMs: probe.latencyMs,
    };
  } else if (storageConfigured && mockMode) {
    storageCheck = {
      configured: true,
      status: "MOCK_MODE",
      verified: false,
      detail: "External storage HTTP probes skipped while USE_MOCKS=true.",
      latencyMs: 0,
    };
  }

  // Integration checks (strictly separating config presence from live reachability; never revealing keys)
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const factCheckConfigured = Boolean(process.env.GOOGLE_FACTCHECK_API_KEY?.trim());
  const tavilyConfigured = Boolean(process.env.SEARCH_API_KEY?.trim());
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );

  const [geminiProbe, factCheckProbe, tavilyProbe, eciProbe, pibProbe] = await Promise.all([
    !geminiConfigured
      ? Promise.resolve({
          name: "Gemini API",
          configured: false,
          verified: false,
          status: "MISSING_CREDENTIALS",
          detail: "GEMINI_API_KEY is not set.",
          latencyMs: null,
        })
      : mockMode
      ? Promise.resolve({
          name: "Gemini API",
          configured: true,
          verified: false,
          status: "MOCK_MODE",
          detail: "Configured; live probe skipped under USE_MOCKS=true.",
          latencyMs: 0,
        })
      : timedProbe(async (signal) => {
          const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
            method: "GET",
            signal,
            headers: { "x-goog-api-key": process.env.GEMINI_API_KEY.trim() },
          });
          if (res.ok) return { ok: true, status: "HEALTHY", detail: "Models endpoint reachable." };
          return {
            ok: false,
            status: res.status === 401 || res.status === 403 ? "AUTH_ERROR" : "DEGRADED",
            detail: `Gemini endpoint returned HTTP ${res.status}.`,
          };
        }).then((p) => ({
          name: "Gemini API",
          configured: true,
          verified: p.ok,
          status: p.status,
          detail: p.detail,
          latencyMs: p.latencyMs,
        })),

    !factCheckConfigured
      ? Promise.resolve({
          name: "Google Fact Check API",
          configured: false,
          verified: false,
          status: "MISSING_CREDENTIALS",
          detail: "GOOGLE_FACTCHECK_API_KEY is not set.",
          latencyMs: null,
        })
      : mockMode
      ? Promise.resolve({
          name: "Google Fact Check API",
          configured: true,
          verified: false,
          status: "MOCK_MODE",
          detail: "Configured; live probe skipped under USE_MOCKS=true.",
          latencyMs: 0,
        })
      : timedProbe(async (signal) => {
          const url = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
          url.searchParams.set("query", "election");
          url.searchParams.set("pageSize", "1");
          url.searchParams.set("key", process.env.GOOGLE_FACTCHECK_API_KEY.trim());
          const res = await fetch(url.toString(), { method: "GET", signal });
          if (res.ok) return { ok: true, status: "HEALTHY", detail: "Fact Check search endpoint reachable." };
          return {
            ok: false,
            status: res.status === 401 || res.status === 403 ? "AUTH_ERROR" : "DEGRADED",
            detail: `Fact Check API returned HTTP ${res.status}.`,
          };
        }).then((p) => ({
          name: "Google Fact Check API",
          configured: true,
          verified: p.ok,
          status: p.status,
          detail: p.detail,
          latencyMs: p.latencyMs,
        })),

    !tavilyConfigured
      ? Promise.resolve({
          name: "Tavily Web Search",
          configured: false,
          verified: false,
          status: "MISSING_CREDENTIALS",
          detail: "SEARCH_API_KEY is not set.",
          latencyMs: null,
        })
      : mockMode
      ? Promise.resolve({
          name: "Tavily Web Search",
          configured: true,
          verified: false,
          status: "MOCK_MODE",
          detail: "Configured; live probe skipped under USE_MOCKS=true.",
          latencyMs: 0,
        })
      : Promise.resolve({
          name: "Tavily Web Search",
          configured: true,
          verified: false,
          status: "CONFIGURED_UNPROBED",
          detail:
            "API key configured. Live search calls are reserved for verification pipelines to avoid unnecessary search credit usage.",
          latencyMs: null,
        }),

    mockMode
      ? Promise.resolve({
          name: "ECI Integration",
          configured: tavilyConfigured,
          verified: false,
          status: "MOCK_MODE",
          detail: "Mock ECI evidence provider active under USE_MOCKS=true.",
          latencyMs: 0,
        })
      : timedProbe(async (signal) => {
          const res = await fetch("https://eci.gov.in/", { method: "HEAD", signal });
          return {
            ok: res.status < 500,
            status: res.status < 500 ? "HEALTHY" : "DEGRADED",
            detail: tavilyConfigured
              ? `Official portal responded HTTP ${res.status}; Tavily discovery configured.`
              : `Portal responded HTTP ${res.status}, but SEARCH_API_KEY is missing for discovery.`,
          };
        }).then((p) => ({
          name: "ECI Integration",
          configured: tavilyConfigured,
          verified: p.ok && tavilyConfigured,
          status: !tavilyConfigured && p.ok ? "DEGRADED" : p.status,
          detail: p.detail,
          latencyMs: p.latencyMs,
        })),

    mockMode
      ? Promise.resolve({
          name: "PIB Integration",
          configured: tavilyConfigured,
          verified: false,
          status: "MOCK_MODE",
          detail: "Mock PIB evidence provider active under USE_MOCKS=true.",
          latencyMs: 0,
        })
      : timedProbe(async (signal) => {
          const res = await fetch("https://pib.gov.in/", { method: "HEAD", signal });
          return {
            ok: res.status < 500,
            status: res.status < 500 ? "HEALTHY" : "DEGRADED",
            detail: tavilyConfigured
              ? `Official portal responded HTTP ${res.status}; Tavily discovery configured.`
              : `Portal responded HTTP ${res.status}, but SEARCH_API_KEY is missing for discovery.`,
          };
        }).then((p) => ({
          name: "PIB Integration",
          configured: tavilyConfigured,
          verified: p.ok && tavilyConfigured,
          status: !tavilyConfigured && p.ok ? "DEGRADED" : p.status,
          detail: p.detail,
          latencyMs: p.latencyMs,
        })),
  ]);

  return {
    platform: {
      name: "SatyaVote AI",
      version: pkg?.version || "0.1.0",
      environment: isProductionRuntime() ? "production" : process.env.NODE_ENV || "development",
      mockMode,
      smtpConfigured,
    },
    database: {
      configured: Boolean(process.env.DATABASE_URL),
      verified: dbCheck.ok,
      status: dbCheck.status,
      detail: dbCheck.detail,
      latencyMs: dbCheck.latencyMs,
    },
    storage: storageCheck,
    integrations: [geminiProbe, factCheckProbe, tavilyProbe, eciProbe, pibProbe, {
      name: "Supabase Storage",
      ...storageCheck,
    }],
  };
}
