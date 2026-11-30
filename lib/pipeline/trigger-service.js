import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { enqueuePipelineJob, processPipelineJob } from "@/lib/pipeline/queue";

export const pipelineRunRequestSchema = z.object({
  submissionId: z.string().min(4, "Valid submissionId is required.").max(100),
  force: z.boolean().optional().default(false),
});

/**
 * Authorized, rate-aware, audit-logged verification pipeline trigger/retry service.
 */
export async function authorizeAndExecutePipelineRun({
  user,
  body,
  clientIp = "127.0.0.1",
}) {
  if (!user) {
    return {
      status: 401,
      error: { code: "UNAUTHORIZED", message: "Authentication required." },
    };
  }

  const parsed = pipelineRunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid pipeline trigger request.",
      },
    };
  }

  const { submissionId, force } = parsed.data;

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: { id: true, submitterId: true, status: true },
  });

  if (!submission || (user.role === "SUBMITTER" && submission.submitterId !== user.id)) {
    return {
      status: 404,
      error: { code: "NOT_FOUND", message: "Submission not found or not accessible." },
    };
  }

  if (user.role === "SUBMITTER") {
    if (force) {
      return {
        status: 403,
        error: {
          code: "FORBIDDEN",
          message: "Citizens cannot bypass the pipeline processing lock with force retry.",
        },
      };
    }
    if (!["RECEIVED", "FAILED"].includes(submission.status)) {
      return {
        status: 403,
        error: {
          code: "FORBIDDEN",
          message: `Retries are only permitted when submission status is RECEIVED or FAILED (current: ${submission.status}).`,
        },
      };
    }
  }

  if (["PUBLISHED", "REJECTED"].includes(submission.status)) {
    return {
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Cannot re-run AI pipeline on an already finalized submission verdict.",
      },
    };
  }

  if (user.role === "REVIEWER" && force && submission.status === "AI_SUGGESTED") {
    return {
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Reviewers should adjudicate AI suggestions directly rather than re-rolling verdicts.",
      },
    };
  }

  await prisma.auditLog.create({
    data: {
      actorType: "USER",
      actorId: user.id,
      event: "PIPELINE_RETRY_REQUESTED",
      entity: "Submission",
      entityId: submission.id,
      metadata: {
        requestedByRole: user.role,
        previousStatus: submission.status,
        force: user.role === "ADMIN" ? force : false,
        ip: clientIp,
        timestamp: new Date().toISOString(),
      },
    },
  });

  const allowForce = user.role === "ADMIN" && force;
  const queued = await enqueuePipelineJob(submission.id, {
    force: allowForce,
    requestedBy: user.id,
  });

  if (queued.dispatchError) {
    return {
      status: 502,
      error: { code: "QUEUE_DISPATCH_ERROR", message: queued.dispatchError },
    };
  }

  if (queued.provider === "INNGEST") {
    return {
      status: 202,
      data: {
        submissionId: submission.id,
        jobId: queued.job.id,
        provider: "INNGEST",
      },
    };
  }

  const result = await processPipelineJob(queued.job.id, { force: allowForce });

  if (result.skipped) {
    return {
      status: 200,
      data: {
        submissionId: submission.id,
        jobId: queued.job.id,
        skipped: true,
        reason: result.reason,
      },
    };
  }

  if (!result.success) {
    return {
      status: 500,
      error: { code: "PIPELINE_ERROR", message: result.error || "Pipeline execution failed." },
      data: result.pipelineResult || null,
    };
  }

  return {
    status: 200,
    data: result.pipelineResult,
  };
}
