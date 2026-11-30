import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { enforceRbac } from "@/lib/security/rbac";
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_POLICIES,
  buildRateLimitErrorResponse,
} from "@/lib/security/rate-limit";
import { validateUrlForSsrf } from "@/lib/security/ssrf";
import { readUploadedFileSafely, validateImagePayload } from "@/lib/security/upload";
import { uploadPrivateImage, deleteStoredImage } from "@/lib/security/storage";
import { submissionInputSchema } from "@/lib/ai/schemas";
import { enqueuePipelineJob, processPipelineJob } from "@/lib/pipeline/queue";

export const maxDuration = 60;

function scheduleDurableJobExecution(jobId) {
  const task = () =>
    processPipelineJob(jobId).catch((err) => {
      console.error(`[Worker] Failed processing PipelineJob #${jobId}:`, err);
    });

  try {
    after(task);
  } catch {
    setImmediate(task);
  }
}

async function parseSubmissionRequest(req) {
  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    if (!formData) return { error: "Invalid multipart form payload." };

    const type = String(formData.get("type") || "IMAGE").toUpperCase();
    const rawText = formData.get("rawText") ? String(formData.get("rawText")) : null;
    const url = formData.get("url") ? String(formData.get("url")) : null;
    const language = formData.get("language") ? String(formData.get("language")) : "en";
    const file = formData.get("file");

    if (file && typeof file === "object") {
      const check = await readUploadedFileSafely(file);
      if (!check.valid) {
        return { error: check.reason };
      }
      return {
        body: { type, rawText, url, imageUrl: null, language },
        uploadedBinary: {
          buffer: check.buffer,
          mimeType: check.mimeType,
          byteLength: check.byteLength,
        },
      };
    }

    const imageUrl = formData.get("imageUrl") ? String(formData.get("imageUrl")) : null;
    return { body: { type, rawText, url, imageUrl, language }, uploadedBinary: null };
  }

  const jsonBody = await req.json().catch(() => null);
  return { body: jsonBody, uploadedBinary: null };
}

/**
 * POST /api/submissions
 * Authenticated citizen/admin endpoint to ingest LINK, TEXT, or IMAGE submissions.
 */
