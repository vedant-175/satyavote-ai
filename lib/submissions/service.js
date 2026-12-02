import { prisma } from "@/lib/db/prisma";
import { readStoredImageBuffer } from "@/lib/security/storage";
import { enqueuePipelineJob } from "@/lib/pipeline/queue";

const REVIEWABLE_OR_PUBLIC_STATUSES = new Set([
  "AI_SUGGESTED",
  "IN_REVIEW",
  "ESCALATED",
  "PUBLISHED",
  "REJECTED",
]);

async function fetchClaimV2MetadataMap(claimIds = []) {
  const map = new Map();
  if (!claimIds || claimIds.length === 0) return map;

  try {
    const logs = await prisma.auditLog.findMany({
      where: {
        entity: "Claim",
        entityId: { in: claimIds },
        event: "CLAIM_V2_ASSESSMENT",
      },
      select: { entityId: true, metadata: true },
      orderBy: { createdAt: "desc" },
    });
    for (const log of logs) {
      if (!map.has(log.entityId) && log.metadata) {
        map.set(log.entityId, log.metadata);
      }
    }
  } catch {
    // Non-fatal fallback if audit metadata unavailable
  }
  return map;
}

function hydrateEvidenceV2(ev) {
  const v2 = ev.rawJson && typeof ev.rawJson === "object" ? ev.rawJson.v2Assessment || null : null;
  const { rawJson, ...restEv } = ev;
  return {
    ...restEv,
    v2Assessment: v2,
  };
}

export function buildPublicSubmissionProjection(submission, v2MetadataMap = new Map(), isAuthenticated = false) {
  const publishedClaims = (submission.claims || [])
    .filter((c) => c.publishedAt !== null && c.finalVerdict !== null)
    .map((c) => {
      const meta = v2MetadataMap.get(c.id) || null;
      return {
        id: c.id,
        text: c.text,
        originalText: c.originalText,
        language: c.language,
        checkable: c.checkable,
        finalVerdict: c.finalVerdict,
        finalNote: c.finalNote,
        publishedAt: c.publishedAt,
        usedEvidenceIds: c.usedEvidenceIds || [],
        topic: c.topic,
        state: c.state,
        repeatCount: c.repeatCount,
        supportCount: c._count?.supports ?? 0,
        userSupported: Array.isArray(c.supports) && c.supports.length > 0,
        v2Metadata: meta
          ? {
              claimType: meta.claimType || "FACTUAL",
              entities: meta.entities || [],
              arbitrationCategory: meta.arbitrationCategory || c.finalVerdict,
              conflicts: meta.conflicts || null,
              limitations: meta.limitations || [],
              confidenceMeta: meta.confidenceMeta || null,
              translationMeta: meta.translationMeta || null,
            }
          : null,
        evidence: (c.evidence || []).map((ev) => {
          const v2 = ev.rawJson && typeof ev.rawJson === "object" ? ev.rawJson.v2Assessment || null : null;
          return {
            id: ev.id,
            kind: ev.kind,
            sourceName: ev.sourceName,
            url: ev.url,
            canonicalUrl: ev.canonicalUrl,
            actualHostname: ev.actualHostname,
            publisher: ev.publisher,
            title: ev.title,
            snippet: ev.exactPassage || ev.snippet,
            stance: ev.stance,
            retrievedAt: ev.retrievedAt,
            publicationTimestamp: ev.publicationTimestamp,
            contentHash: ev.contentHash,
            retrievalStatus: ev.retrievalStatus,
            sourceAuthority: ev.sourceAuthority,
            relevanceScore: ev.relevanceScore,
            isIndependent: ev.isIndependent,
            v2Assessment: v2,
          };
        }),
      };
    });

  return {
    id: submission.id,
    type: submission.type,
    language: submission.language,
    status: submission.status,
    createdAt: submission.createdAt,
    isAuthenticated: Boolean(isAuthenticated),
    claims: publishedClaims,
  };
}

