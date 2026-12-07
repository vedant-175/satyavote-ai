import { prisma } from "@/lib/db/prisma";
import { getLiveAnalytics } from "@/lib/analytics/stats";
import {
  buildAuthorizedSubmissionProjection,
  fetchSubmissionDetailBundle,
} from "@/lib/submissions/service";
import { sanitizeAuditMetadata, sanitizeErrorSummary } from "@/lib/admin/audit";

const ROLE_VALUES = ["SUBMITTER", "REVIEWER", "ADMIN"];
const ACCOUNT_STATUS_VALUES = ["ACTIVE", "SUSPENDED"];

function toPositiveInt(v, fallback = 1, max = 100) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(max, Math.floor(n));
}

function buildDateFilter(dateFrom, dateTo) {
  if (!dateFrom && !dateTo) return undefined;
  const range = {};
  if (dateFrom) {
    const start = new Date(dateFrom);
    if (!Number.isNaN(start.getTime())) range.gte = start;
  }
  if (dateTo) {
    const end = new Date(dateTo);
    if (!Number.isNaN(end.getTime())) {
      end.setUTCHours(23, 59, 59, 999);
      range.lte = end;
    }
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

/**
 * Aggregates comprehensive live database metrics, distributions, and recent activity
 * for the /admin overview dashboard. Excludes demo records by default.
 */
export async function getAdminDashboardData() {
  const fourteenDaysAgo = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
  fourteenDaysAgo.setUTCHours(0, 0, 0, 0);

  const [analytics, dashRow] = await Promise.all([
    getLiveAnalytics({ includeDemo: false }),
    prisma.$queryRaw`
      SELECT json_build_object(
        'userRoleStatusGroups', COALESCE((
          SELECT json_agg(json_build_object('role', role, 'status', status, 'count', cnt))
          FROM (SELECT role, status, COUNT(*)::int AS cnt FROM "User" GROUP BY role, status) u
        ), '[]'::json),
        'submissionStatusGroups', COALESCE((
          SELECT json_agg(json_build_object('status', status, 'count', cnt))
          FROM (SELECT status, COUNT(*)::int AS cnt FROM "Submission" WHERE "isDemo" = false GROUP BY status) s
        ), '[]'::json),
        'recentSubmissionDates', COALESCE((
          SELECT json_agg(json_build_object('createdAt', "createdAt") ORDER BY "createdAt" ASC)
          FROM "Submission" WHERE "isDemo" = false AND "createdAt" >= ${fourteenDaysAgo}
        ), '[]'::json),
        'recentSubmissions', COALESCE((
          SELECT json_agg(sub ORDER BY sub."createdAt" DESC)
          FROM (
            SELECT s.id, s.type, s.status, s."rawText", s.url, s."createdAt",
              CASE WHEN u.id IS NOT NULL THEN json_build_object('id', u.id, 'name', u.name, 'email', u.email) ELSE NULL END AS submitter,
              (SELECT COUNT(*)::int FROM "Claim" c WHERE c."submissionId" = s.id) AS "claimCount"
            FROM "Submission" s
            LEFT JOIN "User" u ON u.id = s."submitterId"
            WHERE s."isDemo" = false
            ORDER BY s."createdAt" DESC
            LIMIT 6
          ) sub
        ), '[]'::json),
        'recentReviewActions', COALESCE((
          SELECT json_agg(ra ORDER BY ra."createdAt" DESC)
          FROM (
            SELECT r.id, r.action, r."fromVerdict", r."toVerdict", r.note, r."createdAt", r."claimId",
              CASE WHEN c.id IS NOT NULL THEN json_build_object('id', c.id, 'text', c.text) ELSE NULL END AS claim,
              CASE WHEN u.id IS NOT NULL THEN json_build_object('id', u.id, 'name', u.name, 'email', u.email) ELSE NULL END AS reviewer
            FROM "ReviewAction" r
            LEFT JOIN "Claim" c ON c.id = r."claimId"
            LEFT JOIN "User" u ON u.id = r."reviewerId"
            ORDER BY r."createdAt" DESC
            LIMIT 6
          ) ra
        ), '[]'::json),
        'recentRoleEvents', COALESCE((
          SELECT json_agg(al ORDER BY al."createdAt" DESC)
          FROM (
            SELECT id, event, "entityId", metadata, "createdAt"
            FROM "AuditLog"
            WHERE event IN ('USER_ROLE_CHANGED', 'ADMIN_PROVISIONED', 'USER_SUSPENDED', 'USER_REACTIVATED')
            ORDER BY "createdAt" DESC
            LIMIT 6
          ) al
        ), '[]'::json),
        'recentAdminEvents', COALESCE((
          SELECT json_agg(al ORDER BY al."createdAt" DESC)
          FROM (
            SELECT id, event, entity, "entityId", "actorId", metadata, "createdAt"
            FROM "AuditLog"
            WHERE event IN ('USER_ROLE_CHANGED', 'ADMIN_PROVISIONED', 'USER_SUSPENDED', 'USER_REACTIVATED', 'ADMIN_JOB_RETRY_TRIGGERED')
            ORDER BY "createdAt" DESC
            LIMIT 8
          ) al
        ), '[]'::json),
        'recentPipelineFailures', COALESCE((
          SELECT json_agg(pj ORDER BY pj."updatedAt" DESC)
          FROM (
            SELECT id, "submissionId", status, "attemptCount", "maxAttempts", "lastError", "updatedAt"
            FROM "PipelineJob"
            WHERE status IN ('FAILED', 'DEAD_LETTER')
            ORDER BY "updatedAt" DESC
            LIMIT 6
          ) pj
        ), '[]'::json),
        'reviewerActionGroups', COALESCE((
          SELECT json_agg(json_build_object('reviewerId', "reviewerId", 'action', action, 'count', cnt))
          FROM (SELECT "reviewerId", action, COUNT(*)::int AS cnt FROM "ReviewAction" GROUP BY "reviewerId", action) rg
        ), '[]'::json),
        'activeReviewerUsers', COALESCE((
          SELECT json_agg(json_build_object('id', id, 'name', name, 'email', email))
          FROM (SELECT id, name, email FROM "User" WHERE role = 'REVIEWER' AND status = 'ACTIVE' LIMIT 25) au
        ), '[]'::json)
      ) AS payload
    `,
  ]);

  const dp = dashRow?.[0]?.payload || {};
  const userRoleStatusGroups = dp.userRoleStatusGroups || [];
  const submissionStatusGroups = dp.submissionStatusGroups || [];
  const recentSubmissionDates = dp.recentSubmissionDates || [];
  const recentSubmissions = dp.recentSubmissions || [];
  const recentReviewActions = dp.recentReviewActions || [];
  const recentRoleEvents = dp.recentRoleEvents || [];
  const recentAdminEvents = dp.recentAdminEvents || [];
  const recentPipelineFailures = dp.recentPipelineFailures || [];
  const reviewerActionGroups = dp.reviewerActionGroups || [];
  const activeReviewerUsers = dp.activeReviewerUsers || [];

  let totalUsers = 0;
  let totalSubmitters = 0;
  let totalReviewers = 0;
  let totalAdmins = 0;
  let activeUsers = 0;
  let suspendedUsers = 0;
  let activeReviewersCount = 0;

  for (const g of userRoleStatusGroups) {
    const count = g.count ?? 0;
    totalUsers += count;
    if (g.role === "SUBMITTER") totalSubmitters += count;
    else if (g.role === "REVIEWER") totalReviewers += count;
    else if (g.role === "ADMIN") totalAdmins += count;

    if (g.status === "ACTIVE") {
      activeUsers += count;
      if (g.role === "REVIEWER") activeReviewersCount += count;
    } else if (g.status === "SUSPENDED") {
      suspendedUsers += count;
    }
  }

  let rejectedSubmissions = 0;
  const submissionStatusMap = new Map();
  for (const g of submissionStatusGroups) {
    const count = g.count ?? 0;
    submissionStatusMap.set(g.status, count);
    if (g.status === "REJECTED") rejectedSubmissions = count;
  }

  const orderedStatuses = [
    "RECEIVED",
    "PROCESSING",
    "AI_SUGGESTED",
    "IN_REVIEW",
    "ESCALATED",
    "PUBLISHED",
    "REJECTED",
    "FAILED",
  ];
  const submissionStatusDistribution = orderedStatuses.map((status) => ({
    status,
    count: submissionStatusMap.get(status) || 0,
  }));

  // Build continuous 14-day submission activity chart series
  const dayBuckets = new Map();
  for (let i = 0; i < 14; i++) {
    const d = new Date(fourteenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, 0);
  }
  for (const row of recentSubmissionDates) {
    const key = new Date(row.createdAt).toISOString().slice(0, 10);
    if (dayBuckets.has(key)) {
      dayBuckets.set(key, dayBuckets.get(key) + 1);
    }
  }
  const submissionActivityOverTime = Array.from(dayBuckets.entries()).map(([date, count]) => ({
    date,
    label: date.slice(5),
    count,
  }));

  // Reviewer activity summary
  const reviewerCountsMap = new Map();
  for (const g of reviewerActionGroups) {
    const entry = reviewerCountsMap.get(g.reviewerId) || {
      approved: 0,
      overridden: 0,
      escalated: 0,
      total: 0,
    };
    const c = g.count ?? 0;
    entry.total += c;
    if (g.action === "APPROVE") entry.approved += c;
    else if (g.action === "OVERRIDE") entry.overridden += c;
    else if (g.action === "ESCALATE") entry.escalated += c;
    reviewerCountsMap.set(g.reviewerId, entry);
  }

  const reviewerActivity = activeReviewerUsers
    .map((rev) => {
      const counts = reviewerCountsMap.get(rev.id) || {
        approved: 0,
        overridden: 0,
        escalated: 0,
        total: 0,
      };
      return {
        id: rev.id,
        name: rev.name || rev.email,
        email: rev.email,
        ...counts,
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  return {
    metrics: {
      totalUsers,
      totalSubmitters,
      totalReviewers,
      totalAdmins,
      activeUsers,
      suspendedUsers,
      totalSubmissions: analytics.totalSubmissions,
      totalClaims: analytics.totalClaims,
      pendingReviews: analytics.pendingReviews,
      publishedClaims: analytics.publishedClaims,
      rejectedSubmissions,
      pipelineFailures: analytics.pipelineFailures,
      evidenceRetrievalFailures: analytics.evidenceRetrievalFailures,
      activeReviewers: activeReviewersCount,
    },
    charts: {
      submissionActivityOverTime,
      verdictDistribution: analytics.verdictDistribution,
      submissionStatusDistribution,
      claimsByCategory: analytics.claimsByCategory,
      claimsByState: analytics.claimsByState,
      reviewerActivity,
    },
    recentActivity: {
      submissions: recentSubmissions.map((s) => ({
        id: s.id,
        type: s.type,
        status: s.status,
        preview: s.rawText?.slice(0, 90) || s.url || `${s.type} Submission`,
        claimCount: s.claimCount ?? 0,
        submitter: s.submitter,
        createdAt: s.createdAt,
      })),
      reviewActions: recentReviewActions.map((ra) => ({
        id: ra.id,
        action: ra.action,
        fromVerdict: ra.fromVerdict,
        toVerdict: ra.toVerdict,
        note: ra.note,
        claimId: ra.claimId,
        claimPreview: ra.claim?.text?.slice(0, 90) || ra.claimId,
        reviewer: ra.reviewer,
        createdAt: ra.createdAt,
      })),
      roleChanges: recentRoleEvents.map((e) => ({
        id: e.id,
        event: e.event,
        entityId: e.entityId,
        metadata: sanitizeAuditMetadata(e.metadata),
        createdAt: e.createdAt,
      })),
      adminEvents: recentAdminEvents.map((e) => ({
        id: e.id,
        event: e.event,
        entity: e.entity,
        entityId: e.entityId,
        actorId: e.actorId,
        metadata: sanitizeAuditMetadata(e.metadata),
        createdAt: e.createdAt,
      })),
      pipelineFailures: recentPipelineFailures.map((job) => ({
        ...job,
        lastError: sanitizeErrorSummary(job.lastError),
      })),
    },
  };
}

/**
 * Lists users with search, role/status/date filtering, sorting, and pagination.
 * Never selects or returns passwordHash.
 */
export async function listAdminUsers({
  search = "",
  role = "ALL",
  status = "ALL",
  dateFrom = "",
  dateTo = "",
  sort = "createdAt",
  order = "desc",
  page = 1,
  limit = 20,
} = {}) {
  const safePage = toPositiveInt(page, 1, 1000);
  const safeLimit = toPositiveInt(limit, 20, 100);

  const where = {};
  if (role && role !== "ALL" && ROLE_VALUES.includes(role)) where.role = role;
  if (status && status !== "ALL" && ACCOUNT_STATUS_VALUES.includes(status)) where.status = status;

  const createdRange = buildDateFilter(dateFrom, dateTo);
  if (createdRange) where.createdAt = createdRange;

  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { id: { contains: search, mode: "insensitive" } },
    ];
  }

  const allowedSorts = new Set(["createdAt", "updatedAt", "name", "email", "role"]);
  const sortField = allowedSorts.has(sort) ? sort : "createdAt";
  const sortDir = order === "asc" ? "asc" : "desc";

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            submissions: true,
            reviewActions: true,
          },
        },
      },
      orderBy: [{ [sortField]: sortDir }, { createdAt: "desc" }],
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
  ]);

  return {
    users: users.map(({ _count, ...u }) => ({
      ...u,
      submissionCount: _count?.submissions ?? 0,
      reviewActionCount: _count?.reviewActions ?? 0,
    })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Fetches detailed user profile, submissions, review actions, and related AuditLog history.
 */
export async function getAdminUserDetail(userId) {
  if (!userId || typeof userId !== "string") return null;

  const [user, submissions, reviewActions, auditLogs] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            submissions: true,
            reviewActions: true,
            claimSupports: true,
          },
        },
      },
    }),
    prisma.submission.findMany({
      where: { submitterId: userId },
      select: {
        id: true,
        type: true,
        status: true,
        rawText: true,
        url: true,
        createdAt: true,
        _count: { select: { claims: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.reviewAction.findMany({
      where: { reviewerId: userId },
      select: {
        id: true,
        action: true,
        fromVerdict: true,
        toVerdict: true,
        note: true,
        createdAt: true,
        claimId: true,
        claim: { select: { id: true, text: true, finalVerdict: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { entity: "User", entityId: userId },
          { actorType: "USER", actorId: userId },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  if (!user) return null;

  const { _count, ...safeUser } = user;
  return {
    user: {
      ...safeUser,
      submissionCount: _count?.submissions ?? 0,
      reviewActionCount: _count?.reviewActions ?? 0,
      supportCount: _count?.claimSupports ?? 0,
    },
    submissions: submissions.map((s) => ({
      ...s,
      claimCount: s._count?.claims ?? 0,
    })),
    reviewActions,
    auditLogs: auditLogs.map((l) => ({
      ...l,
      metadata: sanitizeAuditMetadata(l.metadata),
    })),
  };
}

/**
 * Safely updates a target user's role with strict ADMIN checks:
 * - Blocks self-role changes.
 * - Prevents demoting/removing the last ACTIVE ADMIN.
 * - Increments tokenVersion inside a transaction and writes AuditLog.
 */
export async function changeUserRole({
  actorUser,
  targetUserId,
  newRole,
  reason,
  clientIp = "127.0.0.1",
}) {
  if (!actorUser || actorUser.role !== "ADMIN" || actorUser.status !== "ACTIVE") {
    return { status: 403, error: { code: "FORBIDDEN", message: "Active ADMIN role required." } };
  }

  if (!ROLE_VALUES.includes(newRole)) {
    return { status: 400, error: { code: "INVALID_ROLE", message: "Unsupported role value." } };
  }

  if (actorUser.id === targetUserId) {
    return {
      status: 400,
      error: {
        code: "SELF_ROLE_CHANGE_FORBIDDEN",
        message: "Administrators cannot modify their own role privileges.",
      },
    };
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, name: true, role: true, status: true, tokenVersion: true },
    });

    if (!target) {
      return { status: 404, error: { code: "NOT_FOUND", message: "Target user account not found." } };
    }

    if (target.role === newRole) {
      return {
        status: 400,
        error: { code: "NO_CHANGE", message: `User already holds the '${newRole}' role.` },
      };
    }

    if (target.role === "ADMIN" && newRole !== "ADMIN" && target.status === "ACTIVE") {
      const activeAdminCount = await tx.user.count({
        where: { role: "ADMIN", status: "ACTIVE" },
      });
      if (activeAdminCount <= 1) {
        return {
          status: 409,
          error: {
            code: "LAST_ADMIN_PROTECTED",
            message: "Cannot revoke or demote the last active administrator account.",
          },
        };
      }
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        role: newRole,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        tokenVersion: true,
        updatedAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: actorUser.id,
        event: "USER_ROLE_CHANGED",
        entity: "User",
        entityId: target.id,
        metadata: {
          actorId: actorUser.id,
          actorEmail: actorUser.email,
          targetUserId: target.id,
          targetEmail: target.email,
          oldRole: target.role,
          newRole,
          reason: String(reason || "").trim(),
          ip: clientIp,
          tokenVersion: updated.tokenVersion,
        },
      },
    });

    return { status: 200, data: updated };
  });
}

/**
 * Suspends or reactivates a user account safely:
 * - Blocks self-suspension.
 * - Prevents suspending the last active ADMIN.
 * - Increments tokenVersion inside a transaction to revoke existing sessions.
 */
export async function changeUserAccountStatus({
  actorUser,
  targetUserId,
  newStatus,
  reason,
  clientIp = "127.0.0.1",
}) {
  if (!actorUser || actorUser.role !== "ADMIN" || actorUser.status !== "ACTIVE") {
    return { status: 403, error: { code: "FORBIDDEN", message: "Active ADMIN role required." } };
  }

  if (!ACCOUNT_STATUS_VALUES.includes(newStatus)) {
    return { status: 400, error: { code: "INVALID_STATUS", message: "Unsupported account status." } };
  }

  if (actorUser.id === targetUserId) {
    return {
      status: 400,
      error: {
        code: "SELF_SUSPENSION_FORBIDDEN",
        message: "Administrators cannot suspend or alter their own account status.",
      },
    };
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, name: true, role: true, status: true, tokenVersion: true },
    });

    if (!target) {
      return { status: 404, error: { code: "NOT_FOUND", message: "Target user account not found." } };
    }

    if (target.status === newStatus) {
      return {
        status: 400,
        error: { code: "NO_CHANGE", message: `Account status is already '${newStatus}'.` },
      };
    }

    if (target.role === "ADMIN" && newStatus === "SUSPENDED" && target.status === "ACTIVE") {
      const activeAdminCount = await tx.user.count({
        where: { role: "ADMIN", status: "ACTIVE" },
      });
      if (activeAdminCount <= 1) {
        return {
          status: 409,
          error: {
            code: "LAST_ADMIN_PROTECTED",
            message: "Cannot suspend the last active administrator account.",
          },
        };
      }
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        status: newStatus,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        tokenVersion: true,
        updatedAt: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: actorUser.id,
        event: newStatus === "SUSPENDED" ? "USER_SUSPENDED" : "USER_REACTIVATED",
        entity: "User",
        entityId: target.id,
        metadata: {
          actorId: actorUser.id,
          actorEmail: actorUser.email,
          targetUserId: target.id,
          targetEmail: target.email,
          targetRole: target.role,
          oldStatus: target.status,
          newStatus,
          reason: String(reason || "").trim(),
          ip: clientIp,
          tokenVersion: updated.tokenVersion,
        },
      },
    });

    return { status: 200, data: updated };
  });
}

