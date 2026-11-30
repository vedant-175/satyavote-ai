import Link from "next/link";
import { ShieldAlert, Home, Search } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full text-center space-y-6 p-8 rounded-2xl bg-[#252A24] border border-[#454D3E] shadow-sm">
        <div className="w-16 h-16 rounded-2xl bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] mx-auto flex items-center justify-center">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-mono uppercase tracking-wider text-[#F08C8C] font-bold">
            HTTP 404 &bull; Record Not Found
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#F1F0E8]">
            Election Record Unavailable
          </h1>
          <p className="text-xs text-[#B9BBAF] leading-relaxed">
            The verification report, claim ID, or resource you requested could not be located in the certified database. It may be pending human review or does not exist.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href="/claims"
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
          >
            <Search className="w-4 h-4" />
            <span>Search Public Claims</span>
          </Link>
          <Link
            href="/"
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] text-[#B9BBAF] hover:text-[#F1F0E8] text-xs font-semibold border border-[#454D3E] flex items-center justify-center gap-2 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Return to Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
