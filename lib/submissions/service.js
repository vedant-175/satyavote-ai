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

export function buildPublicSubmissionProjection(submission) {
  const publishedClaims = (submission.claims || [])
    .filter((c) => c.publishedAt !== null && c.finalVerdict !== null)
    .map((c) => ({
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
      evidence: (c.evidence || []).map((ev) => ({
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
      })),
    }));

  return {
    id: submission.id,
    type: submission.type,
    language: submission.language,
    status: submission.status,
    createdAt: submission.createdAt,
    claims: publishedClaims,
  };
}

export function buildAuthorizedSubmissionProjection(submission, includeInternalRuns = false) {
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
    claims: submission.claims,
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
        include: { evidence: true },
        orderBy: { createdAt: "asc" },
      },
      imageAnalysis: true,
      pipelineRuns: {
        orderBy: [{ attempt: "asc" }, { startedAt: "asc" }],
      },
    },
  });

  if (!user) {
    if (submission && submission.status === "PUBLISHED") {
      return { status: 200, data: buildPublicSubmissionProjection(submission) };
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

  const isAdmin = user.role === "ADMIN";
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

  if (!isAdmin && !isOwner && !isReviewerEligible && isPublished) {
    return { status: 200, data: buildPublicSubmissionProjection(submission) };
  }

  const ageMs = Date.now() - new Date(submission.createdAt).getTime();
  const updatedAgeMs = Date.now() - new Date(submission.updatedAt).getTime();
  const needsRecovery =
    (submission.status === "RECEIVED" && ageMs > 5000) ||
    (submission.status === "PROCESSING" && updatedAgeMs > 3 * 60 * 1000);

  if (needsRecovery && (isOwner || isAdmin) && typeof onScheduleRecovery === "function") {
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
    data: buildAuthorizedSubmissionProjection(submission, isOwner || isReviewerEligible || isAdmin),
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
  const isAdmin = user.role === "ADMIN";
  const isReviewerAllowed =
    user.role === "REVIEWER" && REVIEWABLE_OR_PUBLIC_STATUSES.has(submission.status);

  if (!isOwner && !isAdmin && !isReviewerAllowed) {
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
  if (user.role === "SUBMITTER") {
    where.submitterId = user.id;
  } else if (user.role === "REVIEWER") {
    where.status = { in: ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED", "PUBLISHED", "REJECTED"] };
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