export function buildAuthorizedSubmissionProjection(
  submission,
  includeInternalRuns = false,
  v2MetadataMap = new Map(),
  isAuthenticated = false
) {
  const hydratedClaims = (submission.claims || []).map((c) => {
    const { supports, ...restClaim } = c;
    return {
      ...restClaim,
      supportCount: c._count?.supports ?? 0,
      userSupported: Array.isArray(supports) && supports.length > 0,
      v2Metadata: v2MetadataMap.get(c.id) || null,
      evidence: (c.evidence || []).map(hydrateEvidenceV2),
    };
  });

  const activeDuplicate = (submission.duplicateLinks || []).find((d) => d.status !== "UNLINKED") || null;

  return {
    id: submission.id,
    type: submission.type,
    rawText: submission.rawText,
    url: submission.url,
    hasImage: Boolean(submission.imageStorageKey || submission.imageUrl),
    imageAccessUrl: submission.imageStorageKey
      ? `/api/submissions/${submission.id}/image`
      : submission.imageUrl || null,
    imageMimeType: submission.imageMimeType || null,
    language: submission.language,
    status: submission.status,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    isAuthenticated: Boolean(isAuthenticated),
    claims: hydratedClaims,
    linkedDuplicate: activeDuplicate
      ? {
          id: activeDuplicate.id,
          status: activeDuplicate.status,
          matchType: activeDuplicate.matchType,
          similarityScore: activeDuplicate.similarityScore,
          matchReason: activeDuplicate.matchReason,
          canonicalClaim: activeDuplicate.canonicalClaim
            ? {
                id: activeDuplicate.canonicalClaim.id,
                text: activeDuplicate.canonicalClaim.text,
                finalVerdict: activeDuplicate.canonicalClaim.finalVerdict,
                aiVerdict: activeDuplicate.canonicalClaim.aiVerdict,
                publishedAt: activeDuplicate.canonicalClaim.publishedAt,
                repeatCount: activeDuplicate.canonicalClaim.repeatCount,
                topic: activeDuplicate.canonicalClaim.topic,
                state: activeDuplicate.canonicalClaim.state,
                supportCount: activeDuplicate.canonicalClaim._count?.supports ?? 0,
                userSupported:
                  Array.isArray(activeDuplicate.canonicalClaim.supports) &&
                  activeDuplicate.canonicalClaim.supports.length > 0,
              }
            : null,
        }
      : null,
    imageAnalysis: submission.imageAnalysis
      ? {
          id: submission.imageAnalysis.id,
          ocrText: submission.imageAnalysis.ocrText,
          exifJson: submission.imageAnalysis.exifJson,
          reverseSearchJson: submission.imageAnalysis.reverseSearchJson,
          aiGeneratedScore: submission.imageAnalysis.aiGeneratedScore,
          perceptualHash: submission.imageAnalysis.perceptualHash,
          flags: submission.imageAnalysis.flags,
        }
      : null,
    ...(includeInternalRuns
      ? {
          pipelineRuns: (submission.pipelineRuns || []).map((r) => ({
            id: r.id,
            step: r.step,
            attempt: r.attempt,
            status: r.status,
            startedAt: r.startedAt,
            finishedAt: r.finishedAt,
            error: r.error,
            promptVersion: r.promptVersion,
          })),
        }
      : {}),
  };
}

export async function fetchSubmissionV2MetadataBySubmissionId(submissionId) {
  const map = new Map();
  if (!submissionId || typeof submissionId !== "string") return map;
  try {
    const rows = await prisma.$queryRaw`
      SELECT a."entityId", a."metadata"
      FROM "AuditLog" a
      INNER JOIN "Claim" c ON c."id" = a."entityId"
      WHERE c."submissionId" = ${submissionId}
        AND a."entity" = 'Claim'
        AND a."event" = 'CLAIM_V2_ASSESSMENT'
      ORDER BY a."createdAt" DESC
    `;
    for (const row of rows || []) {
      if (row?.entityId && !map.has(row.entityId) && row.metadata) {
        map.set(row.entityId, row.metadata);
      }
    }
  } catch {
    // Non-fatal fallback if audit metadata unavailable
  }
  return map;
}

