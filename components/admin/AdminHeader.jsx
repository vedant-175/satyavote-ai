"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Menu, ChevronDown, Settings, LogOut, UserCheck } from "lucide-react";
import { AdminBreadcrumbs } from "./AdminBreadcrumbs";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function AdminHeader({ user, onOpenMobileNav }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const signOutLoader = useTimedLoading();

  const handleSignOut = () => {
    signOutLoader.run(async () => {
      await signOut({ callbackUrl: "/login" });
    });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#454D3E] bg-[#22271F]/95 backdrop-blur px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open admin navigation"
          className="lg:hidden p-2 rounded-lg bg-[#252A24] border border-[#454D3E] text-[#F1F0E8] hover:bg-[#2D332C] cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        <AdminBreadcrumbs pathname={pathname} />
      </div>

      <div className="relative flex items-center gap-3 shrink-0">
        <AdminStatusBadge value={user?.role || "ADMIN"} />

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] cursor-pointer transition-colors"
        >
          <UserCheck className="w-3.5 h-3.5 text-[#A3D995]" />
          <span className="max-w-[140px] truncate hidden sm:inline">
            {user?.name || user?.email}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-[#B9BBAF]" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-12 w-56 rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl py-2 z-50 text-xs"
          >
            <div className="px-3.5 py-2 border-b border-[#454D3E] space-y-0.5">
              <p className="font-semibold text-[#F1F0E8] truncate">{user?.name || "Administrator"}</p>
              <p className="text-[11px] font-mono text-[#B9BBAF] truncate">{user?.email}</p>
            </div>
            <Link
              href="/settings"
              onClick={() => setMenuOpen(false)}
              role="menuitem"
              className="flex items-center gap-2 px-3.5 py-2 text-[#F1F0E8] hover:bg-[#2D332C]"
            >
              <Settings className="w-3.5 h-3.5 text-[#A3D995]" />
              <span>Account &amp; Password Settings</span>
            </Link>
            <Link
              href="/forgot-password?role=ADMIN"
              onClick={() => setMenuOpen(false)}
              role="menuitem"
              className="flex items-center gap-2 px-3.5 py-2 text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2D332C]"
            >
              <Settings className="w-3.5 h-3.5 text-[#F0B873]" />
              <span>Email Password Reset</span>
            </Link>
            <LoadingButton
              type="button"
              role="menuitem"
              phase={signOutLoader.phase}
              loadingText="Signing out..."
              stillProcessingText="Still signing out..."
              spinnerClassName="w-3.5 h-3.5"
              contentClassName="inline-flex items-center gap-2"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-[#F08C8C] hover:bg-[#331C1C] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </LoadingButton>
          </div>
        )}
      </div>
    </header>
  );
}
