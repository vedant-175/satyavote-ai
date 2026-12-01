import { prisma } from "@/lib/db/prisma";
import { enqueuePipelineJob } from "@/lib/pipeline/queue";

const SUPPORT_ELIGIBLE_SUBMISSION_STATUSES = new Set([
  "PUBLISHED",
  "AI_SUGGESTED",
  "IN_REVIEW",
  "ESCALATED",
]);

/**
 * Validates that a claim exists, is checkable, and is accessible/eligible for community +1 support.
 * Rejects RECEIVED/PROCESSING/FAILED/REJECTED or uncheckable claims.
 */
export async function getEligibleClaimForSupport(claimId) {
  if (!claimId || typeof claimId !== "string" || claimId.length < 4) {
    return null;
  }

  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    select: {
      id: true,
      checkable: true,
      submission: {
        select: {
          id: true,
          status: true,
          submitterId: true,
          isDemo: true,
        },
      },
    },
  });

  if (!claim || !claim.checkable || !claim.submission) {
    return null;
  }

  if (!SUPPORT_ELIGIBLE_SUBMISSION_STATUSES.has(claim.submission.status)) {
    return null;
  }

  return claim;
}

/**
 * Retrieves current support count and authenticated user's support state for a claim in one query.
 */
export async function getClaimSupportStatus({ claimId, userId = null }) {
  if (!claimId || typeof claimId !== "string" || claimId.length < 4) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Claim not found or not eligible for support." },
    };
  }

  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    select: {
      id: true,
      checkable: true,
      submission: {
        select: {
          id: true,
          status: true,
        },
      },
      _count: {
        select: { supports: true },
      },
      ...(userId
        ? {
            supports: {
              where: { userId },
              select: { id: true },
            },
          }
        : {}),
    },
  });

  if (
    !claim ||
    !claim.checkable ||
    !claim.submission ||
    !SUPPORT_ELIGIBLE_SUBMISSION_STATUSES.has(claim.submission.status)
  ) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Claim not found or not eligible for support." },
    };
  }

  return {
    status: 200,
    data: {
      claimId,
      supportCount: claim._count?.supports ?? 0,
      userSupported: Array.isArray(claim.supports) && claim.supports.length > 0,
    },
  };
}

/**
 * Adds an idempotent +1 community support vote inside a transaction guarded by DB unique constraint (userId, claimId).
 * Never influences AI verdicts, confidence, or evidence scoring.
 */
export async function addClaimSupport({ claimId, userId, clientIp = "127.0.0.1" }) {
  if (!userId) {
    return { status: 401, error: { code: "UNAUTHORIZED", message: "Authentication required to support a claim." } };
  }

  const claim = await getEligibleClaimForSupport(claimId);
  if (!claim) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Claim not found or ineligible for community support." },
    };
  }

  let createdNew = false;

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.claimSupport.findUnique({
        where: { userId_claimId: { userId, claimId } },
        select: { id: true },
      });

      if (!existing) {
        await tx.claimSupport.create({
          data: { claimId, userId },
        });
        createdNew = true;
      }
    });
  } catch (err) {
    // Concurrent insert hitting DB unique constraint (P2002) is safe & idempotent
    if (err?.code !== "P2002") {
      throw err;
    }
    createdNew = false;
  }

  const supportCount = await prisma.claimSupport.count({ where: { claimId } });

  if (createdNew) {
    const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentVelocity = await prisma.claimSupport.count({
      where: { claimId, createdAt: { gte: tenMinsAgo } },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: userId,
        event: "CLAIM_SUPPORT_ADDED",
        entity: "Claim",
        entityId: claimId,
        metadata: {
          supportCount,
          suspiciousBurst: recentVelocity >= 15,
          recent10mCount: recentVelocity,
          ip: clientIp,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  return {
    status: 200,
    data: {
      claimId,
      supportCount,
      userSupported: true,
      alreadySupported: !createdNew,
    },
  };
}

/**
 * Withdraws a user's +1 community support vote cleanly and logs the audit trail.
 */
export async function removeClaimSupport({ claimId, userId, clientIp = "127.0.0.1" }) {
  if (!userId) {
    return { status: 401, error: { code: "UNAUTHORIZED", message: "Authentication required." } };
  }

  const claim = await getEligibleClaimForSupport(claimId);
  if (!claim) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Claim not found or ineligible." },
    };
  }

  const deleted = await prisma.claimSupport.deleteMany({
    where: { userId, claimId },
  });

  const supportCount = await prisma.claimSupport.count({ where: { claimId } });

  if (deleted.count > 0) {
    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: userId,
        event: "CLAIM_SUPPORT_WITHDRAWN",
        entity: "Claim",
        entityId: claimId,
        metadata: {
          supportCount,
          ip: clientIp,
          timestamp: new Date().toISOString(),
        },
      },
    });
  }

  return {
    status: 200,
    data: {
      claimId,
      supportCount,
      userSupported: false,
      removed: deleted.count > 0,
    },
  };
}

