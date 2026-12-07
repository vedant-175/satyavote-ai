import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { runVerificationPipeline } from "@/lib/pipeline/orchestrator";
import { extractClaimsDeterministically } from "@/lib/ai/prompts/claim-extraction.v1";

const JOB_LEASE_TIMEOUT_MS = 90 * 1000;
const BASE_RETRY_DELAY_SECONDS = 15;

export function isInngestConfigured() {
  // Only route to Inngest when both event key AND explicit consumer route flag are active
  return Boolean(
    process.env.INNGEST_EVENT_KEY?.trim() &&
      process.env.INNGEST_CONSUMER_ENABLED === "true"
  );
}

/**
 * Dispatches an event to Inngest Cloud if explicitly configured with an active consumer.
 */
async function dispatchToInngest(submissionId, jobId, options = {}, fetchImpl = fetch) {
  const eventKey = process.env.INNGEST_EVENT_KEY?.trim();
  if (!eventKey) {
    throw new Error("INNGEST_NOT_CONFIGURED");
  }

  const baseUrl = (process.env.INNGEST_EVENT_URL || "https://inn.gs/e").replace(/\/+$/, "");
  const res = await fetchImpl(`${baseUrl}/${encodeURIComponent(eventKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "satyavote/submission.verify",
      data: {
        submissionId,
        jobId,
        force: Boolean(options.force),
        requestedBy: options.requestedBy || null,
      },
      id: `verify:${submissionId}:${jobId}`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Inngest dispatch failed (HTTP ${res.status}): ${errText.slice(0, 120)}`);
  }

  const json = await res.json().catch(() => ({}));
  return json?.ids?.[0] || jobId;
}

/**
 * Enqueues a persistent verification job in PostgreSQL with deduplication / idempotency protection.
 */
