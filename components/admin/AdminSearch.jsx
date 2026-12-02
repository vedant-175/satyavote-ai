"use client";

import { Search, X } from "lucide-react";

export function AdminSearch({
  value,
  onChange,
  onSubmit,
  placeholder = "Search...",
  ariaLabel = "Search records",
}) {
  return (
    <div className="relative flex-1 min-w-[200px]">
      <Search className="w-4 h-4 text-[#B9BBAF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && typeof onSubmit === "function") {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766] transition-colors"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
