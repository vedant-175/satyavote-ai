import { NextResponse, after } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getCurrentUser } from "@/lib/security/rbac";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { validateUrlForSsrf } from "@/lib/security/ssrf";
import { validateImageBuffer, validateImagePayload } from "@/lib/security/upload";
import { submissionInputSchema } from "@/lib/ai/schemas";
import { runVerificationPipeline } from "@/lib/pipeline/orchestrator";

export const maxDuration = 60;

/**
 * Schedules pipeline execution using Next.js `after()` so Vercel keeps the
 * serverless runtime alive after sending HTTP 201, with safe test fallback.
 */
function scheduleVerification(submissionId) {
  const task = () =>
    runVerificationPipeline(submissionId).catch((err) => {
      console.error(`[Background Worker] Pipeline failed for submission #${submissionId}:`, err);
    });

  try {
    after(task);
  } catch {
    setImmediate(task);
  }
}

/**
 * Parses either JSON or multipart/form-data submission requests.
 */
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

    let imageUrl = formData.get("imageUrl") ? String(formData.get("imageUrl")) : null;

    if (file && typeof file === "object" && typeof file.arrayBuffer === "function") {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const check = validateImageBuffer(buffer);
      if (!check.valid) {
        return { error: check.reason };
      }
      imageUrl = `data:${check.mimeType};base64,${buffer.toString("base64")}`;
    }

    return { body: { type, rawText, url, imageUrl, language } };
  }

  const jsonBody = await req.json().catch(() => null);
  return { body: jsonBody };
}

/**
 * POST /api/submissions
 * Ingest election content (link, text, or image) for verification.
 */
export async function POST(req) {
  try {
    const clientIp = getClientIp(req);
    const currentUser = await getCurrentUser();
    const rateLimitKey = currentUser?.id || clientIp;

    // 1. Rate limiting (15 requests per minute per IP or User)
    const rateLimit = await checkRateLimit(rateLimitKey, { limit: 15, windowSeconds: 60 });
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many submission attempts. Please wait before submitting more content.",
          },
        },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil((rateLimit.resetAt - Date.now()) / 1000).toString(),
          },
        }
      );
    }

    // 2. Parse JSON or multipart/form-data and validate with Zod
    const { body, error: parseError } = await parseSubmissionRequest(req);
    if (parseError) {
      return NextResponse.json(
        { error: { code: "INVALID_UPLOAD", message: parseError } },
        { status: 400 }
      );
    }

    const parsed = submissionInputSchema.safeParse(body);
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

    // 4. Server-side binary magic-byte & SSRF validation for IMAGE submissions
    let verifiedImageUrl = null;
    if (type === "IMAGE" && imageUrl) {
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
      verifiedImageUrl = imageCheck.normalizedValue;
    }

    // 5. Persist Submission in Database with status RECEIVED
    const submission = await prisma.submission.create({
      data: {
        type,
        rawText: rawText ? rawText.trim() : null,
        url: verifiedUrl,
        imageUrl: verifiedImageUrl,
        language: language || "en",
        status: "RECEIVED",
        submitterId: currentUser?.id ?? null,
      },
    });

    // 6. Write AuditLog entry
    await prisma.auditLog.create({
      data: {
        actorType: currentUser ? "USER" : "SYSTEM",
        actorId: currentUser?.id ?? null,
        event: "SUBMISSION_RECEIVED",
        entity: "Submission",
        entityId: submission.id,
        metadata: {
          type,
          language: submission.language,
          hasUrl: !!verifiedUrl,
          hasImage: !!verifiedImageUrl,
          textLength: rawText?.length || 0,
          ip: clientIp,
          timestamp: new Date().toISOString(),
        },
      },
    });

    // 7. Trigger Durable Post-Response Background Verification Pipeline
    scheduleVerification(submission.id);

    return NextResponse.json(
      {
        status: "success",
        data: {
          submissionId: submission.id,
          status: submission.status,
          type: submission.type,
          createdAt: submission.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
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
 * Query recent submissions.
 */
export async function GET(req) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const limit = Math.min(parseInt(searchParams.get("limit") || "10", 10), 50);

    const submissions = await prisma.submission.findMany({
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        type: true,
        status: true,
        language: true,
        createdAt: true,
        _count: {
          select: { claims: true },
        },
      },
    });

    return NextResponse.json({
      status: "success",
      data: submissions,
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
