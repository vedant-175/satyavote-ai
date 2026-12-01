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
  return {
    ...ev,
    v2Assessment: v2,
  };
}

export function buildPublicSubmissionProjection(submission, v2MetadataMap = new Map()) {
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
    claims: publishedClaims,
  };
}

export function buildAuthorizedSubmissionProjection(submission, includeInternalRuns = false, v2MetadataMap = new Map()) {
  const hydratedClaims = (submission.claims || []).map((c) => ({
    ...c,
    supportCount: c._count?.supports ?? 0,
    v2Metadata: v2MetadataMap.get(c.id) || null,
    evidence: (c.evidence || []).map(hydrateEvidenceV2),
  }));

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

/**
 * Authorized submission detail lookup (called by GET /api/submissions/[id] & integration tests).
 */
export async function getAuthorizedSubmissionDetail({ id, user, onScheduleRecovery }) {
  if (!id || typeof id !== "string") {
    return { status: 400, error: { code: "BAD_REQUEST", message: "Missing or invalid submission ID." } };
  }

  const submission = await prisma.submission.findUnique({
    where: { id },
    include: {
      claims: {
        include: {
          evidence: true,
          _count: { select: { supports: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      duplicateLinks: {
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
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      imageAnalysis: true,
      pipelineRuns: {
        orderBy: [{ attempt: "asc" }, { startedAt: "asc" }],
      },
    },
  });

  const v2Map = submission
    ? await fetchClaimV2MetadataMap((submission.claims || []).map((c) => c.id))
    : new Map();

  if (!user) {
    if (submission && submission.status === "PUBLISHED") {
      return { status: 200, data: buildPublicSubmissionProjection(submission, v2Map) };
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

  if (!isOwner && !isReviewerEligible && isPublished) {
    return { status: 200, data: buildPublicSubmissionProjection(submission, v2Map) };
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
    data: buildAuthorizedSubmissionProjection(submission, isOwner || isReviewerEligible, v2Map),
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

  if (!isOwner && !isReviewerAllowed) {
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
