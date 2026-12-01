import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { getSubmitterSubmissions } from "@/lib/submitter/service";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function SubmitterDashboardPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?callbackUrl=/dashboard");
  }

  if (user.role !== "SUBMITTER") {
    redirect("/reviewer");
  }

  const initialData = await getSubmitterSubmissions(user.id);

  return <DashboardClient initialData={initialData} />;
}
