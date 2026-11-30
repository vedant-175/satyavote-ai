/**
 * Environment security boundaries for production vs development/test execution.
 * Prevents production runtimes from running with missing secrets or mock data.
 */

export function isNextBuildPhase() {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export function isProductionRuntime() {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

export function isMockModeAllowed() {
  if (process.env.USE_MOCKS !== "true") {
    return false;
  }
  if (isProductionRuntime() && process.env.ALLOW_TEST_MOCKS_IN_PROD !== "true") {
    throw new Error(
      "SECURITY_CONFIGURATION_ERROR: USE_MOCKS=true is prohibited in production runtime."
    );
  }
  return true;
}

export function resolveAuthSecret() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }

  // Next.js imports route modules during `next build` to collect route metadata;
  // defer fail-closed rejection until actual request/runtime execution outside build phase.
  if (isNextBuildPhase()) {
    return "build-time-placeholder-never-used-for-runtime-tokens";
  }

  if (isProductionRuntime()) {
    throw new Error(
      "SECURITY_CONFIGURATION_ERROR: AUTH_SECRET must be set to a cryptographically random string (>= 32 chars) in production."
    );
  }

  // Only valid in local non-production dev/test mode
  return secret || "satyavote-local-dev-only-secret-change-me-32chars";
}

export function validateProductionEnvironment() {
  if (!isProductionRuntime()) {
    return { valid: true, warnings: [] };
  }

  const errors = [];
  const warnings = [];

  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.trim().length < 32) {
    errors.push("AUTH_SECRET is missing or shorter than 32 characters.");
  }

  if (process.env.USE_MOCKS === "true") {
    errors.push("USE_MOCKS=true is active in production environment.");
  }

  if (!process.env.DATABASE_URL) {
    errors.push("DATABASE_URL is missing.");
  }

  if (!process.env.STORAGE_URL || !process.env.STORAGE_KEY) {
    warnings.push("Object storage (STORAGE_URL / STORAGE_KEY) is not configured; binary image uploads are disabled.");
  }

  if (!process.env.INNGEST_EVENT_KEY) {
    warnings.push("INNGEST_EVENT_KEY is not configured; durable queue runs in PostgreSQL worker mode.");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
