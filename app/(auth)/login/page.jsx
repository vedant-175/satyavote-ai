import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { LoginClient } from "./login-client";

export default async function LoginPage() {
  const user = await getCurrentUser();

  if (user?.role) {
    if (user.role === "ADMIN") {
      redirect("/admin");
    }
    if (user.role === "REVIEWER") {
      redirect("/reviewer");
    }
    redirect("/dashboard");
  }

  return <LoginClient />;
}
