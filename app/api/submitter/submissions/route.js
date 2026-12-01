import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security/rbac";
import { getSubmitterSubmissions } from "@/lib/submitter/service";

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

    const data = await getSubmitterSubmissions(currentUser.id);

    return NextResponse.json({
      status: "success",
      data,
    });
  } catch (error) {
    console.error("Error fetching submitter submissions:", error);
    return NextResponse.json(
      { error: "Failed to load submission dashboard." },
      { status: 500 }
    );
  }
}