export async function fetchSubmissionForAuthorizedDetail(id, userId = null) {
  if (!id || typeof id !== "string") return null;

  const [
    submission,
    claims,
    evidenceList,
    supportCounts,
    userSupports,
    duplicateLinks,
    imageAnalysis,
    pipelineRuns,
  ] = await Promise.all([
    prisma.submission.findUnique({ where: { id } }),
    prisma.claim.findMany({
      where: { submissionId: id },
      select: {
        id: true,
        submissionId: true,
        text: true,
        originalText: true,
        language: true,
        checkable: true,
        aiVerdict: true,
        aiConfidence: true,
        aiReasoning: true,
        finalVerdict: true,
        finalNote: true,
        reviewedById: true,
        publishedAt: true,
        matchedClaimId: true,
        similarityScore: true,
        repeatCount: true,
        topic: true,
        state: true,
        createdAt: true,
        updatedAt: true,
        usedEvidenceIds: true,
        version: true,
        isDemo: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.evidence.findMany({
      where: { claim: { submissionId: id } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.claimSupport.groupBy({
      by: ["claimId"],
      where: { claim: { submissionId: id } },
      _count: { _all: true },
    }),
    userId
      ? prisma.claimSupport.findMany({
          where: { userId, claim: { submissionId: id } },
          select: { claimId: true },
        })
      : Promise.resolve([]),
    prisma.duplicateClaim.findMany({
      where: { originalSubmissionId: id },
      include: {
        canonicalClaim: {
          select: {
            id: true,
            text: true,
            finalVerdict: true,
            aiVerdict: true,
            publishedAt: true,
            repeatCount: true,
            topic: true,
            state: true,
            _count: { select: { supports: true } },
            ...(userId
              ? { supports: { where: { userId }, select: { id: true } } }
              : {}),
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.imageAnalysis.findUnique({ where: { submissionId: id } }),
    prisma.pipelineRun.findMany({
      where: { submissionId: id },
      orderBy: [{ attempt: "asc" }, { startedAt: "asc" }],
    }),
  ]);

  if (!submission) return null;

  const evidenceByClaim = new Map();
  for (const ev of evidenceList) {
    const arr = evidenceByClaim.get(ev.claimId) || [];
    arr.push(ev);
    evidenceByClaim.set(ev.claimId, arr);
  }

  const supportCountMap = new Map(
    supportCounts.map((s) => [s.claimId, s._count?._all ?? 0])
  );
  const supportedSet = new Set((userSupports || []).map((s) => s.claimId));

  return {
    ...submission,
    claims: claims.map((c) => ({
      ...c,
      evidence: evidenceByClaim.get(c.id) || [],
      _count: { supports: supportCountMap.get(c.id) ?? 0 },
      ...(userId ? { supports: supportedSet.has(c.id) ? [{ id: c.id }] : [] } : {}),
    })),
    duplicateLinks,
    imageAnalysis,
    pipelineRuns,
  };
}

async function hydrateSubmissionV2AndSupports(submission, userId, preloadedV2Map, preloadedUserId) {
  const claims = submission?.claims || [];
  const claimIds = claims.map((c) => c.id);
  const supportTargetIds = [...claimIds];
  for (const link of submission?.duplicateLinks || []) {
    if (link?.canonicalClaim?.id) {
      supportTargetIds.push(link.canonicalClaim.id);
    }
  }

  const hasInlineSupports =
    preloadedUserId !== undefined && preloadedUserId === (userId || null);
  const needSupportsFetch = Boolean(userId) && supportTargetIds.length > 0 && !hasInlineSupports;
  const needV2Fetch = preloadedV2Map === undefined && claimIds.length > 0;

  if (!needSupportsFetch && !needV2Fetch) {
    return preloadedV2Map || new Map();
  }

  const [v2Map, supportRows] = await Promise.all([
    needV2Fetch ? fetchClaimV2MetadataMap(claimIds) : Promise.resolve(preloadedV2Map || new Map()),
    needSupportsFetch
      ? prisma.claimSupport
          .findMany({
            where: { userId, claimId: { in: supportTargetIds } },
            select: { claimId: true },
          })
          .catch(() => [])
      : Promise.resolve(null),
  ]);

  if (Array.isArray(supportRows)) {
    const supportedSet = new Set(supportRows.map((r) => r.claimId));
    for (const c of claims) {
      c.supports = supportedSet.has(c.id) ? [{ id: c.id }] : [];
    }
    for (const link of submission?.duplicateLinks || []) {
      if (link?.canonicalClaim?.id) {
        link.canonicalClaim.supports = supportedSet.has(link.canonicalClaim.id)
          ? [{ id: link.canonicalClaim.id }]
          : [];
      }
    }
  }

  return v2Map;
}

/**
 * Authorized submission detail lookup (called by GET /api/submissions/[id] & integration tests).
 */
export async function getAuthorizedSubmissionDetail({
  id,
  user,
  preloadedSubmission,
  preloadedV2Map,
  preloadedUserId,
  onScheduleRecovery,
}) {
  if (!id || typeof id !== "string") {
    return { status: 400, error: { code: "BAD_REQUEST", message: "Missing or invalid submission ID." } };
  }

  const submission =
    preloadedSubmission !== undefined
      ? preloadedSubmission
      : await fetchSubmissionForAuthorizedDetail(id, user?.id || null);
  const effectivePreloadedUserId =
    preloadedSubmission !== undefined ? preloadedUserId : user?.id || null;

  if (!user) {
    if (submission && submission.status === "PUBLISHED") {
      const v2Map = await hydrateSubmissionV2AndSupports(
        submission,
        null,
        preloadedV2Map,
        effectivePreloadedUserId
      );
      return { status: 200, data: buildPublicSubmissionProjection(submission, v2Map, false) };
    }
    return {
      status: 401,
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required to access private or pending submissions.",
      },
    };
  }

  if (!submission) {
    return { status: 404, error: { code: "NOT_FOUND", message: "Submission not found or not accessible." } };
  }

  const isOwner = Boolean(submission.submitterId && submission.submitterId === user.id);
  const isReviewerEligible =
    user.role === "REVIEWER" && REVIEWABLE_OR_PUBLIC_STATUSES.has(submission.status);
  const isPublished = submission.status === "PUBLISHED";

  if (user.role === "SUBMITTER" && !isOwner && !isPublished) {
    return { status: 404, error: { code: "NOT_FOUND", message: "Submission not found or not accessible." } };
  }

  if (user.role === "REVIEWER" && !isReviewerEligible && !isOwner) {
    return {
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Reviewers can access submissions only once they enter the verification review workflow.",
      },
    };
  }

  const v2Map = await hydrateSubmissionV2AndSupports(
    submission,
    user.id,
    preloadedV2Map,
    effectivePreloadedUserId
  );

  if (!isOwner && !isReviewerEligible && isPublished) {
    return { status: 200, data: buildPublicSubmissionProjection(submission, v2Map, Boolean(user)) };
  }

  const ageMs = Date.now() - new Date(submission.createdAt).getTime();
  const updatedAgeMs = Date.now() - new Date(submission.updatedAt).getTime();
  const needsRecovery =
    (submission.status === "RECEIVED" && ageMs > 5000) ||
    (submission.status === "PROCESSING" && updatedAgeMs > 3 * 60 * 1000);

  if (needsRecovery && isOwner && typeof onScheduleRecovery === "function") {
    enqueuePipelineJob(submission.id, { requestedBy: user.id })
      .then((queued) => {
        if (queued.provider === "POSTGRES_QUEUE" && queued.job?.id) {
          onScheduleRecovery(queued.job.id);
        }
      })
      .catch(() => {});
  }

  return {
    status: 200,
    data: buildAuthorizedSubmissionProjection(submission, isOwner || isReviewerEligible, v2Map, Boolean(user)),
  };
}

/**
 * Authorized private submission image access lookup.
 */
export async function getAuthorizedSubmissionImage({ id, user }) {
  if (!user) {
    return { status: 401, error: { code: "UNAUTHORIZED", message: "Authentication required." } };
  }

  const submission = await prisma.submission.findUnique({
    where: { id },
    select: {
      id: true,
      submitterId: true,
      status: true,
      imageStorageKey: true,
      imageMimeType: true,
    },
  });

  if (!submission || !submission.imageStorageKey) {
    return { status: 404, error: { code: "NOT_FOUND", message: "Image resource not found or not accessible." } };
  }

  const isOwner = submission.submitterId === user.id;
  const isReviewerAllowed =
    user.role === "REVIEWER" && REVIEWABLE_OR_PUBLIC_STATUSES.has(submission.status);
  const isAdminAllowed = user.role === "ADMIN";

  if (!isOwner && !isReviewerAllowed && !isAdminAllowed) {
    return { status: 404, error: { code: "NOT_FOUND", message: "Image resource not found or not accessible." } };
  }

  const { buffer, mimeType } = await readStoredImageBuffer(submission.imageStorageKey);
  return {
    status: 200,
    buffer,
    mimeType: submission.imageMimeType || mimeType || "application/octet-stream",
  };
}

/**
 * Authorized, role-scoped submission list query.
 */
export async function getAuthorizedSubmissionsList({ user, page = 1, limit = 15 }) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 15));

  const where = {};
  if (user.role === "REVIEWER") {
    where.status = { in: ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED", "PUBLISHED", "REJECTED"] };
  } else {
    where.submitterId = user.id;
  }

  const [total, submissions] = await Promise.all([
    prisma.submission.count({ where }),
    prisma.submission.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      select: {
        id: true,
        type: true,
        status: true,
        language: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { claims: true } },
      },
    }),
  ]);

  return {
    submissions,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
  };
}
