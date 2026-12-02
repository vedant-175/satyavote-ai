"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Footer() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) {
    return null;
  }

  return (
    <footer className="relative z-20 border-t border-[#454D3E] bg-[#22271F] text-[#B9BBAF] text-xs py-6 mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
        <div className="space-y-1">
          <span className="font-semibold text-[#F1F0E8] block">SatyaVote AI</span>
          <p className="text-xs text-[#B9BBAF]">
            AI-assisted election information verification and human review platform.
          </p>
        </div>
        <nav aria-label="Footer links" className="flex flex-wrap items-center justify-center gap-5 text-xs">
          <Link href="/claims" className="text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors duration-200">
            Public Claims
          </Link>
          <Link href="/analytics" className="text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors duration-200">
            Analytics &amp; Trends
          </Link>
        </nav>
      </div>
    </footer>
  );
}
