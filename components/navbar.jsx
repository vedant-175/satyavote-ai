"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X, LayoutDashboard, Settings } from "lucide-react";
import { VotedHandIcon } from "@/components/VotedHandIcon";
import { signOut } from "next-auth/react";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function Navbar({ user }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const logoutLoader = useTimedLoading();
  const isLoginPage = pathname === "/login";

  const handleLogout = () => {
    logoutLoader.run(async () => {
      await signOut({ callbackUrl: "/" });
    });
  };

  if (pathname.startsWith("/admin")) {
    return null;
  }

  // Navigation bar links: Home, Public Claims, Analytics & Trends
  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/claims", label: "Public Claims" },
    { href: "/analytics", label: "Analytics & Trends" },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#454D3E] bg-[#22271F] text-[#F1F0E8]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-15 flex items-center justify-between gap-4">
        {/* Left: Brand Identity */}
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[#F1F0E8] hover:text-[#A3D995] transition-colors shrink-0"
        >
          <div className="w-7 h-7 rounded-md bg-[#252A24] border border-[#454D3E] flex items-center justify-center text-[#F1F0E8] shadow-xs">
            <VotedHandIcon className="w-5.5 h-5.5" alt="" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-[#F1F0E8]">
            SatyaVote AI
          </span>
        </Link>

        {/* Center: Navigation Links */}
        <nav className="hidden md:flex items-center gap-1 text-xs">
          {navLinks.map((link) => {
            const isActive =
              link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3 py-1.5 rounded-md transition-all duration-200 ${
                  isActive
                    ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24] font-medium"
                }`}
              >
                {link.label}
              </Link>
            );
          })}

          {/* Role-based navigation for Citizen Submitter */}
          {user?.role === "SUBMITTER" && (
            <Link
              href="/dashboard"
              className={`px-3 py-1.5 rounded-md transition-all duration-200 flex items-center gap-1.5 ${
                pathname.startsWith("/dashboard") || pathname.startsWith("/submit")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:text-[#F1F0E8] hover:bg-[#252A24] font-medium"
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </Link>
          )}

          {/* Role-based navigation for Reviewer */}
          {user?.role === "REVIEWER" && (
            <Link
              href="/reviewer"
              className={`px-3 py-1.5 rounded-md transition-all duration-200 ${
                pathname.startsWith("/reviewer")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:text-[#F1F0E8] hover:bg-[#252A24] font-medium"
              }`}
            >
              Review Queue
            </Link>
          )}

          {/* Role-based navigation for Admin */}
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className={`px-3 py-1.5 rounded-md transition-all duration-200 ${
                pathname.startsWith("/admin")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:text-[#F1F0E8] hover:bg-[#252A24] font-medium"
              }`}
            >
              Admin Portal
            </Link>
          )}
        </nav>

        {/* Right: Auth Action */}
        <div className="flex items-center gap-3">
          {/* User Controls or Login Button */}
          {user ? (
            <div className="flex items-center gap-2.5">
              <Link
                href="/settings"
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors flex items-center gap-1.5 shadow-xs ${
                  pathname.startsWith("/settings")
                    ? "bg-[#2D332C] text-[#F1F0E8] border-[#788766] font-semibold"
                    : "bg-[#252A24] hover:bg-[#2D332C] text-[#F1F0E8] border-[#454D3E]"
                }`}
                title={`Profile Settings (${user.email})`}
              >
                <Settings className="w-3 h-3 text-[#A3D995]" />
                <span className="truncate max-w-[110px] hidden sm:inline">
                  {user.name || "Settings"}
                </span>
              </Link>
              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#A3D995]">
                {user.role}
              </span>
              <LoadingButton
                type="button"
                phase={logoutLoader.phase}
                loadingText={<span className="hidden sm:inline">Signing out...</span>}
                stillProcessingText={<span className="hidden sm:inline">Still signing out...</span>}
                spinnerClassName="w-3 h-3 text-[#B9BBAF]"
                contentClassName="inline-flex items-center justify-center gap-1"
                onClick={handleLogout}
                className="px-2.5 py-1 text-xs rounded-md bg-[#252A24] hover:bg-[#2D332C] text-[#F1F0E8] border border-[#454D3E] transition-colors cursor-pointer flex items-center gap-1 shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                title="Sign Out"
              >
                <LogOut className="w-3 h-3 text-[#B9BBAF]" />
                <span className="hidden sm:inline">Logout</span>
              </LoadingButton>
            </div>
          ) : !isLoginPage ? (
            <Link
              href="/login"
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] transition-colors shadow-xs"
            >
              Login
            </Link>
          ) : null}

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1.5 rounded-md bg-[#252A24] border border-[#454D3E] text-[#F1F0E8] hover:bg-[#2D332C] md:hidden cursor-pointer"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#454D3E] bg-[#22271F] px-4 pt-3 pb-4 space-y-1">
          {navLinks.map((link) => {
            const isActive =
              link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`block px-3 py-2 rounded-md text-xs transition-colors ${
                  isActive
                    ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24] font-medium"
                }`}
              >
                {link.label}
              </Link>
            );
          })}

          {user?.role === "SUBMITTER" && (
            <Link
              href="/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2 rounded-md text-xs font-medium ${
                pathname.startsWith("/dashboard") || pathname.startsWith("/submit")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:bg-[#252A24]"
              }`}
            >
              Dashboard
            </Link>
          )}

          {user?.role === "REVIEWER" && (
            <Link
              href="/reviewer"
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2 rounded-md text-xs font-medium ${
                pathname.startsWith("/reviewer")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:bg-[#252A24]"
              }`}
            >
              Review Queue
            </Link>
          )}

          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2 rounded-md text-xs font-medium ${
                pathname.startsWith("/admin")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#A3D995] hover:bg-[#252A24]"
              }`}
            >
              Admin Portal
            </Link>
          )}

          {user && (
            <Link
              href="/settings"
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2 rounded-md text-xs font-medium ${
                pathname.startsWith("/settings")
                  ? "text-[#F1F0E8] bg-[#2D332C] font-semibold border border-[#454D3E]"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
              }`}
            >
              Profile Settings
            </Link>
          )}

          {!user && !isLoginPage && (
            <div className="pt-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="block text-center px-3 py-2 rounded-md text-xs font-semibold bg-[#788766] hover:bg-[#899776] text-[#F1F0E8]"
              >
                Login
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