/**
 * Safely updates a target user's name, email, and (optionally) role/status inside a transaction.
 * Enforces email uniqueness, self-privilege/last-admin guards, tokenVersion revocation on security-sensitive changes,
 * and immutable AuditLog recording. Never exposes passwordHash.
 */
export async function updateAdminUserDetails({
  actorUser,
  targetUserId,
  name,
  email,
  role,
  status,
  reason = "",
  clientIp = "127.0.0.1",
}) {
  if (!actorUser || actorUser.role !== "ADMIN" || actorUser.status !== "ACTIVE") {
    return { status: 403, error: { code: "FORBIDDEN", message: "Active ADMIN role required." } };
  }

  if (role !== undefined && !ROLE_VALUES.includes(role)) {
    return { status: 400, error: { code: "INVALID_ROLE", message: "Unsupported role value." } };
  }

  if (status !== undefined && !ACCOUNT_STATUS_VALUES.includes(status)) {
    return { status: 400, error: { code: "INVALID_STATUS", message: "Unsupported account status." } };
  }

  const trimmedReason = String(reason || "").trim();

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, name: true, role: true, status: true, tokenVersion: true },
    });

    if (!target) {
      return { status: 404, error: { code: "NOT_FOUND", message: "Target user account not found." } };
    }

    const nextName = name !== undefined ? String(name).trim() : target.name;
    const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : target.email;
    const nextRole = role !== undefined ? role : target.role;
    const nextStatus = status !== undefined ? status : target.status;

    const nameChanged = nextName !== (target.name || "");
    const emailChanged = nextEmail.toLowerCase() !== String(target.email || "").toLowerCase();
    const roleChanged = nextRole !== target.role;
    const statusChanged = nextStatus !== target.status;

    if (!nameChanged && !emailChanged && !roleChanged && !statusChanged) {
      return {
        status: 400,
        error: { code: "NO_CHANGE", message: "No user details were changed." },
      };
    }

    if (roleChanged) {
      if (actorUser.id === targetUserId) {
        return {
          status: 400,
          error: {
            code: "SELF_ROLE_CHANGE_FORBIDDEN",
            message: "Administrators cannot modify their own role privileges.",
          },
        };
      }
      if (trimmedReason.length < 3) {
        return {
          status: 400,
          error: {
            code: "REASON_REQUIRED",
            message: "A reason (at least 3 characters) is required when changing role.",
          },
        };
      }
    }

    if (statusChanged) {
      if (actorUser.id === targetUserId) {
        return {
          status: 400,
          error: {
            code: "SELF_SUSPENSION_FORBIDDEN",
            message: "Administrators cannot suspend or alter their own account status.",
          },
        };
      }
      if (trimmedReason.length < 3) {
        return {
          status: 400,
          error: {
            code: "REASON_REQUIRED",
            message: "A reason (at least 3 characters) is required when changing account status.",
          },
        };
      }
    }

    const losingActiveAdmin =
      target.role === "ADMIN" &&
      target.status === "ACTIVE" &&
      (nextRole !== "ADMIN" || nextStatus !== "ACTIVE");

    if (losingActiveAdmin) {
      const activeAdminCount = await tx.user.count({
        where: { role: "ADMIN", status: "ACTIVE" },
      });
      if (activeAdminCount <= 1) {
        return {
          status: 409,
          error: {
            code: "LAST_ADMIN_PROTECTED",
            message: "Cannot demote or suspend the last active administrator account.",
          },
        };
      }
    }

    if (emailChanged) {
      const existingOwner = await tx.user.findFirst({
        where: {
          email: { equals: nextEmail, mode: "insensitive" },
          id: { not: targetUserId },
        },
        select: { id: true },
      });
      if (existingOwner) {
        return {
          status: 409,
          error: {
            code: "EMAIL_TAKEN",
            message: `Another account is already registered with '${nextEmail}'.`,
          },
        };
      }
    }

    const shouldRevokeSessions = emailChanged || roleChanged || statusChanged;
    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: nextName,
        email: nextEmail,
        role: nextRole,
        status: nextStatus,
        ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        tokenVersion: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const changes = {};
    if (nameChanged) changes.name = { from: target.name, to: nextName };
    if (emailChanged) changes.email = { from: target.email, to: nextEmail };
    if (roleChanged) changes.role = { from: target.role, to: nextRole };
    if (statusChanged) changes.status = { from: target.status, to: nextStatus };

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: actorUser.id,
        event: "USER_DETAILS_UPDATED",
        entity: "User",
        entityId: target.id,
        metadata: {
          actorId: actorUser.id,
          actorEmail: actorUser.email,
          targetUserId: target.id,
          targetEmail: updated.email,
          targetRole: updated.role,
          changes,
          reason: trimmedReason || "Administrative profile update.",
          ip: clientIp,
          tokenVersion: updated.tokenVersion,
        },
      },
    });

    return { status: 200, data: updated };
  });
}

