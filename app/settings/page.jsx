import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { getUserProfile } from "@/lib/security/password";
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

  const profile = await getUserProfile(user.id);
  if (!profile) {
    redirect("/login?callbackUrl=/settings");
  }

  return <SettingsClient initialProfile={JSON.parse(JSON.stringify(profile))} />;
}
