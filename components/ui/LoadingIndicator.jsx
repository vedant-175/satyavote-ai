"use client";

import { Loader2, Clock } from "lucide-react";
import { useTimedPhase } from "@/lib/hooks/use-timed-loading";

/**
 * Reusable action button with built-in 1-second capped loading animation,
 * duplicate-click prevention, accessible aria-busy, and layout-preserving dimensions.
 */
export function LoadingButton({
  phase: externalPhase,
  loading = false,
  loadingText = "Processing...",
  stillProcessingText = "Still processing...",
  spinnerClassName = "w-3.5 h-3.5",
  contentClassName = "inline-flex items-center justify-center gap-1.5",
  disabled = false,
  className = "",
  type = "button",
  children,
  ...props
}) {
  const fallbackPhase = useTimedPhase(Boolean(loading && !externalPhase));
  const phase = externalPhase ?? fallbackPhase;
  const isPending = phase !== "idle";

  return (
    <button
      type={type}
      disabled={disabled || isPending}
      aria-busy={isPending}
      className={className}
      {...props}
    >
      <span className="inline-grid place-items-center">
        <span
          aria-hidden={isPending ? "true" : undefined}
          className={`col-start-1 row-start-1 ${contentClassName} ${
            isPending ? "invisible pointer-events-none" : ""
          }`}
        >
          {children}
        </span>

        {isPending && (
          <span
            className={`col-start-1 row-start-1 ${contentClassName} whitespace-nowrap`}
          >
            {phase === "animating" ? (
              <Loader2
                className={`${spinnerClassName} animate-spin shrink-0`}
                aria-hidden="true"
              />
            ) : (
              <Clock
                className={`${spinnerClassName} shrink-0 opacity-90`}
                aria-hidden="true"
              />
            )}
            <span>
              {phase === "still_processing" ? stillProcessingText : loadingText}
            </span>
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * Component-level / row-level loading status indicator with 1s animation cap.
 */
export function InlineLoadingStatus({
  phase = "idle",
  loadingText = "Processing...",
  stillProcessingText = "Still processing...",
  className = "",
}) {
  if (phase === "idle") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 text-xs font-mono ${
        phase === "still_processing" ? "text-[#F0B873]" : "text-[#B9BBAF]"
      } ${className}`}
    >
      {phase === "animating" ? (
        <Loader2
          className="w-3.5 h-3.5 animate-spin text-[#A3D995] shrink-0"
          aria-hidden="true"
        />
      ) : (
        <Clock className="w-3.5 h-3.5 text-[#F0B873] shrink-0" aria-hidden="true" />
      )}
      <span>{phase === "still_processing" ? stillProcessingText : loadingText}</span>
    </div>
  );
}

/**
 * Subtle card list skeleton for search/filter/refresh states.
 * Stops pulsing/spinning after 1 second while indicating ongoing loading.
 */
export function CardListSkeleton({
  phase = "animating",
  count = 3,
  loadingText = "Updating records...",
  stillProcessingText = "Still loading records...",
}) {
  const animating = phase === "animating";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="space-y-4"
    >
      <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#252A24] border border-[#454D3E]">
        <InlineLoadingStatus
          phase={phase}
          loadingText={loadingText}
          stillProcessingText={stillProcessingText}
        />
      </div>

      <div className="bg-[#252A24] border border-[#454D3E] rounded-xl divide-y divide-[#454D3E] overflow-hidden">
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div
                  className={`h-5 w-16 rounded bg-[#1C211C] border border-[#454D3E] ${
                    animating ? "animate-pulse" : ""
                  }`}
                />
                <div
                  className={`h-5 w-24 rounded bg-[#1C211C] border border-[#454D3E] ${
                    animating ? "animate-pulse" : ""
                  }`}
                />
              </div>
              <div
                className={`h-4 w-20 rounded bg-[#1C211C] ${
                  animating ? "animate-pulse" : ""
                }`}
              />
            </div>
            <div
              className={`h-5 w-5/6 rounded bg-[#1C211C] ${
                animating ? "animate-pulse" : ""
              }`}
            />
            <div
              className={`h-4 w-2/3 rounded bg-[#1C211C] ${
                animating ? "animate-pulse" : ""
              }`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Route-level skeleton loader for Next.js App Router loading.jsx fallbacks.
 * Automatically caps initial animation at 1 second and transitions to static status.
 */
export function PageSkeleton({
  title = "Loading page...",
  cards = 4,
  narrow = true,
}) {
  const phase = useTimedPhase(true);
  const animating = phase === "animating";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`${
        narrow
          ? "max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10"
          : "w-full space-y-6"
      } space-y-6 text-[#F1F0E8]`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#454D3E]">
        <div className="space-y-2 flex-1 min-w-[200px]">
          <div
            className={`h-3 w-36 rounded bg-[#252A24] ${
              animating ? "animate-pulse" : ""
            }`}
          />
          <div
            className={`h-8 w-64 max-w-full rounded bg-[#252A24] ${
              animating ? "animate-pulse" : ""
            }`}
          />
          <div
            className={`h-4 w-80 max-w-full rounded bg-[#252A24] ${
              animating ? "animate-pulse" : ""
            }`}
          />
        </div>
        <InlineLoadingStatus
          phase={phase}
          loadingText={title}
          stillProcessingText="Still processing..."
          className="px-3 py-1.5 rounded-lg bg-[#252A24] border border-[#454D3E]"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2.5"
          >
            <div
              className={`h-3 w-24 rounded bg-[#1C211C] ${
                animating ? "animate-pulse" : ""
              }`}
            />
            <div
              className={`h-7 w-16 rounded bg-[#1C211C] ${
                animating ? "animate-pulse" : ""
              }`}
            />
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-[#252A24] border border-[#454D3E] p-6 space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className={`h-12 rounded-lg bg-[#1C211C] border border-[#454D3E]/60 ${
              animating ? "animate-pulse" : ""
            }`}
          />
        ))}
      </div>
    </div>
  );
}
