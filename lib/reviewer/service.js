import { prisma } from "../db/prisma.js";

/**
 * Module 4: Human Review & Public Reporting (Ayush)
 * 
 * Provides reviewer queue retrieval and human adjudication of claims.
 */

/**
 * Retrieves the reviewer queue with sorting, filtering, and pagination.
 */
export async function getReviewerQueue(query = {}) {
  const { sort = "priority", status = "AI_SUGGESTED", type = "ALL", verdict = "ALL", page = 1, limit = 15 } = query;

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

  const rawClaims = await prisma.claim.findMany({
    where: claimWhere,
    select: {
      id: true,
      text: true,
      language: true,
      checkable: true,
      topic: true,
      state: true,
      aiVerdict: true,
      aiConfidence: true,
      aiReasoning: true,
      finalVerdict: true,
      finalNote: true,
      publishedAt: true,
      createdAt: true,
      submission: {
        select: {
          id: true,
          type: true,
          url: true,
          status: true,
          createdAt: true,
        },
      },
      _count: {
        select: { evidence: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const mappedItems = rawClaims.map((claim) => {
    let priorityScore = 10;

    if (claim.aiVerdict === "CONTRADICTED") priorityScore += 40;
    else if (claim.aiVerdict === "MISLEADING") priorityScore += 35;
    else if (claim.aiVerdict === "UNVERIFIED") priorityScore += 25;

    if (claim.submission?.status === "ESCALATED") priorityScore += 50;

    return {
      id: claim.id,
      text: claim.text,
      language: claim.language,
      checkable: claim.checkable,
      topic: claim.topic,
      state: claim.state,
      aiVerdict: claim.aiVerdict,
      aiConfidence: claim.aiConfidence,
      aiReasoning: claim.aiReasoning,
      finalVerdict: claim.finalVerdict,
      finalNote: claim.finalNote,
      publishedAt: claim.publishedAt,
      createdAt: claim.createdAt,
      submission: claim.submission,
      evidenceCount: claim._count?.evidence ?? 0,
      priorityScore,
    };
  });

  if (sort === "confidence_asc") {
    mappedItems.sort((a, b) => a.aiConfidence - b.aiConfidence);
  } else if (sort === "recency") {
    mappedItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else {
    mappedItems.sort((a, b) => b.priorityScore - a.priorityScore);
  }

  const total = mappedItems.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const paginated = mappedItems.slice((page - 1) * limit, page * limit);

  const [pendingCount, inReviewCount, publishedCount, escalatedCount] = await Promise.all([
    prisma.claim.count({
      where: {
        finalVerdict: null,
        submission: { status: "AI_SUGGESTED" },
      },
    }),
    prisma.claim.count({
      where: {
        submission: { status: "IN_REVIEW" },
      },
    }),
    prisma.claim.count({
      where: {
        finalVerdict: { not: null },
        publishedAt: { not: null },
      },
    }),
    prisma.claim.count({
      where: {
        submission: { status: "ESCALATED" },
      },
    }),
  ]);

  return {
    items: paginated,
    total,
    page,
    limit,
    totalPages,
    counts: {
      pending: pendingCount,
      inReview: inReviewCount,
      published: publishedCount,
      escalated: escalatedCount,
    },
  };
}

/**
 * Adjudicates a claim with full transactional integrity:
 * Updates Claim, sets final verdict, creates ReviewAction, updates Submission status, and writes AuditLog.
 */
export async function adjudicateClaim({
  claimId,
  reviewerId,
  action,
  newVerdict,
  note,
}) {
  const claim = await prisma.claim.findUnique({
    where: { id: claimId },
    include: { submission: true },
  });

  if (!claim) {
    throw new Error(`Claim #${claimId} not found.`);
  }

  const previousVerdict = claim.finalVerdict || claim.aiVerdict;
  let targetVerdict = null;
  let finalNoteText = note ? note.trim() : null;
  let auditEvent = "CLAIM_REVIEWED";
  let actionType = "APPROVE";

  if (action === "APPROVE") {
    actionType = "APPROVE";
    targetVerdict = newVerdict || claim.aiVerdict;
    finalNoteText = finalNoteText || "Approved AI-suggested verdict.";
    auditEvent = "CLAIM_APPROVED";
  } else if (action === "OVERRIDE") {
    actionType = "OVERRIDE";
    if (!newVerdict) {
      throw new Error("New verdict is required when overriding AI suggestion.");
    }
    if (!finalNoteText || finalNoteText.length < 5) {
      throw new Error("A justification note (at least 5 characters) is required when overriding AI verdict.");
    }
    targetVerdict = newVerdict;
    auditEvent = "CLAIM_OVERRIDDEN";
  } else if (action === "ESCALATE") {
    actionType = "ESCALATE";
    targetVerdict = null;
    finalNoteText = finalNoteText || "Claim escalated for senior administrative review.";
    auditEvent = "CLAIM_ESCALATED";
  }

  const isPublished = action === "APPROVE" || action === "OVERRIDE";
  const publishedTimestamp = isPublished ? new Date() : null;

  let newSubmissionStatus = "IN_REVIEW";
  if (action === "ESCALATE") {
    newSubmissionStatus = "ESCALATED";
  } else if (isPublished) {
    newSubmissionStatus = "PUBLISHED";
  }

  const [updatedClaim, reviewAction] = await prisma.$transaction([
    prisma.claim.update({
      where: { id: claimId },
      data: {
        finalVerdict: targetVerdict,
        finalNote: finalNoteText,
        reviewedById: reviewerId,
        publishedAt: publishedTimestamp,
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
          publishedAt: publishedTimestamp,
          submissionStatus: newSubmissionStatus,
        },
      },
    }),
  ]);

  return {
    claim: updatedClaim,
    reviewAction,
    submissionStatus: newSubmissionStatus,
  };
}

/**
 * Retrieves detailed claim record, evidence citations, review history, and parent submission.
 */
export async function getReviewerClaimById(claimId) {
  return await prisma.claim.findUnique({
    where: { id: claimId },
    include: {
      evidence: {
        orderBy: { createdAt: "asc" },
      },
      reviewActions: {
        include: {
          reviewer: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      submission: {
        include: {
          claims: {
            select: {
              id: true,
              text: true,
              checkable: true,
              aiVerdict: true,
              aiConfidence: true,
              finalVerdict: true,
            },
          },
        },
      },
    },
  });
}
