"use client";

import { AlertCircle } from "lucide-react";
import { useTimedPhase } from "@/lib/hooks/use-timed-loading";
import { InlineLoadingStatus } from "@/components/ui/LoadingIndicator";

export function AdminDataTable({
  columns = [],
  rows = [],
  rowKey = (row) => row.id,
  loading = false,
  loadingPhase: externalPhase,
  error = null,
  emptyMessage = "No matching records found.",
  onRetry,
}) {
  const fallbackPhase = useTimedPhase(Boolean(loading && !externalPhase));
  const phase = externalPhase ?? fallbackPhase;
  const isBusy = loading || phase !== "idle";
  const animating = phase === "animating";
  if (error) {
    return (
      <div className="p-6 rounded-xl bg-[#331C1C]/70 border border-[#5E2B2B] text-center space-y-3">
        <AlertCircle className="w-6 h-6 text-[#F08C8C] mx-auto" />
        <p className="text-xs sm:text-sm text-[#F08C8C]">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 rounded-md bg-[#252A24] border border-[#5E2B2B] text-xs text-[#F1F0E8] hover:bg-[#2D332C] cursor-pointer"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-[#252A24] border border-[#454D3E] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#454D3E] bg-[#1C211C] text-[11px] font-mono uppercase tracking-wider text-[#B9BBAF]">
              {columns.map((col) => (
                <th key={col.key} className={`py-3 px-4 font-semibold ${col.headerClassName || ""}`}>
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#454D3E]/70 text-xs sm:text-sm" aria-busy={isBusy}>
            {isBusy ? (
              <>
                <tr>
                  <td colSpan={columns.length} className="py-4 px-4 bg-[#1C211C]/50">
                    <InlineLoadingStatus
                      phase={phase === "idle" ? "animating" : phase}
                      loadingText="Loading records..."
                      stillProcessingText="Still loading records..."
                    />
                  </td>
                </tr>
                {Array.from({ length: 4 }).map((_, rIdx) => (
                  <tr key={`skeleton-${rIdx}`}>
                    {columns.map((col) => (
                      <td key={col.key} className="py-3.5 px-4">
                        <div
                          className={`h-4 rounded bg-[#1C211C] ${
                            animating ? "animate-pulse" : ""
                          }`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-xs text-[#B9BBAF]">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-[#2A3029] transition-colors">
                  {columns.map((col) => (
                    <td key={col.key} className={`py-3 px-4 align-top ${col.cellClassName || ""}`}>
                      {col.render ? col.render(row) : row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