/**
 * Links a newly submitted duplicate claim to an existing canonical claim without creating a redundant
 * independent Claim record, preserving audit trail and optionally adding +1 community support.
 */
export async function linkSubmissionToCanonicalClaim({
  user,
  type = "TEXT",
  rawText = null,
  url = null,
  language = "en",
  canonicalClaimId,
  similarityScore = 0.85,
  matchType = "USER_LINKED",
  matchReason = "User linked submission to existing canonical claim.",
  alsoSupport = true,
  clientIp = "127.0.0.1",
}) {
  if (!user?.id) {
    return { status: 401, error: { code: "UNAUTHORIZED", message: "Authentication required." } };
  }

  const canonicalClaim = await getEligibleClaimForSupport(canonicalClaimId);
  if (!canonicalClaim) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Target canonical claim not found or ineligible." },
    };
  }

  const boundedScore = Math.max(0, Math.min(1, Number(similarityScore) || 0));
  const linkStatus = matchType === "HIGH_CONFIDENCE" ? "CONFIRMED_DUPLICATE" : "PENDING_CONFIRMATION";

  const txResult = await prisma.$transaction(async (tx) => {
    const newSubmission = await tx.submission.create({
      data: {
        type,
        rawText: rawText ? String(rawText).trim() : null,
        url: url ? String(url).trim() : null,
        language: language || "en",
        status: canonicalClaim.submission.status,
        submitterId: user.id,
        isDemo: canonicalClaim.submission.isDemo,
      },
    });

    const duplicateRecord = await tx.duplicateClaim.create({
      data: {
        originalSubmissionId: newSubmission.id,
        canonicalClaimId,
        similarityScore: boundedScore,
        matchType,
        matchReason: matchReason ? String(matchReason).slice(0, 400) : null,
        status: linkStatus,
      },
    });

    const updatedCanonical = await tx.claim.update({
      where: { id: canonicalClaimId },
      data: { repeatCount: { increment: 1 } },
      select: {
        id: true,
        text: true,
        finalVerdict: true,
        aiVerdict: true,
        aiConfidence: true,
        publishedAt: true,
        repeatCount: true,
        topic: true,
        state: true,
      },
    });

    if (alsoSupport) {
      const existingVote = await tx.claimSupport.findUnique({
        where: { userId_claimId: { userId: user.id, claimId: canonicalClaimId } },
        select: { id: true },
      });
      if (!existingVote) {
        await tx.claimSupport.create({
          data: { userId: user.id, claimId: canonicalClaimId },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: user.id,
        event: "DUPLICATE_SUBMISSION_LINKED",
        entity: "DuplicateClaim",
        entityId: duplicateRecord.id,
        metadata: {
          originalSubmissionId: newSubmission.id,
          canonicalClaimId,
          similarityScore: boundedScore,
          matchType,
          alsoSupport,
          repeatCount: updatedCanonical.repeatCount,
          ip: clientIp,
        },
      },
    });

    return { newSubmission, duplicateRecord, updatedCanonical };
  });

  const [supportCount, userVote] = await Promise.all([
    prisma.claimSupport.count({ where: { claimId: canonicalClaimId } }),
    prisma.claimSupport.findUnique({
      where: { userId_claimId: { userId: user.id, claimId: canonicalClaimId } },
      select: { id: true },
    }),
  ]);

  return {
    status: 201,
    data: {
      submissionId: txResult.newSubmission.id,
      duplicateLink: txResult.duplicateRecord,
      canonicalClaim: txResult.updatedCanonical,
      supportCount,
      userSupported: Boolean(userVote),
    },
  };
}

/**
 * Reviewer Queue: Lists duplicate-claim links and suspicious community support velocity metrics.
 */
