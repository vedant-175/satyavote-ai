import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { AdminPortalShell } from "@/components/admin/AdminPortalShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?callbackUrl=/admin");
  }

  if (user.role !== "ADMIN") {
    redirect("/unauthorized");
  }

  return <AdminPortalShell user={user}>{children}</AdminPortalShell>;
}