export async function POST(req) {
  let uploadedStorageRef = null;

  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const clientIp = getClientIp(req);

    // 1. Parse payload cleanly to select appropriate rate-limit bucket
    const { body, uploadedBinary, error: parseError } = await parseSubmissionRequest(req);
    if (parseError) {
      return NextResponse.json(
        { error: { code: "INVALID_UPLOAD", message: parseError } },
        { status: 400 }
      );
    }

    const isImageSubmission = body?.type === "IMAGE" || Boolean(uploadedBinary);
    const policy = isImageSubmission ? RATE_LIMIT_POLICIES.UPLOAD : RATE_LIMIT_POLICIES.SUBMISSION;
    const rateLimit = await checkRateLimit(
      `${isImageSubmission ? "upload" : "submission"}:${user.id}:${clientIp}`,
      policy
    );
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(
        NextResponse,
        rateLimit,
        "Too many submission attempts. Please wait before submitting more content."
      );
    }

    // 2. Validate with Zod (handle IMAGE binary upload cleanly)
    const validationTarget = uploadedBinary
      ? { ...body, imageUrl: "https://storage.internal/binary-upload" }
      : body;

    const parsed = submissionInputSchema.safeParse(validationTarget);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: firstIssue ? firstIssue.message : "Invalid submission payload.",
          },
        },
        { status: 400 }
      );
    }

    const { type, rawText, url, imageUrl, language } = parsed.data;

    // 3. SSRF validation for LINK submissions
    let verifiedUrl = null;
    if (type === "LINK" && url) {
      const ssrfCheck = await validateUrlForSsrf(url);
      if (!ssrfCheck.valid) {
        return NextResponse.json(
          {
            error: {
              code: "SSRF_GUARD_REJECTED",
              message: ssrfCheck.reason || "The supplied URL is not permitted for security reasons.",
            },
          },
          { status: 400 }
        );
      }
      verifiedUrl = ssrfCheck.normalizedUrl || url;
    }

    // 4. Image Validation & Private Object Storage Persistence (never store raw base64 in Postgres)
    let verifiedExternalImageUrl = null;
    let imageStorageKey = null;
    let imageMimeType = null;
    let imageSizeBytes = null;

    if (type === "IMAGE") {
      if (uploadedBinary) {
        const stored = await uploadPrivateImage({
          buffer: uploadedBinary.buffer,
          mimeType: uploadedBinary.mimeType,
          ownerId: user.id,
        });
        imageStorageKey = stored.storageRef;
        imageMimeType = stored.mimeType;
        imageSizeBytes = stored.byteLength;
        uploadedStorageRef = stored.storageRef;
      } else if (imageUrl) {
        const imageCheck = await validateImagePayload(imageUrl);
        if (!imageCheck.valid) {
          return NextResponse.json(
            {
              error: {
                code: "INVALID_IMAGE",
                message: imageCheck.reason || "Image failed security validation.",
              },
            },
            { status: 400 }
          );
        }

        if (imageCheck.kind === "BINARY_UPLOAD") {
          const stored = await uploadPrivateImage({
            buffer: imageCheck.buffer,
            mimeType: imageCheck.mimeType,
            ownerId: user.id,
          });
          imageStorageKey = stored.storageRef;
          imageMimeType = stored.mimeType;
          imageSizeBytes = stored.byteLength;
          uploadedStorageRef = stored.storageRef;
        } else {
          verifiedExternalImageUrl = imageCheck.normalizedValue;
        }
      }
    }

    // 5. Persist Submission with explicit ownership
    const submission = await prisma.submission.create({
      data: {
        type,
        rawText: rawText ? rawText.trim() : null,
        url: verifiedUrl,
        imageUrl: verifiedExternalImageUrl,
        imageStorageKey,
        imageMimeType,
        imageSizeBytes,
        language: language || "en",
        status: "RECEIVED",
        submitterId: user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: user.id,
        event: "SUBMISSION_RECEIVED",
        entity: "Submission",
        entityId: submission.id,
        metadata: {
          type,
          language: submission.language,
          hasUrl: Boolean(verifiedUrl),
          hasStoredImage: Boolean(imageStorageKey),
          hasExternalImageUrl: Boolean(verifiedExternalImageUrl),
          ip: clientIp,
          timestamp: new Date().toISOString(),
        },
      },
    });

    // 6. Enqueue durable PipelineJob
    const queued = await enqueuePipelineJob(submission.id, { requestedBy: user.id });
    if (queued.provider === "POSTGRES_QUEUE" && queued.job?.id) {
      scheduleDurableJobExecution(queued.job.id);
    }

    return NextResponse.json(
      {
        status: "success",
        data: {
          submissionId: submission.id,
          jobId: queued.job?.id || null,
          queueProvider: queued.provider,
          status: submission.status,
          type: submission.type,
          createdAt: submission.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    // Cleanup orphaned uploaded object if database insert failed
    if (uploadedStorageRef) {
      await deleteStoredImage(uploadedStorageRef).catch(() => {});
    }

    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("STORAGE_NOT_CONFIGURED")) {
      return NextResponse.json(
        {
          error: {
            code: "STORAGE_UNAVAILABLE",
            message: "Image upload service is not configured on this deployment.",
          },
        },
        { status: 503 }
      );
    }

    console.error("Unhandled error in POST /api/submissions:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred while processing the submission.",
        },
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/submissions
 * Authenticated, role-scoped, database-paginated submission listing.
 * Citizens see ONLY their own submissions.
 */
export async function GET(req) {
  try {
    const { user, errorResponse } = await enforceRbac(["SUBMITTER", "REVIEWER", "ADMIN"]);
    if (errorResponse) return errorResponse;

    const rateLimit = await checkRateLimit(`sub-list:${user.id}`, RATE_LIMIT_POLICIES.SUBMISSION);
    if (!rateLimit.success) {
      return buildRateLimitErrorResponse(NextResponse, rateLimit);
    }

    const searchParams = req.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "15", 10) || 15));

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
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          type: true,
          status: true,
          language: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { claims: true },
          },
        },
      }),
    ]);

    return NextResponse.json({
      status: "success",
      data: {
        submissions,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    console.error("Unhandled error in GET /api/submissions:", error);
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to fetch submissions.",
        },
      },
      { status: 500 }
    );
  }
}
