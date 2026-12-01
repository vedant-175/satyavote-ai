import { prisma } from "@/lib/db/prisma";

/**
 * Retrieves submissions belonging to a submitter without loading heavy image payloads.
 */
export async function getSubmitterSubmissions(submitterId) {
  const submissions = await prisma.submission.findMany({
    where: { submitterId },
    select: {
      id: true,
      type: true,
      rawText: true,
      url: true,
      status: true,
      createdAt: true,
      claims: {
        select: {
          id: true,
          text: true,
          finalVerdict: true,
          publishedAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const total = submissions.length;
  let pending = 0;
  let completed = 0;
  let published = 0;
  let rejected = 0;

  const formattedList = submissions.map((sub) => {
    const isCompleted = sub.status === "PUBLISHED" || sub.status === "REJECTED";
    if (sub.status === "PUBLISHED") {
      published++;
      completed++;
    } else if (sub.status === "REJECTED") {
      rejected++;
      completed++;
    } else {
      pending++;
    }

    let displayStatus = "Submitted";
    if (sub.status === "RECEIVED") {
      displayStatus = "Submitted";
    } else if (sub.status === "AI_SUGGESTED" || sub.status === "IN_REVIEW" || sub.status === "PROCESSING") {
      displayStatus = "Under Review";
    } else if (sub.status === "PUBLISHED" || sub.status === "REJECTED") {
      displayStatus = "Reviewed";
    }

    const publishedClaim = sub.claims?.find((c) => c.publishedAt && c.finalVerdict);
    let verdictDisplay = null;
    if (publishedClaim) {
      if (publishedClaim.finalVerdict === "SUPPORTED") verdictDisplay = "True";
      else if (publishedClaim.finalVerdict === "CONTRADICTED") verdictDisplay = "False";
      else if (publishedClaim.finalVerdict === "MISLEADING") verdictDisplay = "Misleading";
      else verdictDisplay = "Unverified";
    }

    const title =
      sub.claims?.[0]?.text ||
      sub.rawText?.slice(0, 80) ||
      sub.url ||
      `Media Upload (${sub.type})`;

    return {
      id: sub.id,
      refId: `#${sub.id.slice(0, 8)}`,
      type: sub.type,
      title,
      createdAt: sub.createdAt,
      status: displayStatus,
      rawStatus: sub.status,
      finalVerdict: verdictDisplay,
      hasClaim: Boolean(sub.claims?.length),
      claimId: sub.claims?.[0]?.id || null,
    };
  });

  return {
    metrics: {
      total,
      pending,
      completed,
      published,
      rejected,
    },
    submissions: formattedList,
  };
}
