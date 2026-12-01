import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getSubmitterSubmissions } from "@/lib/submitter/service";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function SubmitterDashboardPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/dashboard");
  }

  if (session.user.role !== "SUBMITTER" && session.user.role !== "ADMIN") {
    redirect("/reviewer");
  }

  const initialData = await getSubmitterSubmissions(session.user.id);

  return <DashboardClient initialData={initialData} />;
}
