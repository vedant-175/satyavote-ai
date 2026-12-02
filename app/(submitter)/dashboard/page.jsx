import { redirect } from "next/navigation";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import { getSubmitterSubmissions } from "@/lib/submitter/service";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function SubmitterDashboardPage() {
  const jwtUser = await peekJwtSession();
  if (!jwtUser) {
    redirect("/login?callbackUrl=/dashboard");
  }
  if (jwtUser.role !== "SUBMITTER") {
    const user = await getCurrentUser();
    if (!user) redirect("/login?callbackUrl=/dashboard");
    redirect("/reviewer");
  }

  const [user, initialData] = await Promise.all([
    getCurrentUser(),
    getSubmitterSubmissions(jwtUser.id),
  ]);

  if (!user) {
    redirect("/login?callbackUrl=/dashboard");
  }
  if (user.role !== "SUBMITTER") {
    redirect("/reviewer");
  }

  return <DashboardClient initialData={initialData} />;
}
