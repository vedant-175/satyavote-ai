"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

export function AdminPagination({
  page = 1,
  totalPages = 1,
  total = 0,
  onPageChange,
  disabled = false,
}) {
  if (totalPages <= 1 && total === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#454D3E] text-xs text-[#B9BBAF]">
      <span>
        Page <strong className="text-[#F1F0E8]">{page}</strong> of{" "}
        <strong className="text-[#F1F0E8]">{totalPages}</strong> &middot;{" "}
        <span className="font-mono">{total}</span> total record(s)
      </span>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-md bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#F1F0E8] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-md bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#F1F0E8] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
