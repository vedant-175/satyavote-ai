import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/security/rbac";

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser?.id) {
      return NextResponse.json(
        { error: "Authentication required to access personal submissions." },
        { status: 401 }
      );
    }

    if (currentUser.role !== "SUBMITTER" && currentUser.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Access restricted: Reviewers cannot access citizen submission dashboards." },
        { status: 403 }
      );
    }

    // Fetch user's own submissions with attached claims
    const submissions = await prisma.submission.findMany({
      where: { submitterId: currentUser.id },
      include: {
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

    // Compute metrics
    const total = submissions.length;
    let pending = 0;
    let completed = 0;

    const formattedList = submissions.map((sub) => {
      const isCompleted = sub.status === "PUBLISHED" || sub.status === "REJECTED";
      if (isCompleted) {
        completed++;
      } else {
        pending++;
      }

      // Readable status mapping
      let displayStatus = "Submitted";
      if (sub.status === "RECEIVED") {
        displayStatus = "Submitted";
      } else if (sub.status === "AI_SUGGESTED" || sub.status === "IN_REVIEW" || sub.status === "PROCESSING") {
        displayStatus = "Under Review";
      } else if (sub.status === "PUBLISHED") {
        displayStatus = "Reviewed";
      } else if (sub.status === "REJECTED") {
        displayStatus = "Reviewed";
      }

      // Final verdict: only show if published
      const publishedClaim = sub.claims?.find((c) => c.publishedAt && c.finalVerdict);
      let verdictDisplay = null;
      if (publishedClaim) {
        if (publishedClaim.finalVerdict === "SUPPORTED") verdictDisplay = "True";
        else if (publishedClaim.finalVerdict === "CONTRADICTED") verdictDisplay = "False";
        else if (publishedClaim.finalVerdict === "MISLEADING") verdictDisplay = "Misleading";
        else verdictDisplay = "Unverified";
      }

      // Title or snippet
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

    return NextResponse.json({
      status: "success",
      data: {
        metrics: {
          total,
          pending,
          completed,
        },
        submissions: formattedList,
      },
    });
  } catch (error) {
    console.error("Error in GET /api/submitter/submissions:", error);
    return NextResponse.json(
      { error: "Failed to fetch user submissions." },
      { status: 500 }
    );
  }
}
