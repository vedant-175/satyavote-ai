"use client";

import { useState, useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useTimedPhase } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  loadingText = "Updating...",
  stillProcessingText = "Still processing...",
  danger = false,
  requireReason = false,
  reasonLabel = "Administrative Reason",
  reasonPlaceholder = "Document reason for the audit log (min 3 characters)...",
  loading = false,
  loadingPhase: externalPhase,
  error = null,
  onConfirm,
  onClose,
}) {
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState(null);
  const fallbackPhase = useTimedPhase(Boolean(loading && !externalPhase));
  const phase = externalPhase ?? fallbackPhase;
  const isBusy = loading || phase !== "idle";

  useEffect(() => {
    if (open) {
      setReason("");
      setLocalError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleConfirm = (e) => {
    e.preventDefault();
    if (requireReason && reason.trim().length < 3) {
      setLocalError("Please enter a reason of at least 3 characters.");
      return;
    }
    setLocalError(null);
    onConfirm(reason.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
    >
      <div className="w-full max-w-md rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl p-6 space-y-4 text-[#F1F0E8]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center border ${
                danger
                  ? "bg-[#331C1C] border-[#5E2B2B] text-[#F08C8C]"
                  : "bg-[#332515] border-[#5E4425] text-[#F0B873]"
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 id="admin-confirm-title" className="text-base font-semibold">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close dialog"
            className="text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">{description}</p>

        <form onSubmit={handleConfirm} className="space-y-4">
          {requireReason && (
            <div>
              <label
                htmlFor="admin-confirm-reason"
                className="block text-xs font-medium text-[#F1F0E8] mb-1.5"
              >
                {reasonLabel}
              </label>
              <textarea
                id="admin-confirm-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                required
                minLength={3}
                maxLength={300}
                placeholder={reasonPlaceholder}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
              />
            </div>
          )}

          {(localError || error) && (
            <div className="p-2.5 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
              {localError || error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="px-3.5 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs font-medium text-[#F1F0E8] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              phase={phase === "idle" && isBusy ? "animating" : phase}
              loadingText={loadingText}
              stillProcessingText={stillProcessingText}
              spinnerClassName="w-3.5 h-3.5"
              contentClassName="inline-flex items-center justify-center gap-1.5"
              disabled={isBusy}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                danger
                  ? "bg-[#993B3B] hover:bg-[#B24747] text-white"
                  : "bg-[#788766] hover:bg-[#899776] text-[#F1F0E8]"
              }`}
            >
              <span>{confirmLabel}</span>
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
}
