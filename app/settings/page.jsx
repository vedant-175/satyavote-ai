import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Profile Settings | SatyaVote AI",
  description: "Manage account display name and password credentials for SatyaVote AI.",
};

export default async function ProfileSettingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?callbackUrl=/settings");
  }

  return <SettingsClient initialProfile={JSON.parse(JSON.stringify(user))} />;
}