export async function listDuplicatesForReviewer({ status = "ALL", limit = 40 } = {}) {
  const where = {};
  if (status && status !== "ALL") {
    where.status = status;
  }

  const [duplicates, suspiciousAuditLogs] = await Promise.all([
    prisma.duplicateClaim.findMany({
      where,
      include: {
        originalSubmission: {
          select: { id: true, type: true, rawText: true, url: true, status: true, createdAt: true },
        },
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
        reviewedBy: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: Math.min(100, Math.max(1, Number(limit) || 40)),
    }),
    prisma.auditLog.findMany({
      where: { event: "CLAIM_SUPPORT_ADDED" },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, entityId: true, metadata: true, createdAt: true },
    }),
  ]);

  const supportAlerts = suspiciousAuditLogs
    .filter((l) => l.metadata?.suspiciousBurst === true)
    .map((l) => ({
      auditId: l.id,
      claimId: l.entityId,
      recent10mCount: l.metadata?.recent10mCount || 0,
      supportCount: l.metadata?.supportCount || 0,
      createdAt: l.createdAt,
    }));

  return {
    duplicates: duplicates.map((d) => ({
      ...d,
      supportCount: d.canonicalClaim?._count?.supports || 0,
    })),
    supportAlerts,
  };
}

/**
 * Reviewer resolution for uncertain or incorrect duplicate matches (CONFIRM | UNLINK | DISMISS).
 * Never deletes the original submission or its audit history.
 */
export async function resolveDuplicateMatch({ duplicateId, reviewerId, action, note }) {
  const record = await prisma.duplicateClaim.findUnique({
    where: { id: duplicateId },
    include: {
      originalSubmission: {
        include: { claims: { select: { id: true, matchedClaimId: true } } },
      },
      canonicalClaim: {
        select: { id: true, repeatCount: true },
      },
    },
  });

  if (!record) {
    return { status: 404, error: { code: "NOT_FOUND", message: "Duplicate link record not found." } };
  }

  const trimmedNote = String(note || "").trim();
  if (trimmedNote.length < 5) {
    return {
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Resolution note (at least 5 characters) is required." },
    };
  }

  const normalizedAction = String(action || "").toUpperCase();
  if (!["CONFIRM", "UNLINK", "DISMISS"].includes(normalizedAction)) {
    return {
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Action must be CONFIRM, UNLINK, or DISMISS." },
    };
  }

  const targetStatus =
    normalizedAction === "CONFIRM"
      ? "CONFIRMED_DUPLICATE"
      : normalizedAction === "UNLINK"
      ? "UNLINKED"
      : "DISMISSED";

  let queuedForStandalone = false;

  const updated = await prisma.$transaction(async (tx) => {
    const updatedDup = await tx.duplicateClaim.update({
      where: { id: duplicateId },
      data: {
        status: targetStatus,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
        reviewNote: trimmedNote,
      },
    });

    if (normalizedAction === "UNLINK" && record.status !== "UNLINKED") {
      await tx.claim.updateMany({
        where: {
          submissionId: record.originalSubmissionId,
          matchedClaimId: record.canonicalClaimId,
        },
        data: { matchedClaimId: null, similarityScore: null },
      });

      if ((record.canonicalClaim?.repeatCount || 1) > 1) {
        await tx.claim.update({
          where: { id: record.canonicalClaimId },
          data: { repeatCount: { decrement: 1 } },
        });
      }

      if ((record.originalSubmission?.claims?.length || 0) === 0) {
        await tx.submission.update({
          where: { id: record.originalSubmissionId },
          data: { status: "RECEIVED" },
        });
        queuedForStandalone = true;
      }
    }

    await tx.auditLog.create({
      data: {
        actorType: "USER",
        actorId: reviewerId,
        event:
          normalizedAction === "UNLINK"
            ? "DUPLICATE_MATCH_UNLINKED"
            : normalizedAction === "CONFIRM"
            ? "DUPLICATE_MATCH_CONFIRMED"
            : "DUPLICATE_MATCH_DISMISSED",
        entity: "DuplicateClaim",
        entityId: duplicateId,
        metadata: {
          originalSubmissionId: record.originalSubmissionId,
          canonicalClaimId: record.canonicalClaimId,
          previousStatus: record.status,
          newStatus: targetStatus,
          note: trimmedNote,
        },
      },
    });

    return updatedDup;
  });

  if (queuedForStandalone) {
    await enqueuePipelineJob(record.originalSubmissionId, { requestedBy: reviewerId }).catch(() => {});
  }

  return {
    status: 200,
    data: {
      duplicate: updated,
      queuedForStandalone,
    },
  };
}
