"use client";

import { useEffect } from "react";
import { AlertOctagon, RotateCcw, Home } from "lucide-react";
import Link from "next/link";

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error("[Global Application Error Caught]:", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full text-center space-y-6 p-8 rounded-2xl bg-[#252A24] border border-[#454D3E] shadow-sm">
        <div className="w-16 h-16 rounded-2xl bg-[#332515] border border-[#5E4425] text-[#F0B873] mx-auto flex items-center justify-center">
          <AlertOctagon className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-mono uppercase tracking-wider text-[#F0B873] font-bold">
            Runtime Error Handled
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#F1F0E8]">
            System Request Interrupted
          </h1>
          <p className="text-xs text-[#B9BBAF] leading-relaxed">
            An unexpected error occurred while executing this operation. The platform audit monitor has recorded this trace for inspection.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => reset()}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try Again</span>
          </button>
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
