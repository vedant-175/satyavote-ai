import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/rbac";
import { getAuthorizedSubmissionImage } from "@/lib/submissions/service";

/**
 * GET /api/submissions/[id]/image
 * Authenticated proxy for private submission image objects.
 */
export async function GET(_req, { params }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    const result = await getAuthorizedSubmissionImage({ id, user });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return new NextResponse(result.buffer, {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (err) {
    console.error("Error serving private submission image:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Unable to retrieve private image object." } },
      { status: 500 }
    );
  }
}
