import { prisma } from "@/lib/db/prisma";

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|apikey|api_key|authorization|cookie|privatekey|private_key|pass|signature|salt|hash/i;

function sanitizeStringValue(str) {
  let out = String(str);
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");
  out = out.replace(/(re_[A-Za-z0-9_]{8,}|tvly-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|sb_secret_[A-Za-z0-9_-]{6,})/g, "[REDACTED]");
  out = out.replace(/([?&](?:key|token|secret|apikey)=)[^&\s]+/gi, "$1[REDACTED]");
  return out;
}

/**
 * Recursively redacts any sensitive credential/token fields from AuditLog metadata or error strings.
 */
export function sanitizeAuditMetadata(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 5) return "[TRUNCATED]";
  if (typeof value === "string") return sanitizeStringValue(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key) && key !== "tokenVersion") {
        out[key] = "[REDACTED]";
      } else {
        out[key] = sanitizeAuditMetadata(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Sanitizes pipeline error strings before returning them to administrative monitoring UIs.
 */
export function sanitizeErrorSummary(errText) {
  if (!errText) return null;
  return sanitizeStringValue(String(errText)).split(/\r?\n/)[0].slice(0, 400);
}

/**
 * Queries read-only AuditLog events with search, event/entity/actor/date filtering, and pagination.
 */
export async function listAdminAuditLogs({
  search = "",
  event = "ALL",
  entity = "ALL",
  actorType = "ALL",
  actorId = "",
  dateFrom = "",
  dateTo = "",
  page = 1,
  limit = 25,
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));

  const where = {};
  if (event && event !== "ALL") where.event = event;
  if (entity && entity !== "ALL") where.entity = entity;
  if (actorType && actorType !== "ALL") where.actorType = actorType;
  if (actorId) where.actorId = actorId;

  if (dateFrom || dateTo) {
    where.createdAt = {};
    if (dateFrom) {
      const from = new Date(dateFrom);
      if (!Number.isNaN(from.getTime())) where.createdAt.gte = from;
    }
    if (dateTo) {
      const to = new Date(dateTo);
      if (!Number.isNaN(to.getTime())) {
        to.setUTCHours(23, 59, 59, 999);
        where.createdAt.lte = to;
      }
    }
    if (Object.keys(where.createdAt).length === 0) delete where.createdAt;
  }

  if (search) {
    where.OR = [
      { id: { contains: search, mode: "insensitive" } },
      { event: { contains: search, mode: "insensitive" } },
      { entity: { contains: search, mode: "insensitive" } },
      { entityId: { contains: search, mode: "insensitive" } },
      { actorId: { contains: search, mode: "insensitive" } },
    ];
  }

  const [total, rawLogs, distinctEvents, distinctEntities] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
    prisma.auditLog.findMany({
      distinct: ["event"],
      select: { event: true },
      orderBy: { event: "asc" },
      take: 100,
    }),
    prisma.auditLog.findMany({
      distinct: ["entity"],
      select: { entity: true },
      orderBy: { entity: "asc" },
      take: 50,
    }),
  ]);

  const actorIds = Array.from(
    new Set(rawLogs.filter((l) => l.actorType === "USER" && l.actorId).map((l) => l.actorId))
  );

  const actorUsers =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, email: true, role: true },
        })
      : [];
  const actorMap = new Map(actorUsers.map((u) => [u.id, u]));

  const logs = rawLogs.map((log) => ({
    id: log.id,
    actorType: log.actorType,
    actorId: log.actorId,
    actor: log.actorId ? actorMap.get(log.actorId) || null : null,
    event: log.event,
    entity: log.entity,
    entityId: log.entityId,
    metadata: sanitizeAuditMetadata(log.metadata),
    createdAt: log.createdAt,
  }));

  return {
    logs,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
    facets: {
      events: distinctEvents.map((e) => e.event),
      entities: distinctEntities.map((e) => e.entity),
    },
  };
}
