import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { LoginClient } from "./login-client";

export default async function LoginPage() {
  const session = await auth();

  if (session?.user?.role) {
    if (session.user.role === "REVIEWER" || session.user.role === "ADMIN") {
      redirect("/reviewer");
    }
    redirect("/dashboard");
  }

  return (
    <Suspense
      fallback={
        <div className="flex-1 w-full bg-[#747D62] flex items-center justify-center p-8 text-[#F1F0E8] text-xs">
          Loading sign in...
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