export async function enqueuePipelineJob(submissionId, options = {}) {
  const { force = false, requestedBy = null, maxAttempts = 3 } = options;

  if (!force) {
    const existing = await prisma.pipelineJob.findFirst({
      where: {
        submissionId,
        status: { in: ["PENDING", "RUNNING", "FAILED"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existing) {
      return {
        job: existing,
        deduplicated: true,
        provider: existing.provider,
      };
    }
  }

  const idempotencyKey = force
    ? `verify:${submissionId}:manual:${Date.now()}:${crypto.randomBytes(3).toString("hex")}`
    : `verify:${submissionId}:initial`;

  const provider = isInngestConfigured() ? "INNGEST" : "POSTGRES_QUEUE";

  let job;
  try {
    job = await prisma.pipelineJob.create({
      data: {
        submissionId,
        idempotencyKey,
        status: "PENDING",
        provider,
        maxAttempts,
        nextRunAt: new Date(),
      },
    });
  } catch (err) {
    if (err?.code === "P2002") {
      const existing = await prisma.pipelineJob.findUnique({ where: { idempotencyKey } });
      if (existing) {
        return { job: existing, deduplicated: true, provider: existing.provider };
      }
    }
    throw err;
  }

  if (provider === "INNGEST") {
    try {
      const externalEventId = await dispatchToInngest(submissionId, job.id, { force, requestedBy });
      job = await prisma.pipelineJob.update({
        where: { id: job.id },
        data: { externalEventId },
      });
    } catch (dispatchErr) {
      const msg = dispatchErr instanceof Error ? dispatchErr.message : String(dispatchErr);
      job = await prisma.pipelineJob.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          lastError: msg,
          nextRunAt: new Date(Date.now() + BASE_RETRY_DELAY_SECONDS * 1000),
        },
      });
      return { job, deduplicated: false, provider, dispatchError: msg };
    }
  }

  return {
    job,
    deduplicated: false,
    provider,
  };
}

/**
 * Verifies that a worker still holds ownership of its claimed lease before state transitions.
 */
export async function verifyJobLeaseOwnership(jobId, workerId) {
  if (!jobId || !workerId) return false;
  const current = await prisma.pipelineJob.findUnique({
    where: { id: jobId },
    select: { status: true, lockOwner: true },
  });
  return Boolean(current && current.status === "RUNNING" && current.lockOwner === workerId);
}

/**
 * Claims and executes a persistent PipelineJob with atomic lease locking,
 * lease fencing on completion/failure, exponential backoff retries, stale recovery, and DEAD_LETTER termination.
 */
export async function processPipelineJob(jobId, options = {}) {
  const { force = false, runner = runVerificationPipeline } = options;
  const staleCutoff = new Date(Date.now() - JOB_LEASE_TIMEOUT_MS);
  const workerId = options.workerId || `worker-${crypto.randomUUID().slice(0, 8)}`;

  const existing = await prisma.pipelineJob.findUnique({ where: { id: jobId } });
  if (!existing) {
    throw new Error(`PipelineJob #${jobId} not found.`);
  }

  if (existing.status === "COMPLETED") {
    return { skipped: true, reason: "ALREADY_COMPLETED", job: existing };
  }

  if (existing.status === "DEAD_LETTER" && !force) {
    return { skipped: true, reason: "DEAD_LETTER_EXHAUSTED", job: existing };
  }

  const reclaimedStale = existing.status === "RUNNING";

  const claimWhere = force
    ? { id: jobId }
    : {
        id: jobId,
        attemptCount: { lt: existing.maxAttempts },
        OR: [
          { status: { in: ["PENDING", "FAILED"] }, nextRunAt: { lte: new Date() } },
          { status: "RUNNING", lockedAt: { lt: staleCutoff } },
        ],
      };

  const claimed = await prisma.pipelineJob.updateMany({
    where: claimWhere,
    data: {
      status: "RUNNING",
      lockedAt: new Date(),
      lockOwner: workerId,
      attemptCount: { increment: 1 },
    },
  });

  if (claimed.count === 0) {
    return { skipped: true, reason: "LOCKED_OR_BACKOFF", job: existing };
  }

  const activeJob = await prisma.pipelineJob.findUnique({ where: { id: jobId } });

  try {
    const pipelineResult = await runner(activeJob.submissionId, {
      force: Boolean(force || reclaimedStale),
      attempt: activeJob.attemptCount,
      jobId,
      leaseOwner: workerId,
    });

    if (pipelineResult?.leaseLost) {
      return { skipped: true, leaseLost: true, reason: "LEASE_LOST", job: activeJob };
    }

    if (pipelineResult?.inProgress) {
      await prisma.pipelineJob.updateMany({
        where: {
          id: jobId,
          status: "RUNNING",
          lockOwner: workerId,
        },
        data: {
          status: "PENDING",
          lockedAt: null,
          lockOwner: null,
          attemptCount: Math.max(0, activeJob.attemptCount - 1),
          nextRunAt: new Date(Date.now() + BASE_RETRY_DELAY_SECONDS * 1000),
          lastError: "Submission still locked by another run; rescheduled.",
        },
      });
      return { skipped: true, reason: "SUBMISSION_IN_PROGRESS", job: activeJob };
    }

    if (pipelineResult?.success) {
      // Atomic lease fencing: only transition to COMPLETED if we still own the active RUNNING lease
      const completedGuard = await prisma.pipelineJob.updateMany({
        where: {
          id: jobId,
          status: "RUNNING",
          lockOwner: workerId,
        },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          lockedAt: null,
          lockOwner: null,
          lastError: null,
        },
      });

      if (completedGuard.count === 0) {
        return { skipped: true, leaseLost: true, reason: "LEASE_LOST_ON_COMPLETE", job: activeJob };
      }

      const completed = await prisma.pipelineJob.findUnique({ where: { id: jobId } });
      return { success: true, job: completed, pipelineResult };
    }

    const failureMessage = pipelineResult?.errors?.[0] || "Verification stage failed.";
    throw new Error(failureMessage);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const exhausted = activeJob.attemptCount >= activeJob.maxAttempts;
    const nextDelayMs = Math.pow(2, activeJob.attemptCount) * BASE_RETRY_DELAY_SECONDS * 1000;

    // Atomic lease fencing on failure/retry transition: expired worker MUST NOT overwrite newer owner
    const failGuard = await prisma.pipelineJob.updateMany({
      where: {
        id: jobId,
        status: "RUNNING",
        lockOwner: workerId,
      },
      data: {
        status: exhausted ? "DEAD_LETTER" : "FAILED",
        lockedAt: null,
        lockOwner: null,
        lastError: errorMsg.slice(0, 1000),
        nextRunAt: exhausted ? new Date() : new Date(Date.now() + nextDelayMs),
      },
    });

    if (failGuard.count === 0) {
      return { skipped: true, leaseLost: true, reason: "LEASE_LOST_ON_ERROR", job: activeJob };
    }

    const updatedJob = await prisma.pipelineJob.findUnique({ where: { id: jobId } });

    if (exhausted) {
      await prisma.submission
        .update({
          where: { id: activeJob.submissionId },
          data: { status: "FAILED" },
        })
        .catch(() => {});

      await prisma.auditLog
        .create({
          data: {
            actorType: "SYSTEM",
            event: "PIPELINE_DEAD_LETTER",
            entity: "PipelineJob",
            entityId: jobId,
            metadata: {
              submissionId: activeJob.submissionId,
              attemptCount: activeJob.attemptCount,
              lastError: errorMsg.slice(0, 400),
            },
          },
        })
        .catch(() => {});
    }

    return {
      success: false,
      job: updatedJob,
      error: errorMsg,
      deadLetter: exhausted,
    };
  }
}

