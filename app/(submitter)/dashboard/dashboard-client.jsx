"use client";

import { useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, ArrowRight, RefreshCw } from "lucide-react";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton, InlineLoadingStatus } from "@/components/ui/LoadingIndicator";

export function DashboardClient({ initialData }) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const refreshLoader = useTimedLoading();
  const runRefresh = refreshLoader.run;
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");

  const fetchSubmissions = useCallback(async () => {
    try {
      const outcome = await runRefresh(async () => {
        const res = await fetch("/api/submitter/submissions");
        const json = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, json };
      });

      if (!outcome) return;
      if (!outcome.ok) {
        if (outcome.status === 401) {
          router.replace("/login");
          return;
        }
        if (outcome.status === 403) {
          router.replace("/reviewer");
          return;
        }
        throw new Error(outcome.json?.error?.message || "Failed to load submissions.");
      }

      setData(outcome.json.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error refreshing dashboard.");
    }
  }, [runRefresh, router]);

  const metrics = data?.metrics || { total: 0, pending: 0, published: 0, rejected: 0 };
  const submissions = useMemo(() => data?.submissions || [], [data]);

  const filteredSubmissions = useMemo(() => {
    if (statusFilter === "UNDER_REVIEW") {
      return submissions.filter((s) => s.status === "Under Review" || s.status === "Submitted");
    }
    if (statusFilter === "PUBLISHED") {
      return submissions.filter((s) => s.rawStatus === "PUBLISHED");
    }
    if (statusFilter === "REJECTED") {
      return submissions.filter((s) => s.rawStatus === "REJECTED");
    }
    return submissions;
  }, [submissions, statusFilter]);

  const getVerdictStyle = (verdict) => {
    if (verdict === "True") return "text-[#A3D995]";
    if (verdict === "False") return "text-[#F08C8C]";
    if (verdict === "Misleading") return "text-[#F0B873]";
    return "text-[#B9BBAF]";
  };

  const getStatusDot = (sub) => {
    if (sub.rawStatus === "PUBLISHED") return "bg-[#A3D995]";
    if (sub.rawStatus === "REJECTED") return "bg-[#F08C8C]";
    if (sub.status === "Under Review") return "bg-[#F0B873]";
    return "bg-[#B9BBAF]";
  };

  return (
    <div className="flex-1 w-full text-[#F1F0E8] py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] w-full mx-auto space-y-7">
        {/* Introduction Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#454D3E]">
          <div className="space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
              Citizen Submitter Workspace
            </p>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
              Submitter Dashboard
            </h1>
            <p className="text-sm sm:text-base text-[#F1F0E8]/90 max-w-2xl leading-relaxed">
              Monitor your submitted election claims through automated verification and fact-checker review.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LoadingButton
              type="button"
              phase={refreshLoader.phase}
              loadingText="Refreshing..."
              stillProcessingText="Still refreshing..."
              spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
              contentClassName="inline-flex items-center justify-center gap-1.5"
              onClick={fetchSubmissions}
              className="px-3 py-2 rounded-lg bg-[#252A24] hover:bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Refresh submissions"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#B9BBAF]" />
              <span>Refresh</span>
            </LoadingButton>
            <Link
              href="/submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] text-xs sm:text-sm font-semibold transition-all duration-200 shadow-xs hover:-translate-y-0.5"
            >
              <Plus className="w-4 h-4 text-[#A3D995]" />
              <span>Submit New Information</span>
            </Link>
          </div>
        </header>

        {/* Real Activity Metrics Strip (Interactive Filter Shortcuts) */}
        <section
          aria-label="Submission activity metrics"
          className="bg-[#252A24] border border-[#454D3E] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#454D3E]"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
              statusFilter === "ALL" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
            }`}
          >
            <span className="text-xs font-medium text-[#B9BBAF] block">
              Total Submissions
            </span>
            <span className="text-2xl sm:text-3xl font-bold font-mono text-[#F1F0E8] mt-1 block">
              {metrics.total}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              All claims sent by you
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("UNDER_REVIEW")}
            className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
              statusFilter === "UNDER_REVIEW" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
            }`}
          >
            <span className="text-xs font-medium text-[#B9BBAF] block">
              Under Review
            </span>
            <span className="text-2xl sm:text-3xl font-bold font-mono text-[#F0B873] mt-1 block">
              {metrics.pending}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              In pipeline or reviewer desk
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("PUBLISHED")}
            className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
              statusFilter === "PUBLISHED" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
            }`}
          >
            <span className="text-xs font-medium text-[#B9BBAF] block">
              Published Verdicts
            </span>
            <span className="text-2xl sm:text-3xl font-bold font-mono text-[#A3D995] mt-1 block">
              {metrics.published ?? 0}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              Verified &amp; publicly visible
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("REJECTED")}
            className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
              statusFilter === "REJECTED" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
            }`}
          >
            <span className="text-xs font-medium text-[#B9BBAF] block">
              Rejected
            </span>
            <span className="text-2xl sm:text-3xl font-bold font-mono text-[#F08C8C] mt-1 block">
              {metrics.rejected ?? 0}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              Out of scope or invalid
            </span>
          </button>
        </section>

        {/* Submissions Ledger */}
        <section className="bg-[#252A24] border border-[#454D3E] rounded-lg overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#454D3E] flex flex-wrap items-center justify-between gap-3 bg-[#22271F]">
            <div className="flex items-center gap-3">
              <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
                Recent Submissions
              </h2>
              <span className="text-xs text-[#B9BBAF] font-mono">
                ({filteredSubmissions.length})
              </span>
              <InlineLoadingStatus
                phase={refreshLoader.phase}
                loadingText="Refreshing..."
                stillProcessingText="Still refreshing..."
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { key: "ALL", label: "All" },
                { key: "UNDER_REVIEW", label: "Under Review" },
                { key: "PUBLISHED", label: "Published" },
                { key: "REJECTED", label: "Rejected" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 py-1 rounded transition-colors duration-200 cursor-pointer ${
                    statusFilter === tab.key
                      ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                      : "text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#252A24]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="m-4 py-3 text-center text-xs text-[#F08C8C] bg-[#331C1C] rounded border border-[#5E2B2B] px-4">
              {error}
            </div>
          )}

          {submissions.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="text-sm text-[#B9BBAF]">
                You have not submitted any election information yet.
              </p>
              <Link
                href="/submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold transition-colors duration-200"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Submit Your First Claim</span>
              </Link>
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-[#B9BBAF]">
              No submissions match the selected filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#454D3E] text-[#B9BBAF] uppercase tracking-wider text-[11px] bg-[#1C211C]/50">
                      <th className="py-3 px-5 font-semibold">Reference</th>
                      <th className="py-3 px-4 font-semibold">Claim / Content</th>
                      <th className="py-3 px-4 font-semibold">Submitted</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Verdict</th>
                      <th className="py-3 px-5 font-semibold text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#454D3E]">
                    {filteredSubmissions.map((sub) => {
                      const formattedDate = new Date(sub.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      });

                      return (
                        <tr
                          key={sub.id}
                          className="hover:bg-[#2A3029] transition-colors duration-200"
                        >
                          <td className="py-3.5 px-5 font-mono text-[#B9BBAF] whitespace-nowrap">
                            <div>{sub.refId}</div>
                            <span className="text-[10px] uppercase text-[#888E80]">{sub.type}</span>
                          </td>
                          <td className="py-3.5 px-4 max-w-sm">
                            <p className="text-sm font-medium text-[#F1F0E8] line-clamp-1" title={sub.title}>
                              {sub.title}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-[#B9BBAF] whitespace-nowrap font-mono">
                            {formattedDate}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#F1F0E8]">
                              <span className={`w-2 h-2 rounded-full ${getStatusDot(sub)}`} />
                              <span>{sub.status}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {sub.finalVerdict ? (
                              <span className={`font-semibold ${getVerdictStyle(sub.finalVerdict)}`}>
                                {sub.finalVerdict}
                              </span>
                            ) : (
                              <span className="text-[#888E80] italic">Pending</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <Link
                              href={`/result/${sub.id}`}
                              className="inline-flex items-center gap-1 text-[#A3D995] hover:text-white font-semibold transition-colors duration-200"
                            >
                              <span>Track</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile List */}
              <div className="md:hidden divide-y divide-[#454D3E]">
                {filteredSubmissions.map((sub) => {
                  const formattedDate = new Date(sub.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  });

                  return (
                    <div
                      key={sub.id}
                      className="p-4 space-y-2.5 hover:bg-[#2A3029] transition-colors duration-200"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-[#B9BBAF]">
                          {sub.refId} &middot; {sub.type}
                        </span>
                        <time className="text-[#B9BBAF] font-mono">{formattedDate}</time>
                      </div>
                      <p className="text-sm font-medium text-[#F1F0E8] line-clamp-2">{sub.title}</p>
                      <div className="flex items-center justify-between pt-1 text-xs">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 text-[#F1F0E8]">
                            <span className={`w-2 h-2 rounded-full ${getStatusDot(sub)}`} />
                            <span>{sub.status}</span>
                          </span>
                          {sub.finalVerdict && (
                            <span className={`font-semibold ${getVerdictStyle(sub.finalVerdict)}`}>
                              {sub.finalVerdict}
                            </span>
                          )}
                        </div>
                        <Link
                          href={`/result/${sub.id}`}
                          className="inline-flex items-center gap-1 text-[#A3D995] font-semibold"
                        >
                          <span>Track</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
