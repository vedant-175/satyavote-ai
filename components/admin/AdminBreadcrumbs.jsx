"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

const SEGMENT_LABELS = {
  admin: "Admin Portal",
  users: "Users",
  roles: "Role Management",
  submissions: "Submissions",
  reviewers: "Reviewers",
  "audit-logs": "Audit Logs",
  monitoring: "System Monitoring",
  settings: "Settings & Health",
};

export function AdminBreadcrumbs({ pathname = "/admin", customItems = null }) {
  if (Array.isArray(customItems) && customItems.length > 0) {
    return (
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#B9BBAF]">
        {customItems.map((item, idx) => {
          const isLast = idx === customItems.length - 1;
          return (
            <span key={item.href || item.label} className="inline-flex items-center gap-1.5">
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#788766]" />}
              {isLast || !item.href ? (
                <span className="text-[#F1F0E8] font-medium truncate max-w-[200px]">
                  {item.label}
                </span>
              ) : (
                <Link href={item.href} className="hover:text-[#F1F0E8] transition-colors">
                  {item.label}
                </Link>
              )}
            </span>
          );
        })}
      </nav>
    );
  }

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, idx) => {
    const href = "/" + segments.slice(0, idx + 1).join("/");
    const label = SEGMENT_LABELS[seg] || (seg.length > 14 ? `#${seg.slice(0, 10)}` : seg);
    return { href, label };
  });

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#B9BBAF] overflow-x-auto">
      {crumbs.map((c, idx) => {
        const isLast = idx === crumbs.length - 1;
        return (
          <span key={c.href} className="inline-flex items-center gap-1.5 shrink-0">
            {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#788766]" />}
            {isLast ? (
              <span className="text-[#F1F0E8] font-semibold">{c.label}</span>
            ) : (
              <Link href={c.href} className="hover:text-[#F1F0E8] transition-colors">
                {c.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