/**
 * Recovers due PENDING/FAILED jobs and stale RUNNING jobs bounded by maxAttempts.
 */
export async function recoverPendingPipelineJobs(limit = 3) {
  const staleCutoff = new Date(Date.now() - JOB_LEASE_TIMEOUT_MS);
  const dueJobs = await prisma.pipelineJob.findMany({
    where: {
      OR: [
        { status: "PENDING", nextRunAt: { lte: new Date() } },
        { status: "FAILED", nextRunAt: { lte: new Date() } },
        { status: "RUNNING", lockedAt: { lt: staleCutoff } },
      ],
    },
    orderBy: { nextRunAt: "asc" },
    take: limit,
  });

  const results = [];
  for (const job of dueJobs) {
    if (job.attemptCount >= job.maxAttempts) {
      await prisma.pipelineJob.updateMany({
        where: { id: job.id, status: { not: "DEAD_LETTER" } },
        data: { status: "DEAD_LETTER", lockedAt: null, lockOwner: null },
      });
      continue;
    }
    const res = await processPipelineJob(job.id);
    results.push(res);
  }

  // Recover any RECEIVED submissions missing a PipelineJob, stale PROCESSING submissions
  // whose job was prematurely completed/dropped, or IN_REVIEW submissions missing Claim rows.
  const orphanedSubs = await prisma.submission.findMany({
    where: {
      OR: [
        {
          status: "RECEIVED",
          pipelineJobs: { none: {} },
        },
        {
          status: "PROCESSING",
          updatedAt: { lt: staleCutoff },
          pipelineJobs: { none: { status: { in: ["PENDING", "RUNNING"] } } },
        },
        {
          status: "IN_REVIEW",
          claims: { none: {} },
          rawText: { not: null },
          duplicateLinks: { none: {} },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, status: true, rawText: true, language: true },
  });

  for (const sub of orphanedSubs) {
    if (sub.status === "RECEIVED" || sub.status === "PROCESSING") {
      try {
        const isStaleProcessing = sub.status === "PROCESSING";
        const enq = await enqueuePipelineJob(sub.id, { force: isStaleProcessing });
        if (enq?.job?.id && enq.provider === "POSTGRES_QUEUE") {
          const res = await processPipelineJob(enq.job.id, { force: isStaleProcessing });
          results.push(res);
        }
      } catch {
        // Non-fatal recovery guard
      }
      continue;
    }

    const det = extractClaimsDeterministically(sub.rawText || "", sub.language || "en", sub.rawText);
    if (det.claims.length > 0) {
      try {
        const pipelineResult = await runVerificationPipeline(sub.id, { force: true });
        results.push({ success: Boolean(pipelineResult?.success), recoveredSubmissionId: sub.id, pipelineResult });
      } catch {
        // Non-fatal recovery guard
      }
    }
  }

  return results;
}
