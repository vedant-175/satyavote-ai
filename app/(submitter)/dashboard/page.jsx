"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, ExternalLink, RefreshCw } from "lucide-react";

export default function SubmitterDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchSubmissions = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/submitter/submissions");
      if (!res.ok) {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          router.replace("/reviewer");
          return;
        }
        throw new Error("Failed to load submissions.");
      }
      const json = await res.json();
      setData(json.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubmissions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metrics = data?.metrics || { total: 0, pending: 0, completed: 0 };
  const submissions = data?.submissions || [];

  return (
    <div className="flex-1 w-full bg-[#747D62] text-[#F1F0E8] py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto space-y-8">
        {/* Top Header & Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#454D3E]">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F0E8]">
              Submitter Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-[#F1F0E8]/90 mt-1">
              Track the verification status and published findings of your submitted election information.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={fetchSubmissions}
              disabled={loading}
              className="p-2 rounded-md bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-[#F1F0E8] transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-[#A3D995]" : ""}`} />
            </button>
            <Link
              href="/submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold transition-colors shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Submit Information</span>
            </Link>
          </div>
        </div>

        {/* Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 shadow-sm">
            <span className="text-xs font-medium text-[#B9BBAF] uppercase tracking-wider block">
              Total Submissions
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-[#F1F0E8] mt-1 block">
              {metrics.total}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              Claims submitted by your account
            </span>
          </div>

          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 shadow-sm">
            <span className="text-xs font-medium text-[#B9BBAF] uppercase tracking-wider block">
              Under Review
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-[#F0B873] mt-1 block">
              {metrics.pending}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              Currently in analysis or reviewer queue
            </span>
          </div>

          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 shadow-sm">
            <span className="text-xs font-medium text-[#B9BBAF] uppercase tracking-wider block">
              Completed Reviews
            </span>
            <span className="text-2xl sm:text-3xl font-semibold text-[#A3D995] mt-1 block">
              {metrics.completed}
            </span>
            <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
              Adjudicated by fact-check reviewer
            </span>
          </div>
        </div>

        {/* Submissions Table / List */}
        <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#454D3E]">
            <h2 className="text-base font-semibold text-[#F1F0E8]">
              My Submissions
            </h2>
            <span className="text-xs text-[#B9BBAF]">
              {submissions.length} {submissions.length === 1 ? "record" : "records"}
            </span>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-2 text-[#B9BBAF]">
              <Loader2 className="w-5 h-5 animate-spin text-[#A3D995]" />
              <span className="text-xs">Loading your submissions...</span>
            </div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-[#F08C8C] bg-[#331C1C] rounded-md border border-[#5E2B2B] p-4">
              {error}
            </div>
          ) : submissions.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[#B9BBAF]">
                You have not submitted any election information yet.
              </p>
              <Link
                href="/submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold transition-colors shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Submit Your First Claim</span>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#454D3E] text-[#B9BBAF] uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-3 font-semibold">Ref ID</th>
                    <th className="py-2.5 px-3 font-semibold">Claim / Content</th>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Final Verdict</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#454D3E]">
                  {submissions.map((sub) => {
                    const formattedDate = new Date(sub.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    });

                    // Verdict badge color
                    let verdictStyle = "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
                    if (sub.finalVerdict === "True") {
                      verdictStyle = "bg-[#1E2E1C] text-[#A3D995] border-[#375231]";
                    } else if (sub.finalVerdict === "False") {
                      verdictStyle = "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]";
                    } else if (sub.finalVerdict === "Misleading") {
                      verdictStyle = "bg-[#332515] text-[#F0B873] border-[#5E4425]";
                    }

                    return (
                      <tr key={sub.id} className="hover:bg-[#1C211C] transition-colors">
                        <td className="py-3 px-3 font-mono font-medium text-[#F1F0E8]">
                          {sub.refId}
                        </td>
                        <td className="py-3 px-3 max-w-xs truncate text-[#F1F0E8]" title={sub.title}>
                          {sub.title}
                        </td>
                        <td className="py-3 px-3 text-[#B9BBAF] whitespace-nowrap">
                          {formattedDate}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${
                              sub.status === "Reviewed"
                                ? "bg-[#1E2E1C] text-[#A3D995] border-[#375231]"
                                : sub.status === "Rejected"
                                ? "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]"
                                : sub.status === "Under Review"
                                ? "bg-[#332515] text-[#F0B873] border-[#5E4425]"
                                : "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]"
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {sub.finalVerdict ? (
                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${verdictStyle}`}>
                              {sub.finalVerdict}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#B9BBAF] italic">
                              Pending Review
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <Link
                            href={`/result/${sub.id}`}
                            className="inline-flex items-center gap-1 text-[#A3D995] hover:text-[#BDEBB3] font-medium"
                          >
                            <span>View</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
