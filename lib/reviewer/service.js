import { prisma } from "@/lib/db/prisma";

const NON_VERIFIED_EVIDENCE_STATUSES = new Set([
  "DISCOVERED_UNRETRIEVED",
  "FETCH_FAILED",
  "DOMAIN_PROFILE",
]);

function hasVisibleUsableEvidence(evidenceList = []) {
  if (!Array.isArray(evidenceList) || evidenceList.length === 0) return false;
  return evidenceList.some(
    (ev) => !ev.retrievalStatus || !NON_VERIFIED_EVIDENCE_STATUSES.has(ev.retrievalStatus)
  );
}

/**
 * Retrieves the reviewer queue with database-level pagination, true total counts,
 * priority scoring, and duplicate perceptual hash aggregation.
 */
export async function getReviewerQueue(query) {
  const { sort, status, type, verdict, page, limit } = query;

  const claimWhere = {};
  const submissionWhere = {};

  if (status !== "ALL") {
    if (status === "PUBLISHED") {
      claimWhere.finalVerdict = { not: null };
      claimWhere.publishedAt = { not: null };
    } else if (status === "AI_SUGGESTED") {
      claimWhere.finalVerdict = null;
      submissionWhere.status = "AI_SUGGESTED";
    } else if (status === "IN_REVIEW") {
      submissionWhere.status = "IN_REVIEW";
    } else if (status === "ESCALATED") {
      submissionWhere.status = "ESCALATED";
    }
  }

  if (type !== "ALL") {
    submissionWhere.type = type;
  }

  if (Object.keys(submissionWhere).length > 0) {
    claimWhere.submission = submissionWhere;
  }

  if (verdict !== "ALL") {
    claimWhere.aiVerdict = verdict;
  }

  let dbOrderBy = [{ repeatCount: "desc" }, { createdAt: "desc" }];
  if (sort === "recency") {
    dbOrderBy = [{ createdAt: "desc" }];
  } else if (sort === "confidence_asc") {
    dbOrderBy = [{ aiConfidence: "asc" }, { createdAt: "desc" }];
  } else if (sort === "viral") {
    dbOrderBy = [{ repeatCount: "desc" }, { aiConfidence: "asc" }];
  }

  const [total, rawClaims, queueMetricsRows] = await Promise.all([
    prisma.claim.count({ where: claimWhere }),
    prisma.claim.findMany({
      where: claimWhere,
      select: {
        id: true,
        text: true,
        language: true,
        checkable: true,
        aiVerdict: true,
        aiConfidence: true,
        aiReasoning: true,
        usedEvidenceIds: true,
        finalVerdict: true,
        finalNote: true,
        publishedAt: true,
        repeatCount: true,
        topic: true,
        state: true,
        version: true,
        createdAt: true,
        submission: {
          select: {
            id: true,
            type: true,
            url: true,
            status: true,
            language: true,
            createdAt: true,
          },
        },
        evidence: {
          select: { id: true, retrievalStatus: true },
        },
        _count: {
          select: { supports: true },
        },
      },
      orderBy: dbOrderBy,
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.$queryRaw`
      SELECT
        COUNT(*) FILTER (WHERE c."finalVerdict" IS NULL AND s."status" = 'AI_SUGGESTED')::int AS pending,
        COUNT(*) FILTER (WHERE s."status" = 'IN_REVIEW')::int AS in_review,
        COUNT(*) FILTER (WHERE c."finalVerdict" IS NOT NULL AND c."publishedAt" IS NOT NULL)::int AS published,
        COUNT(*) FILTER (WHERE s."status" = 'ESCALATED')::int AS escalated,
        (SELECT COUNT(*)::int FROM "Submission" WHERE "status" IN ('RECEIVED', 'PROCESSING')) AS processing
      FROM "Claim" c
      INNER JOIN "Submission" s ON s."id" = c."submissionId"
    `,
  ]);

  const mRow = queueMetricsRows?.[0] || {};
  const pendingCount = Number(mRow.pending ?? 0);
  const inReviewCount = Number(mRow.in_review ?? 0);
  const publishedCount = Number(mRow.published ?? 0);
  const escalatedCount = Number(mRow.escalated ?? 0);
  const processingCount = Number(mRow.processing ?? 0);

  const imageSubmissionIds = rawClaims
    .filter((c) => c.submission?.type === "IMAGE")
    .map((c) => c.submission.id);

  const imageAnalysisMap = new Map();
  const hashCounts = new Map();

  if (imageSubmissionIds.length > 0) {
    const imgRows = await prisma.$queryRaw`
      SELECT
        ia."submissionId",
        ia."flags",
        ia."perceptualHash",
        ia."aiGeneratedScore",
        ia."ocrText",
        CASE
          WHEN ia."perceptualHash" IS NOT NULL THEN (
            SELECT COUNT(*)::int FROM "ImageAnalysis" ia2 WHERE ia2."perceptualHash" = ia."perceptualHash"
          )
          ELSE 1
        END AS hash_dup_count
      FROM "ImageAnalysis" ia
      WHERE ia."submissionId" = ANY(${imageSubmissionIds})
    `;
    for (const row of imgRows || []) {
      imageAnalysisMap.set(row.submissionId, row);
      if (row.perceptualHash) {
        hashCounts.set(row.perceptualHash, Number(row.hash_dup_count ?? 1));
      }
    }
  }

  const mappedItems = rawClaims.map((claim) => {
    const imgMeta = imageAnalysisMap.get(claim.submission.id) || null;
    const hash = imgMeta?.perceptualHash;
    const duplicateCount = Math.max(claim.repeatCount || 1, hash ? (hashCounts.get(hash) ?? 1) : 1);
    const isRecycled = (imgMeta?.flags || []).some(
      (f) => f.toLowerCase().includes("older") || f.toLowerCase().includes("recycled")
    );
    const isAiGenerated = (imgMeta?.aiGeneratedScore ?? 0) > 0.7;

    let priorityScore = 10;

    if (duplicateCount > 1) {
      priorityScore += Math.min(duplicateCount * 25, 100);
    }
    if (isRecycled) priorityScore += 40;
    if (isAiGenerated) priorityScore += 30;

    if (claim.checkable && claim.aiConfidence < 0.45) {
      priorityScore += 50;
    } else if (claim.aiVerdict === "UNVERIFIED") {
      priorityScore += 40;
    } else if (claim.aiVerdict === "MISLEADING") {
      priorityScore += 35;
    }

    if (claim.submission.status === "ESCALATED") {
      priorityScore += 60;
    } else if (claim.submission.status === "AI_SUGGESTED") {
      priorityScore += 20;
    }

    const ageHours = (Date.now() - new Date(claim.createdAt).getTime()) / (1000 * 60 * 60);
    priorityScore += Math.min(ageHours * 2, 20);

    return {
      id: claim.id,
      text: claim.text,
      language: claim.language,
      checkable: claim.checkable,
      aiVerdict: claim.aiVerdict,
      aiConfidence: claim.aiConfidence,
      aiReasoning: claim.aiReasoning,
      usedEvidenceIds: claim.usedEvidenceIds || [],
      finalVerdict: claim.finalVerdict,
      finalNote: claim.finalNote,
      publishedAt: claim.publishedAt,
      version: claim.version,
      createdAt: claim.createdAt,
      submission: {
        ...claim.submission,
        imageAnalysis: imgMeta,
      },
      evidenceCount: claim.evidence.length,
      supportCount: claim._count?.supports || 0,
      duplicateCount,
      priorityScore: Math.round(priorityScore),
    };
  });

  if (sort === "viral") {
    mappedItems.sort((a, b) => b.duplicateCount - a.duplicateCount || b.priorityScore - a.priorityScore);
  } else if (sort === "priority") {
    mappedItems.sort((a, b) => b.priorityScore - a.priorityScore);
  }

  return {
    items: mappedItems,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    counts: {
      pending: pendingCount,
      inReview: inReviewCount,
      published: publishedCount,
      escalated: escalatedCount,
      processing: processingCount,
    },
  };
}

/**
 * Adjudicates a claim with optimistic concurrency locking, evidence verification gates,
 * state transition checks, and atomic ReviewAction + AuditLog recording.
 */
export async function adjudicateClaim({
  claimId,
  reviewerId,
  action,
  newVerdict,
  note,
  expectedVersion,
}) {
  // 1. Load claim, evidence, and sibling claims outside write batch transaction
  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    include: {
      evidence: {
        select: { id: true, retrievalStatus: true, kind: true, stance: true },
      },
      submission: {
        include: { claims: true },
      },
    },
  });

  if (!claim) {
    throw new Error(`Claim #${claimId} not found.`);
  }

  // Optimistic concurrency validation
  if (expectedVersion !== undefined && expectedVersion !== null && claim.version !== expectedVersion) {
    throw new Error(
      "CONCURRENCY_CONFLICT: Claim was modified by another reviewer. Refresh to view the latest decision."
    );
  }

  // Prevent invalid transitions from finalized states without explicit versioned override
  if (claim.submission.status === "REJECTED") {
    throw new Error("INVALID_STATE_TRANSITION: Cannot adjudicate a rejected submission.");
  }

  const previousVerdict = claim.finalVerdict || claim.aiVerdict;
  let targetVerdict = null;
  let finalNoteText = note?.trim() || null;
  let auditEvent = "CLAIM_REVIEWED";
  let actionType = "APPROVE";

  const evidencePresent = hasVisibleUsableEvidence(claim.evidence);

  if (action === "APPROVE") {
    actionType = "APPROVE";
    targetVerdict = newVerdict || claim.aiVerdict;

    if (!claim.checkable && targetVerdict !== "NOT_CHECKABLE") {
      throw new Error("Non-checkable statements can only be approved as NOT_CHECKABLE.");
    }

    // Never allow approving categorical verdicts without supporting/visible retrieved evidence
    if (
      claim.checkable &&
      ["SUPPORTED", "CONTRADICTED", "MISLEADING"].includes(targetVerdict) &&
      !evidencePresent
    ) {
      throw new Error(
        "EVIDENCE_REQUIRED: Cannot approve SUPPORTED, CONTRADICTED, or MISLEADING without visible retrieved evidence. Use UNVERIFIED or escalate."
      );
    }

    finalNoteText =
      finalNoteText && finalNoteText.length >= 3
        ? finalNoteText
        : "Approved provisional AI assessment after reviewing retrieved evidence provenance.";
    auditEvent = "CLAIM_APPROVED";
  } else if (action === "OVERRIDE") {
    actionType = "OVERRIDE";
    if (!newVerdict) {
      throw new Error("New verdict is required when overriding AI suggestion.");
    }
    if (!finalNoteText || finalNoteText.length < 5) {
      throw new Error(
        "A justification note (at least 5 characters) is required when overriding AI verdict."
      );
    }
    if (
      ["SUPPORTED", "CONTRADICTED", "MISLEADING"].includes(newVerdict) &&
      !evidencePresent &&
      finalNoteText.length < 15
    ) {
      throw new Error(
        "EVIDENCE_REQUIRED: Overriding to a categorical verdict without usable retrieved evidence requires detailed evidentiary justification (>= 15 chars)."
      );
    }
    targetVerdict = newVerdict;
    auditEvent = "CLAIM_OVERRIDDEN";
  } else if (action === "ESCALATE") {
    actionType = "ESCALATE";
    if (!finalNoteText || finalNoteText.length < 3) {
      throw new Error("An escalation rationale (at least 3 characters) is required.");
    }
    targetVerdict = null;
    auditEvent = "CLAIM_ESCALATED";
  } else {
    throw new Error(`Unsupported review action '${action}'.`);
  }

  const isPublished = action === "APPROVE" || action === "OVERRIDE";
  const publishedTimestamp = isPublished ? new Date() : null;

  let newSubmissionStatus = claim.submission.status;
  if (action === "ESCALATE") {
    newSubmissionStatus = "ESCALATED";
  } else {
    const siblingClaims = claim.submission.claims || [];
    const allCheckableDone = siblingClaims
      .filter((c) => c.checkable)
      .every((c) => (c.id === claimId ? targetVerdict !== null : c.finalVerdict !== null));

    newSubmissionStatus = allCheckableDone ? "PUBLISHED" : "IN_REVIEW";
  }

  const relatedEvidenceIds =
    claim.usedEvidenceIds?.length > 0
      ? claim.usedEvidenceIds
      : claim.evidence.map((e) => e.id);

  // 2. Atomic PgBouncer-safe batch transaction gated on exact claim.version
  try {
    const [updatedClaim, reviewAction] = await prisma.$transaction([
      prisma.claim.update({
        where: {
          id: claimId,
          version: claim.version, // Atomic optimistic concurrency lock
        },
        data: {
          finalVerdict: targetVerdict,
          finalNote: finalNoteText,
          reviewedById: reviewerId,
          publishedAt: publishedTimestamp,
          version: { increment: 1 },
        },
        include: {
          submission: true,
          evidence: true,
          reviewedBy: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      }),
      prisma.reviewAction.create({
        data: {
          claimId,
          reviewerId,
          action: actionType,
          fromVerdict: previousVerdict,
          toVerdict: targetVerdict,
          note: finalNoteText,
          evidenceIds: relatedEvidenceIds,
          submissionStatus: newSubmissionStatus,
        },
      }),
      prisma.submission.update({
        where: { id: claim.submissionId },
        data: { status: newSubmissionStatus },
      }),
      prisma.auditLog.create({
        data: {
          actorType: "USER",
          actorId: reviewerId,
          event: auditEvent,
          entity: "Claim",
          entityId: claimId,
          metadata: {
            submissionId: claim.submissionId,
            action: actionType,
            fromVerdict: previousVerdict,
            toVerdict: targetVerdict,
            note: finalNoteText,
            evidenceIds: relatedEvidenceIds,
            publishedAt: publishedTimestamp,
            submissionStatus: newSubmissionStatus,
            claimVersion: claim.version + 1,
          },
        },
      }),
    ]);

    return {
      claim: updatedClaim,
      reviewAction,
      submissionStatus: newSubmissionStatus,
    };
  } catch (err) {
    if (err?.code === "P2025") {
      throw new Error(
        "CONCURRENCY_CONFLICT: Claim was adjudicated concurrently by another reviewer. Please refresh before retrying."
      );
    }
    throw err;
  }
}

/**
 * Retrieves detailed claim record, evidence citations, review history, and parent submission.
 */
export async function getReviewerClaimById(claimId) {
  const [claim, evidence, supportCount, reviewActions, submission, siblingClaims] = await Promise.all([
    prisma.claim.findUnique({
      where: { id: claimId },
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
        usedEvidenceIds: true,
        finalVerdict: true,
        finalNote: true,
        reviewedById: true,
        publishedAt: true,
        version: true,
        matchedClaimId: true,
        similarityScore: true,
        repeatCount: true,
        topic: true,
        state: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.evidence.findMany({
      where: { claimId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.claimSupport.count({ where: { claimId } }),
    prisma.reviewAction.findMany({
      where: { claimId },
      include: {
        reviewer: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.submission.findFirst({
      where: { claims: { some: { id: claimId } } },
      select: {
        id: true,
        type: true,
        rawText: true,
        url: true,
        imageUrl: true,
        imageStorageKey: true,
        imageMimeType: true,
        language: true,
        status: true,
        createdAt: true,
        imageAnalysis: true,
      },
    }),
    prisma.claim.findMany({
      where: { submission: { claims: { some: { id: claimId } } } },
      select: {
        id: true,
        text: true,
        checkable: true,
        aiVerdict: true,
        aiConfidence: true,
        finalVerdict: true,
      },
    }),
  ]);

  if (!claim) return null;

  return {
    ...claim,
    evidence,
    reviewActions,
    _count: { supports: supportCount },
    supportCount,
    submission: submission
      ? {
          ...submission,
          claims: siblingClaims,
          imageAccessUrl: submission.imageStorageKey
            ? `/api/submissions/${submission.id}/image`
            : submission.imageUrl || null,
          imageStorageKey: undefined,
        }
      : null,
  };
}
