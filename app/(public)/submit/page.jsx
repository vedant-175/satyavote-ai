import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { SubmitClient } from "./submit-client";

export const dynamic = "force-dynamic";

export default async function SubmitPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?callbackUrl=/submit");
  }

  if (user.role === "REVIEWER") {
    redirect("/reviewer");
  }

  return <SubmitClient />;
}
