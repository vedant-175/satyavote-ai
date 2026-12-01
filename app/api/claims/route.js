import { NextResponse } from "next/server";
import { getPublicClaims } from "@/lib/claims/service";

/**
 * GET /api/claims
 * Public claims catalog with search, filtering, and pagination.
 * Only reviewer-approved claims are publicly accessible.
 * Module 4: Human Review & Public Reporting - Ayush
 */
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const data = await getPublicClaims({
      search: searchParams.get("search") || "",
      verdict: searchParams.get("verdict") || "ALL",
      topic: searchParams.get("topic") || "ALL",
      state: searchParams.get("state") || "ALL",
      language: searchParams.get("language") || "ALL",
      sort: searchParams.get("sort") || "recency",
      page: parseInt(searchParams.get("page") || "1", 10),
      limit: parseInt(searchParams.get("limit") || "20", 10),
      summary: searchParams.get("view") === "summary",
    });

    return NextResponse.json({
      status: "success",
      data,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load public claims catalog.";
    return NextResponse.json(
      { error: { code: "INTERNAL_SERVER_ERROR", message } },
      { status: 500 }
    );
  }
}
