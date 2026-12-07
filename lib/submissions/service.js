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
  const v2 =
    ev.v2Assessment !== undefined
      ? ev.v2Assessment
      : ev.rawJson && typeof ev.rawJson === "object"
      ? ev.rawJson.v2Assessment || null
      : null;
  const { rawJson, v2Assessment: _ignored, ...restEv } = ev;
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
          const v2 =
            ev.v2Assessment !== undefined
              ? ev.v2Assessment
              : ev.rawJson && typeof ev.rawJson === "object"
              ? ev.rawJson.v2Assessment || null
              : null;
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

function toDateOrNull(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Fetches Submission + Claims + Evidence + Support Counts + DuplicateLinks + ImageAnalysis + PipelineRuns + V2 AuditMetadata
 * in ONE PostgreSQL query instead of 9 parallel queries, avoiding PgBouncer saturation and extra network RTTs.
 */
export async function fetchSubmissionDetailBundle(id, userId = null) {
  if (!id || typeof id !== "string") return { submission: null, v2Map: new Map() };

  const [row] = await prisma.$queryRaw`
    SELECT json_build_object(
      'submission', row_to_json(s),
      'claims', COALESCE((
        SELECT json_agg(
          json_build_object(
            'claim', json_build_object(
              'id', c.id,
              'submissionId', c."submissionId",
              'text', c.text,
              'originalText', c."originalText",
              'language', c.language,
              'checkable', c.checkable,
              'aiVerdict', c."aiVerdict",
              'aiConfidence', c."aiConfidence",
              'aiReasoning', c."aiReasoning",
              'finalVerdict', c."finalVerdict",
              'finalNote', c."finalNote",
              'reviewedById', c."reviewedById",
              'publishedAt', c."publishedAt",
              'matchedClaimId', c."matchedClaimId",
              'similarityScore', c."similarityScore",
              'repeatCount', c."repeatCount",
              'topic', c.topic,
              'state', c.state,
              'createdAt', c."createdAt",
              'updatedAt', c."updatedAt",
              'usedEvidenceIds', c."usedEvidenceIds",
              'version', c.version,
              'isDemo', c."isDemo"
            ),
            'evidence', COALESCE((
              SELECT json_agg(
                json_build_object(
                  'id', e.id,
                  'claimId', e."claimId",
                  'kind', e.kind,
                  'sourceName', e."sourceName",
                  'url', e.url,
                  'title', e.title,
                  'snippet', e.snippet,
                  'stance', e.stance,
                  'retrievedAt', e."retrievedAt",
                  'createdAt', e."createdAt",
                  'originalUrl', e."originalUrl",
                  'canonicalUrl', e."canonicalUrl",
                  'actualHostname', e."actualHostname",
                  'publisher', e.publisher,
                  'sourceCategory', e."sourceCategory",
                  'exactPassage', e."exactPassage",
                  'publicationTimestamp', e."publicationTimestamp",
                  'contentHash', e."contentHash",
                  'retrievalStatus', e."retrievalStatus",
                  'retrievalMethod', e."retrievalMethod",
                  'httpStatus', e."httpStatus",
                  'contentType', e."contentType",
                  'sourceAuthority', e."sourceAuthority",
                  'relevanceScore', e."relevanceScore",
                  'isIndependent', e."isIndependent",
                  'reusedFromClaimId', e."reusedFromClaimId",
                  'v2Assessment', CASE WHEN e."rawJson" IS NOT NULL THEN e."rawJson"->'v2Assessment' ELSE NULL END
                )
                ORDER BY e."createdAt" ASC
              )
              FROM "Evidence" e WHERE e."claimId" = c.id
            ), '[]'::json),
            'supportCount', (SELECT COUNT(*)::int FROM "ClaimSupport" cs WHERE cs."claimId" = c.id),
            'userSupported', CASE WHEN ${userId}::text IS NULL THEN false ELSE EXISTS(
              SELECT 1 FROM "ClaimSupport" cs2 WHERE cs2."claimId" = c.id AND cs2."userId" = ${userId}::text
            ) END
          )
          ORDER BY c."createdAt" ASC
        )
        FROM "Claim" c WHERE c."submissionId" = s.id
      ), '[]'::json),
      'duplicateLinks', COALESCE((
        SELECT json_agg(
          json_build_object(
            'id', d.id,
            'originalSubmissionId', d."originalSubmissionId",
            'canonicalClaimId', d."canonicalClaimId",
            'status', d.status,
            'matchType', d."matchType",
            'similarityScore', d."similarityScore",
            'matchReason', d."matchReason",
            'createdAt', d."createdAt",
            'canonicalClaim', (
              SELECT json_build_object(
                'id', cc.id,
                'text', cc.text,
                'finalVerdict', cc."finalVerdict",
                'aiVerdict', cc."aiVerdict",
                'publishedAt', cc."publishedAt",
                'repeatCount', cc."repeatCount",
                'topic', cc.topic,
                'state', cc.state,
                'supportCount', (SELECT COUNT(*)::int FROM "ClaimSupport" ccs WHERE ccs."claimId" = cc.id),
                'userSupported', CASE WHEN ${userId}::text IS NULL THEN false ELSE EXISTS(
                  SELECT 1 FROM "ClaimSupport" ccs2 WHERE ccs2."claimId" = cc.id AND ccs2."userId" = ${userId}::text
                ) END
              )
              FROM "Claim" cc WHERE cc.id = d."canonicalClaimId"
            )
          )
          ORDER BY d."createdAt" DESC
        )
        FROM "DuplicateClaim" d WHERE d."originalSubmissionId" = s.id
      ), '[]'::json),
      'imageAnalysis', (SELECT row_to_json(ia) FROM "ImageAnalysis" ia WHERE ia."submissionId" = s.id),
      'pipelineRuns', COALESCE((
        SELECT json_agg(pr ORDER BY pr."attempt" ASC, pr."startedAt" ASC)
        FROM "PipelineRun" pr WHERE pr."submissionId" = s.id
      ), '[]'::json),
      'v2Meta', COALESCE((
        SELECT json_agg(json_build_object('entityId', a."entityId", 'metadata', a."metadata") ORDER BY a."createdAt" DESC)
        FROM "AuditLog" a
        INNER JOIN "Claim" c ON c.id = a."entityId"
        WHERE c."submissionId" = s.id
          AND a."entity" = 'Claim'
          AND a."event" = 'CLAIM_V2_ASSESSMENT'
      ), '[]'::json)
    ) AS payload
    FROM "Submission" s
    WHERE s.id = ${id}
  `;

  const payload = row?.payload;
  if (!payload?.submission) {
    return { submission: null, v2Map: new Map() };
  }

  const sub = payload.submission;
  sub.createdAt = toDateOrNull(sub.createdAt);
  sub.updatedAt = toDateOrNull(sub.updatedAt);

  const claims = (payload.claims || []).map((entry) => {
    const c = entry.claim;
    c.publishedAt = toDateOrNull(c.publishedAt);
    c.createdAt = toDateOrNull(c.createdAt);
    c.updatedAt = toDateOrNull(c.updatedAt);
    c.evidence = (entry.evidence || []).map((ev) => ({
      ...ev,
      retrievedAt: toDateOrNull(ev.retrievedAt),
      publicationTimestamp: toDateOrNull(ev.publicationTimestamp),
      createdAt: toDateOrNull(ev.createdAt),
    }));
    c._count = { supports: entry.supportCount ?? 0 };
    if (userId) {
      c.supports = entry.userSupported ? [{ id: c.id }] : [];
    }
    return c;
  });

  const duplicateLinks = (payload.duplicateLinks || []).map((dl) => {
    const cc = dl.canonicalClaim;
    if (cc) {
      cc.publishedAt = toDateOrNull(cc.publishedAt);
      cc._count = { supports: cc.supportCount ?? 0 };
      if (userId) {
        cc.supports = cc.userSupported ? [{ id: cc.id }] : [];
      }
      delete cc.supportCount;
      delete cc.userSupported;
    }
    return {
      ...dl,
      createdAt: toDateOrNull(dl.createdAt),
    };
  });

  const imageAnalysis = payload.imageAnalysis
    ? {
        ...payload.imageAnalysis,
        createdAt: toDateOrNull(payload.imageAnalysis.createdAt),
      }
    : null;

  const pipelineRuns = (payload.pipelineRuns || []).map((r) => ({
    ...r,
    startedAt: toDateOrNull(r.startedAt),
    finishedAt: toDateOrNull(r.finishedAt),
  }));

  const v2Map = new Map();
  for (const m of payload.v2Meta || []) {
    if (m?.entityId && !v2Map.has(m.entityId) && m.metadata) {
      v2Map.set(m.entityId, m.metadata);
    }
  }

  return {
    submission: {
      ...sub,
      claims,
      duplicateLinks,
      imageAnalysis,
      pipelineRuns,
    },
    v2Map,
  };
}

export async function fetchSubmissionForAuthorizedDetail(id, userId = null) {
  const { submission } = await fetchSubmissionDetailBundle(id, userId);
  return submission;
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

  let submission = preloadedSubmission;
  let effectiveV2Map = preloadedV2Map;
  let effectivePreloadedUserId = preloadedSubmission !== undefined ? preloadedUserId : user?.id || null;

  if (submission === undefined) {
    const bundle = await fetchSubmissionDetailBundle(id, user?.id || null);
    submission = bundle.submission;
    if (effectiveV2Map === undefined) {
      effectiveV2Map = bundle.v2Map;
    }
  }

  if (!user) {
    if (submission && submission.status === "PUBLISHED") {
      const v2Map = await hydrateSubmissionV2AndSupports(
        submission,
        null,
        effectiveV2Map,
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
    effectiveV2Map,
    effectivePreloadedUserId
  );

  if (!isOwner && !isReviewerEligible && isPublished) {
    return { status: 200, data: buildPublicSubmissionProjection(submission, v2Map, Boolean(user)) };
  }

  const ageMs = Date.now() - new Date(submission.createdAt).getTime();
  const updatedAgeMs = Date.now() - new Date(submission.updatedAt).getTime();
  const isStaleProcessing =
    submission.status === "PROCESSING" && updatedAgeMs > 90 * 1000;
  const needsRecovery =
    (submission.status === "RECEIVED" && ageMs > 5000) || isStaleProcessing;

  if (needsRecovery && isOwner && typeof onScheduleRecovery === "function") {
    enqueuePipelineJob(submission.id, { requestedBy: user.id, force: isStaleProcessing })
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
