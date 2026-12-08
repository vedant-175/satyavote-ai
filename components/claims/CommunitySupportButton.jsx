"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ThumbsUp, LogIn, Check } from "lucide-react";
import { useTimedLoading, useTimedPhase } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

let cachedSessionPromise = null;
let cachedSessionAt = 0;

function getSharedAuthState() {
  const now = Date.now();
  if (!cachedSessionPromise || now - cachedSessionAt > 10000) {
    cachedSessionAt = now;
    cachedSessionPromise = fetch("/api/auth/session")
      .then((res) => (res.ok ? res.json() : null))
      .then((sess) => Boolean(sess?.user?.id))
      .catch(() => false);
  }
  return cachedSessionPromise;
}

/**
 * Reusable Community +1 Support control for an existing election claim.
 * Explicitly clarifies that +1 means "deserves attention and verification", never proof of truth.
 */
export function CommunitySupportButton({
  claimId,
  initialSupportCount = 0,
  initialUserSupported,
  initialAuthenticated,
  compact = false,
}) {
  const [supportCount, setSupportCount] = useState(initialSupportCount);
  const [userSupported, setUserSupported] = useState(Boolean(initialUserSupported));
  const [isAuthenticated, setIsAuthenticated] = useState(
    initialAuthenticated !== undefined ? Boolean(initialAuthenticated) : null
  );
  const supportLoader = useTimedLoading();
  const hydratePhase = useTimedPhase(isAuthenticated === null);
  const [error, setError] = useState(null);

  const hasPreloadedAuth = initialAuthenticated !== undefined;
  const hasPreloadedSupport = initialUserSupported !== undefined;

  useEffect(() => {
    if ((hasPreloadedAuth && hasPreloadedSupport) || !claimId) return;
    let active = true;
    async function hydrate() {
      try {
        const [authed, supRes] = await Promise.all([
          hasPreloadedAuth ? Promise.resolve(Boolean(initialAuthenticated)) : getSharedAuthState(),
          hasPreloadedSupport ? Promise.resolve(null) : fetch(`/api/claims/${claimId}/support`),
        ]);
        if (!active) return;
        setIsAuthenticated(authed);
        if (supRes && supRes.ok) {
          const supJson = await supRes.json();
          if (supJson?.data) {
            setSupportCount(supJson.data.supportCount ?? initialSupportCount);
            setUserSupported(Boolean(supJson.data.userSupported));
          }
        }
      } catch {
        if (active) setIsAuthenticated(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [claimId, initialSupportCount, initialAuthenticated, hasPreloadedAuth, hasPreloadedSupport]);

  const handleToggleSupport = async () => {
    if (!claimId || supportLoader.isPending) return;
    setError(null);
    const prevSupported = userSupported;
    const prevCount = supportCount;

    // Optimistic instant update (0ms UI latency), reconciled with server response
    setUserSupported(!prevSupported);
    setSupportCount(Math.max(0, prevCount + (prevSupported ? -1 : 1)));

    try {
      const outcome = await supportLoader.run(async () => {
        const res = await fetch(`/api/claims/${claimId}/support`, {
          method: prevSupported ? "DELETE" : "POST",
        });
        const json = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, json };
      });

      if (!outcome) return;
      if (!outcome.ok) {
        setUserSupported(prevSupported);
        setSupportCount(prevCount);
        if (outcome.status === 401) {
          setIsAuthenticated(false);
          setError("Sign in required to support claims.");
          return;
        }
        setError(outcome.json?.error?.message || "Failed to update support.");
        return;
      }
      if (outcome.json?.data) {
        setSupportCount(outcome.json.data.supportCount ?? prevCount);
        setUserSupported(Boolean(outcome.json.data.userSupported));
      }
    } catch {
      setUserSupported(prevSupported);
      setSupportCount(prevCount);
      setError("Network error while updating community support.");
    }
  };

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2">
        {isAuthenticated ? (
          <LoadingButton
            type="button"
            phase={supportLoader.phase}
            loadingText="Updating..."
            stillProcessingText="Still updating..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            onClick={handleToggleSupport}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              userSupported
                ? "bg-[#1E2E1C] text-[#A3D995] border-[#375231] hover:bg-[#273C24]"
                : "bg-[#252A24] text-[#F1F0E8] border-[#454D3E] hover:border-[#86BF78]"
            }`}
          >
            {userSupported ? (
              <Check className="w-3.5 h-3.5 text-[#A3D995]" />
            ) : (
              <ThumbsUp className="w-3.5 h-3.5 text-[#A3D995]" />
            )}
            <span>{userSupported ? "Supported (+1)" : "+1 Support"}</span>
            <span className="font-mono px-1.5 py-0.2 rounded bg-[#1C211C] border border-[#454D3E] text-[11px]">
              +{supportCount}
            </span>
          </LoadingButton>
        ) : (
          <Link
            href={`/login?callbackUrl=/claims/${claimId}`}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#454D3E] bg-[#252A24] hover:border-[#86BF78] text-[#F1F0E8] inline-flex items-center gap-1.5 transition-colors"
          >
            <LogIn className="w-3.5 h-3.5 text-[#A3D995]" />
            <span>Sign in to +1 Support (+{supportCount})</span>
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono uppercase tracking-wider text-[#B9BBAF]">
              Community Support
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-[#252A24] border border-[#454D3E] text-sm font-mono font-bold text-[#A3D995]">
              +{supportCount}
            </span>
          </div>
          <p className="text-xs text-[#E0EBE0]">
            {supportCount} {supportCount === 1 ? "person has" : "people have"} indicated that this claim deserves attention and verification.
          </p>
        </div>

        <div className="shrink-0">
          {isAuthenticated === false ? (
            <Link
              href={`/login?callbackUrl=/claims/${claimId}`}
              className="px-4 py-2 rounded-lg bg-[#252A24] hover:bg-[#2E352D] border border-[#454D3E] text-xs font-semibold text-[#F1F0E8] inline-flex items-center gap-2 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5 text-[#A3D995]" />
              <span>Sign in to +1 Support</span>
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <LoadingButton
                type="button"
                phase={isAuthenticated === null ? hydratePhase : supportLoader.phase}
                loadingText={isAuthenticated === null ? "Checking..." : "Updating..."}
                stillProcessingText="Still updating..."
                spinnerClassName="w-3.5 h-3.5"
                contentClassName="inline-flex items-center justify-center gap-2"
                onClick={handleToggleSupport}
                disabled={isAuthenticated === null}
                className={`px-4 py-2 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  userSupported
                    ? "bg-[#1E2E1C] text-[#A3D995] border-[#375231] hover:bg-[#2E452B]"
                    : "bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] border-[#788766]"
                }`}
              >
                {userSupported ? (
                  <Check className="w-3.5 h-3.5 text-[#A3D995]" />
                ) : (
                  <ThumbsUp className="w-3.5 h-3.5" />
                )}
                <span>{userSupported ? "Supported (+1) • Withdraw" : "+1 Support"}</span>
              </LoadingButton>
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#B9BBAF] border-t border-[#323830] pt-2">
        Note: Community <strong className="text-[#F1F0E8]">+1 Support</strong> signals public attention priority only — it does <strong className="text-[#F1F0E8]">not</strong> verify truth and never affects AI or reviewer verdicts.
      </p>

      {error && (
        <p className="text-xs text-[#F08C8C]">{error}</p>
      )}
    </div>
  );
}
