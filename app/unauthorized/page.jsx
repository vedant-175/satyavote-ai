import Link from "next/link";
import { ShieldAlert, ArrowLeft, LogIn } from "lucide-react";
import { auth } from "@/auth";

export default async function UnauthorizedPage() {
  const session = await auth();

  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-[#252A24] border border-[#454D3E] rounded-xl p-8 shadow-sm text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-[#331C1C] border border-[#5E2B2B] flex items-center justify-center text-[#F08C8C] mb-5">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-[#F1F0E8] mb-2">Access Restricted (403 Forbidden)</h1>
        <div className="text-sm text-[#B9BBAF] mb-6 leading-relaxed">
          You do not have the required role privileges to access this area.
          {session?.user ? (
            <span className="block mt-2 font-mono text-xs text-[#F0B873] bg-[#332515] py-1 px-2 rounded border border-[#5E4425]">
              Current Session: {session.user.email} (Role: {session.user.role})
            </span>
          ) : (
            <span className="block mt-2 text-xs text-[#B9BBAF]">
              You are currently browsing as an unauthenticated guest.
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <Link
            href="/login"
            className="w-full py-2.5 px-4 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <LogIn className="w-4 h-4" />
            <span>Switch Role or Login</span>
          </Link>
          <Link
            href="/"
            className="w-full py-2.5 px-4 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] text-[#B9BBAF] hover:text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors border border-[#454D3E]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Public Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