/**
 * Returns role assignment summaries and privileged accounts for /admin/roles.
 */
export async function listAdminRolesSummary() {
  const [roleGroups, privilegedUsers] = await Promise.all([
    prisma.user.groupBy({
      by: ["role", "status"],
      _count: { _all: true },
    }),
    prisma.user.findMany({
      where: { role: { in: ["ADMIN", "REVIEWER"] } },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ role: "desc" }, { createdAt: "asc" }],
      take: 100,
    }),
  ]);

  const counts = {
    SUBMITTER: { active: 0, suspended: 0, total: 0 },
    REVIEWER: { active: 0, suspended: 0, total: 0 },
    ADMIN: { active: 0, suspended: 0, total: 0 },
  };

  for (const g of roleGroups) {
    const bucket = counts[g.role];
    if (!bucket) continue;
    const c = g._count?._all ?? 0;
    bucket.total += c;
    if (g.status === "ACTIVE") bucket.active += c;
    else bucket.suspended += c;
  }

  return { counts, privilegedUsers };
}

/**
 * Lists paginated role change and provisioning history from AuditLog.
 */
export async function listAdminRoleHistory({ page = 1, limit = 20 } = {}) {
  const safePage = toPositiveInt(page, 1, 1000);
  const safeLimit = toPositiveInt(limit, 20, 100);
  const where = {
    event: { in: ["USER_ROLE_CHANGED", "ADMIN_PROVISIONED"] },
  };

  const [total, rawLogs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
  ]);

  return {
    history: rawLogs.map((l) => ({
      id: l.id,
      event: l.event,
      actorType: l.actorType,
      actorId: l.actorId,
      entityId: l.entityId,
      metadata: sanitizeAuditMetadata(l.metadata),
      createdAt: l.createdAt,
    })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Paginated submission list for /admin/submissions.
 */
export async function listAdminSubmissions({
  search = "",
  status = "ALL",
  type = "ALL",
  topic = "ALL",
  page = 1,
  limit = 20,
} = {}) {
  const safePage = toPositiveInt(page, 1, 1000);
  const safeLimit = toPositiveInt(limit, 20, 100);

  const where = { isDemo: false };
  if (status && status !== "ALL") where.status = status;
  if (type && type !== "ALL") where.type = type;
  if (topic && topic !== "ALL") {
    where.claims = { some: { topic } };
  }

  if (search) {
    where.OR = [
      { id: { contains: search, mode: "insensitive" } },
      { rawText: { contains: search, mode: "insensitive" } },
      { url: { contains: search, mode: "insensitive" } },
      { submitter: { email: { contains: search, mode: "insensitive" } } },
      { submitter: { name: { contains: search, mode: "insensitive" } } },
      { claims: { some: { text: { contains: search, mode: "insensitive" } } } },
    ];
  }

  const [total, rawSubs] = await Promise.all([
    prisma.submission.count({ where }),
    prisma.submission.findMany({
      where,
      select: {
        id: true,
        type: true,
        rawText: true,
        url: true,
        status: true,
        language: true,
        createdAt: true,
        updatedAt: true,
        submitter: { select: { id: true, name: true, email: true, role: true } },
        claims: {
          select: { id: true, topic: true, aiVerdict: true, finalVerdict: true },
          take: 5,
        },
        pipelineJobs: {
          select: { id: true, status: true, attemptCount: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        _count: { select: { claims: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
  ]);

  return {
    submissions: rawSubs.map((s) => ({
      id: s.id,
      type: s.type,
      status: s.status,
      language: s.language,
      preview: s.rawText?.slice(0, 110) || s.url || `${s.type} Submission`,
      submitter: s.submitter,
      claimCount: s._count?.claims ?? 0,
      primaryTopic: s.claims?.[0]?.topic || "Unassigned",
      latestJobStatus: s.pipelineJobs?.[0]?.status || null,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Full read-only submission inspection for /admin/submissions/[id], reusing existing submission projections.
 */
export async function getAdminSubmissionDetail(id) {
  if (!id || typeof id !== "string") return null;

  const [bundle, reviewActions, submitterRow, latestJobs] = await Promise.all([
    fetchSubmissionDetailBundle(id, null),
    prisma.reviewAction.findMany({
      where: { claim: { submissionId: id } },
      select: {
        id: true,
        claimId: true,
        action: true,
        fromVerdict: true,
        toVerdict: true,
        note: true,
        createdAt: true,
        reviewer: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.submission.findUnique({
      where: { id },
      select: {
        submitter: { select: { id: true, name: true, email: true, role: true, status: true } },
      },
    }),
    prisma.pipelineJob.findMany({
      where: { submissionId: id },
      select: {
        id: true,
        status: true,
        provider: true,
        attemptCount: true,
        maxAttempts: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
        completedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  const submission = bundle.submission;
  if (!submission) return null;

  const projection = buildAuthorizedSubmissionProjection(submission, true, bundle.v2Map, true);
  return {
    ...projection,
    submitter: submitterRow?.submitter || null,
    reviewActions,
    pipelineJobs: latestJobs.map((j) => ({
      ...j,
      lastError: sanitizeErrorSummary(j.lastError),
    })),
  };
}

/**
 * Lists reviewers with aggregated review, approval, override, and escalation counts.
 */
export async function listAdminReviewers({
  search = "",
  status = "ALL",
  page = 1,
  limit = 20,
} = {}) {
  const safePage = toPositiveInt(page, 1, 1000);
  const safeLimit = toPositiveInt(limit, 20, 100);
  const offset = (safePage - 1) * safeLimit;
  const statusFilter =
    status && status !== "ALL" && ACCOUNT_STATUS_VALUES.includes(status) ? status : null;
  const searchPattern = search ? `%${String(search).trim()}%` : null;

  const [row] = await prisma.$queryRaw`
    SELECT json_build_object(
      'total', (
        SELECT COUNT(*)::int
        FROM "User" u
        WHERE u.role = 'REVIEWER'
          AND (${statusFilter}::text IS NULL OR u.status::text = ${statusFilter}::text)
          AND (${searchPattern}::text IS NULL OR u.name ILIKE ${searchPattern}::text OR u.email ILIKE ${searchPattern}::text)
      ),
      'pendingWorkload', (
        SELECT COUNT(*)::int
        FROM "Submission"
        WHERE "isDemo" = false AND status IN ('AI_SUGGESTED', 'IN_REVIEW', 'ESCALATED')
      ),
      'reviewers', COALESCE((
        SELECT json_agg(rev ORDER BY rev."createdAt" DESC)
        FROM (
          SELECT u.id, u.name, u.email, u.status, u."createdAt", u."updatedAt",
            COALESCE(COUNT(ra.id), 0)::int AS "totalReviews",
            COALESCE(SUM(CASE WHEN ra.action = 'APPROVE' THEN 1 ELSE 0 END), 0)::int AS "approvedCount",
            COALESCE(SUM(CASE WHEN ra.action = 'OVERRIDE' THEN 1 ELSE 0 END), 0)::int AS "overriddenCount",
            COALESCE(SUM(CASE WHEN ra.action = 'ESCALATE' THEN 1 ELSE 0 END), 0)::int AS "escalatedCount",
            MAX(ra."createdAt") AS "lastActivityAt"
          FROM "User" u
          LEFT JOIN "ReviewAction" ra ON ra."reviewerId" = u.id
          WHERE u.role = 'REVIEWER'
            AND (${statusFilter}::text IS NULL OR u.status::text = ${statusFilter}::text)
            AND (${searchPattern}::text IS NULL OR u.name ILIKE ${searchPattern}::text OR u.email ILIKE ${searchPattern}::text)
          GROUP BY u.id
          ORDER BY u."createdAt" DESC
          LIMIT ${safeLimit} OFFSET ${offset}
        ) rev
      ), '[]'::json)
    ) AS payload
  `;

  const payload = row?.payload || {};
  const total = payload.total ?? 0;
  return {
    reviewers: payload.reviewers || [],
    pendingWorkload: payload.pendingWorkload ?? 0,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Retrieves detailed activity breakdown and workload history for a single reviewer.
 */
export async function getAdminReviewerDetail(reviewerId) {
  if (!reviewerId || typeof reviewerId !== "string") return null;

  const [reviewer, actions, publishedClaims, pendingWorkload] = await Promise.all([
    prisma.user.findUnique({
      where: { id: reviewerId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.reviewAction.findMany({
      where: { reviewerId },
      select: {
        id: true,
        action: true,
        fromVerdict: true,
        toVerdict: true,
        note: true,
        createdAt: true,
        claimId: true,
        claim: { select: { id: true, text: true, finalVerdict: true, submissionId: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.claim.findMany({
      where: { reviewedById: reviewerId, publishedAt: { not: null } },
      select: { createdAt: true, publishedAt: true },
      take: 200,
    }),
    prisma.submission.count({
      where: { isDemo: false, status: { in: ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED"] } },
    }),
  ]);

  if (!reviewer || reviewer.role !== "REVIEWER") return null;

  let approvedCount = 0;
  let overriddenCount = 0;
  let escalatedCount = 0;
  const dateMap = new Map();

  for (const a of actions) {
    if (a.action === "APPROVE") approvedCount++;
    else if (a.action === "OVERRIDE") overriddenCount++;
    else if (a.action === "ESCALATE") escalatedCount++;

    const dayKey = new Date(a.createdAt).toISOString().slice(0, 10);
    dateMap.set(dayKey, (dateMap.get(dayKey) || 0) + 1);
  }

  let turnaroundTotalMs = 0;
  let turnaroundCount = 0;
  for (const c of publishedClaims) {
    if (c.publishedAt && c.createdAt) {
      const diff = c.publishedAt.getTime() - c.createdAt.getTime();
      if (diff > 0) {
        turnaroundTotalMs += diff;
        turnaroundCount++;
      }
    }
  }

  const avgReviewTimeMinutes =
    turnaroundCount > 0 ? Math.round(turnaroundTotalMs / (turnaroundCount * 60000)) : null;

  return {
    reviewer,
    stats: {
      totalReviews: actions.length,
      approvedCount,
      overriddenCount,
      escalatedCount,
      avgReviewTimeMinutes,
      pendingWorkload,
    },
    activityByDate: Array.from(dateMap.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    actions,
  };
}

/**
 * Aggregated monitoring overview using PipelineJob, PipelineRun, and Evidence tables.
 */
export async function getAdminMonitoringOverview() {
  const [
    jobGroups,
    recentRuns,
    recentJobs,
    evidenceFailures,
    pipelineFailureByStep,
  ] = await Promise.all([
    prisma.pipelineJob.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { attemptCount: true },
    }),
    prisma.pipelineRun.findMany({
      select: {
        id: true,
        submissionId: true,
        step: true,
        attempt: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        error: true,
      },
      orderBy: { startedAt: "desc" },
      take: 25,
    }),
    prisma.pipelineJob.findMany({
      select: {
        id: true,
        submissionId: true,
        status: true,
        provider: true,
        attemptCount: true,
        maxAttempts: true,
        lastError: true,
        nextRunAt: true,
        createdAt: true,
        updatedAt: true,
        completedAt: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 12,
    }),
    prisma.evidence.findMany({
      where: { retrievalStatus: { in: ["FETCH_FAILED", "DISCOVERED_UNRETRIEVED"] } },
      select: {
        id: true,
        claimId: true,
        sourceName: true,
        retrievalStatus: true,
        httpStatus: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.pipelineRun.groupBy({
      by: ["step"],
      where: { status: "FAILED" },
      _count: { _all: true },
    }),
  ]);

  const counts = {
    PENDING: 0,
    RUNNING: 0,
    COMPLETED: 0,
    FAILED: 0,
    DEAD_LETTER: 0,
    totalRetries: 0,
  };
  for (const g of jobGroups) {
    const c = g._count?._all ?? 0;
    if (counts[g.status] !== undefined) counts[g.status] = c;
    const attempts = g._sum?.attemptCount ?? 0;
    counts.totalRetries += Math.max(0, attempts - c);
  }

  let durationSumMs = 0;
  let durationCount = 0;
  const formattedRuns = recentRuns.map((r) => {
    const durationMs =
      r.finishedAt && r.startedAt
        ? Math.max(0, new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime())
        : null;
    if (durationMs !== null && r.status === "COMPLETED") {
      durationSumMs += durationMs;
      durationCount++;
    }
    return {
      ...r,
      durationMs,
      error: sanitizeErrorSummary(r.error),
    };
  });

  return {
    counts: {
      pending: counts.PENDING,
      running: counts.RUNNING,
      completed: counts.COMPLETED,
      failed: counts.FAILED,
      deadLetter: counts.DEAD_LETTER,
      totalRetries: counts.totalRetries,
      avgDurationMs: durationCount > 0 ? Math.round(durationSumMs / durationCount) : null,
      evidenceFailures: evidenceFailures.length,
    },
    failureDistribution: pipelineFailureByStep.map((s) => ({
      step: s.step,
      count: s._count?._all ?? 0,
    })),
    recentJobs: recentJobs.map((j) => ({
      ...j,
      lastError: sanitizeErrorSummary(j.lastError),
    })),
    recentRuns: formattedRuns,
    evidenceFailures,
  };
}

/**
 * Paginated PipelineJob list for /admin/monitoring.
 */
export async function listAdminMonitoringJobs({
  status = "ALL",
  submissionId = "",
  page = 1,
  limit = 20,
} = {}) {
  const safePage = toPositiveInt(page, 1, 1000);
  const safeLimit = toPositiveInt(limit, 20, 100);

  const where = {};
  if (status && status !== "ALL") where.status = status;
  if (submissionId) where.submissionId = submissionId;

  const [total, jobs] = await Promise.all([
    prisma.pipelineJob.count({ where }),
    prisma.pipelineJob.findMany({
      where,
      select: {
        id: true,
        submissionId: true,
        status: true,
        provider: true,
        attemptCount: true,
        maxAttempts: true,
        nextRunAt: true,
        lockedAt: true,
        lastError: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
        submission: {
          select: { id: true, type: true, status: true },
        },
      },
      orderBy: { updatedAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
  ]);

  return {
    jobs: jobs.map((j) => ({
      ...j,
      lastError: sanitizeErrorSummary(j.lastError),
    })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}

/**
 * Detailed inspection of a single PipelineJob and its PipelineRun attempts.
 */
export async function getAdminMonitoringJobDetail(jobId) {
  if (!jobId || typeof jobId !== "string") return null;

  const job = await prisma.pipelineJob.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      submissionId: true,
      idempotencyKey: true,
      status: true,
      provider: true,
      attemptCount: true,
      maxAttempts: true,
      nextRunAt: true,
      lockedAt: true,
      lastError: true,
      completedAt: true,
      createdAt: true,
      updatedAt: true,
      submission: {
        select: {
          id: true,
          type: true,
          status: true,
          createdAt: true,
          pipelineRuns: {
            select: {
              id: true,
              step: true,
              attempt: true,
              status: true,
              startedAt: true,
              finishedAt: true,
              error: true,
              promptVersion: true,
            },
            orderBy: [{ attempt: "asc" }, { startedAt: "asc" }],
          },
        },
      },
    },
  });

  if (!job) return null;

  return {
    ...job,
    lastError: sanitizeErrorSummary(job.lastError),
    submission: job.submission
      ? {
          ...job.submission,
          pipelineRuns: (job.submission.pipelineRuns || []).map((r) => ({
            ...r,
            error: sanitizeErrorSummary(r.error),
          })),
        }
      : null,
  };
}

/**
 * Safely retries an eligible FAILED or DEAD_LETTER PipelineJob via database transaction
 * and logs an AuditLog event. Rejects RUNNING/COMPLETED/PENDING jobs.
 */
export async function retryFailedPipelineJob({
  actorUser,
  jobId,
  clientIp = "127.0.0.1",
}) {
  if (!actorUser || actorUser.role !== "ADMIN" || actorUser.status !== "ACTIVE") {
    return { status: 403, error: { code: "FORBIDDEN", message: "Active ADMIN role required." } };
  }

  return prisma.$transaction(async (tx) => {
    const job = await tx.pipelineJob.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        submissionId: true,
        status: true,
        attemptCount: true,
        maxAttempts: true,
      },
    });

    if (!job) {
      return { status: 404, error: { code: "NOT_FOUND", message: "Pipeline job not found." } };
    }

    if (!["FAILED", "DEAD_LETTER"].includes(job.status)) {
      return {
        status: 409,
        error: {
          code: "JOB_NOT_RETRYABLE",
          message: `Only FAILED or DEAD_LETTER jobs can be retried (current status: ${job.status}).`,
        },
      };
    }

    const nextMaxAttempts = Math.max(job.maxAttempts, job.attemptCount + 1);
    const updatedJob = await tx.pipelineJob.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        nextRunAt: new Date(),
        lockedAt: null,
        lockOwner: null,
        maxAttempts: nextMaxAttempts,
      },
      select: {
        id: true,
        submissionId: true,
        status: true,
        attemptCount: true,
        maxAttempts: true,
        nextRunAt: true,
        updatedAt: true,
      },
    });

    await tx.submission.updateMany({
      where: { id: job.submissionId, status: "FAILED" },
      data: { status: "RECEIVED" },
    });

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: actorUser.id,
        event: "ADMIN_JOB_RETRY_TRIGGERED",
        entity: "PipelineJob",
        entityId: job.id,
        metadata: {
          actorId: actorUser.id,
          actorEmail: actorUser.email,
          jobId: job.id,
          submissionId: job.submissionId,
          previousStatus: job.status,
          attemptCount: job.attemptCount,
          nextMaxAttempts,
          ip: clientIp,
        },
      },
    });

    return { status: 200, data: updatedJob };
  });
}
