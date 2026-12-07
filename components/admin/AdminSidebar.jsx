"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  FileText,
  UserCheck,
  ScrollText,
  Activity,
  Settings,
  ExternalLink,
  X,
} from "lucide-react";
import { VotedHandIcon } from "@/components/VotedHandIcon";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/roles", label: "Roles", icon: ShieldCheck },
  { href: "/admin/submissions", label: "Submissions", icon: FileText },
  { href: "/admin/reviewers", label: "Reviewers", icon: UserCheck },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText },
  { href: "/admin/monitoring", label: "Monitoring", icon: Activity },
  { href: "/admin/settings", label: "Settings & Health", icon: Settings },
];

export function AdminSidebar({ mobileOpen = false, onClose }) {
  const pathname = usePathname();

  const renderLinks = (isMobile = false) => (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-3 pt-2">
          <Link href="/admin" className="flex items-center gap-2.5 text-[#F1F0E8]">
            <div className="w-8 h-8 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center">
              <VotedHandIcon className="w-6.5 h-6.5" alt="" />
            </div>
            <div>
              <span className="font-semibold text-sm block leading-tight">SatyaVote AI</span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#F0B873]">
                Admin Portal
              </span>
            </div>
          </Link>
          {isMobile && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation drawer"
              className="p-1.5 rounded-md text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2D332C] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav aria-label="Admin Portal navigation" className="space-y-1 px-2">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={isMobile ? onClose : undefined}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs sm:text-sm transition-colors ${
                  active
                    ? "bg-[#2D332C] text-[#F1F0E8] font-semibold border border-[#788766]"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24] border border-transparent"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#A3D995]" : "text-[#B9BBAF]"}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-3 border-t border-[#454D3E] space-y-2">
        <Link
          href="/claims"
          className="flex items-center justify-between px-3 py-2 rounded-lg text-xs text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24] transition-colors"
        >
          <span>Public Platform</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[#454D3E] bg-[#22271F] min-h-screen sticky top-0 max-h-screen py-4">
        {renderLinks(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onClose} aria-hidden="true" />
          <aside className="relative z-10 w-68 max-w-[85vw] bg-[#22271F] border-r border-[#454D3E] py-4 h-full overflow-y-auto">
            {renderLinks(true)}
          </aside>
        </div>
      )}
    </>
  );
}
