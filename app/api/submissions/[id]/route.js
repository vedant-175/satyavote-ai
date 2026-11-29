import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { runVerificationPipeline } from "@/lib/pipeline/orchestrator";

export const maxDuration = 60;

export async function GET(_req, { params }) {
  try {
    const { id } = await params;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        {
          error: {
            code: "BAD_REQUEST",
            message: "Missing or invalid submission ID.",
          },
        },
        { status: 400 }
      );
    }

    const submission = await prisma.submission.findUnique({
      where: { id },
      include: {
        claims: {
          include: {
            evidence: true,
          },
          orderBy: { createdAt: "asc" },
        },
        imageAnalysis: true,
        pipelineRuns: {
          orderBy: { startedAt: "asc" },
        },
      },
    });

    if (!submission) {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: `Submission with ID '${id}' was not found.`,
          },
        },
        { status: 404 }
      );
    }

    // Self-healing serverless watchdog: recover orphaned RECEIVED (>5s) or stale PROCESSING (>3m) jobs
    const ageMs = Date.now() - new Date(submission.createdAt).getTime();
    const updatedAgeMs = Date.now() - new Date(submission.updatedAt).getTime();
    const needsRecovery =
      (submission.status === "RECEIVED" && ageMs > 5000) ||
      (submission.status === "PROCESSING" && updatedAgeMs > 3 * 60 * 1000);

    if (needsRecovery) {
      try {
        after(() =>
          runVerificationPipeline(submission.id).catch((err) => {
            console.error(`[Watchdog] Recovery pipeline failed for #${submission.id}:`, err);
          })
        );
      } catch {
        // Ignore outside Next.js request context
      }
    }

    return NextResponse.json({
      status: "success",
      data: submission,
    });
  } catch (error) {
    console.error("Error in GET /api/submissions/[id]:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch submission details.",
        },
      },
      { status: 500 }
    );
  }
}
