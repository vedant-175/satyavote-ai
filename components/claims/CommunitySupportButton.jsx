"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ThumbsUp, Loader2, LogIn, Check } from "lucide-react";

/**
 * Reusable Community +1 Support control for an existing election claim.
 * Explicitly clarifies that +1 means "deserves attention and verification", never proof of truth.
 */
export function CommunitySupportButton({
  claimId,
  initialSupportCount = 0,
  initialUserSupported = false,
  compact = false,
}) {
  const [supportCount, setSupportCount] = useState(initialSupportCount);
  const [userSupported, setUserSupported] = useState(initialUserSupported);
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      if (!claimId) return;
      try {
        const [sessRes, supRes] = await Promise.all([
          fetch("/api/auth/session"),
          fetch(`/api/claims/${claimId}/support`),
        ]);
        if (!active) return;
        if (sessRes.ok) {
          const sess = await sessRes.json();
          setIsAuthenticated(Boolean(sess?.user?.id));
        } else {
          setIsAuthenticated(false);
        }
        if (supRes.ok) {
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
  }, [claimId, initialSupportCount]);

  const handleToggleSupport = async () => {
    if (!claimId || loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/claims/${claimId}/support`, {
        method: userSupported ? "DELETE" : "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setIsAuthenticated(false);
          setError("Sign in required to support claims.");
          return;
        }
        setError(json?.error?.message || "Failed to update support.");
        return;
      }
      if (json?.data) {
        setSupportCount(json.data.supportCount ?? supportCount);
        setUserSupported(Boolean(json.data.userSupported));
      }
    } catch {
      setError("Network error while updating community support.");
    } finally {
      setLoading(false);
    }
  };

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2">
        {isAuthenticated ? (
          <button
            type="button"
            onClick={handleToggleSupport}
            disabled={loading}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
              userSupported
                ? "bg-[#1E2E1C] text-[#A3D995] border-[#375231] hover:bg-[#273C24]"
                : "bg-[#252A24] text-[#F1F0E8] border-[#454D3E] hover:border-[#86BF78]"
            }`}
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : userSupported ? (
              <Check className="w-3.5 h-3.5 text-[#A3D995]" />
            ) : (
              <ThumbsUp className="w-3.5 h-3.5 text-[#A3D995]" />
            )}
            <span>{userSupported ? "Supported (+1)" : "+1 Support"}</span>
            <span className="font-mono px-1.5 py-0.2 rounded bg-[#1C211C] border border-[#454D3E] text-[11px]">
              +{supportCount}
            </span>
          </button>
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
              <button
                type="button"
                onClick={handleToggleSupport}
                disabled={loading || isAuthenticated === null}
                className={`px-4 py-2 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 ${
                  userSupported
                    ? "bg-[#1E2E1C] text-[#A3D995] border-[#375231] hover:bg-[#2E452B]"
                    : "bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] border-[#788766]"
                }`}
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : userSupported ? (
                  <Check className="w-3.5 h-3.5 text-[#A3D995]" />
                ) : (
                  <ThumbsUp className="w-3.5 h-3.5" />
                )}
                <span>{userSupported ? "Supported (+1) • Withdraw" : "+1 Support"}</span>
              </button>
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
