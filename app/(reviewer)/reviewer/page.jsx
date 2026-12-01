"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  Flame,
  AlertTriangle,
  RefreshCw,
  Search,
  Check,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  CopyCheck,
  Link2Off,
  ThumbsUp,
} from "lucide-react";

export default function ReviewerQueuePage() {
  const [activeTab, setActiveTab] = useState("CLAIMS");
  const [items, setItems] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [supportAlerts, setSupportAlerts] = useState([]);
  const [dupNoteById, setDupNoteById] = useState({});
  const [resolvingDupId, setResolvingDupId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [sort, setSort] = useState("priority");
  const [status, setStatus] = useState("AI_SUGGESTED");
  const [type, setType] = useState("ALL");
  const [verdict, setVerdict] = useState("ALL");
  const [search, setSearch] = useState("");

  const [adjudicatingId, setAdjudicatingId] = useState(null);

  const fetchQueue = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        sort,
        status,
        type,
        verdict,
        limit: "50",
      });
      const res = await fetch(`/api/reviewer/queue?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Failed to load reviewer queue.");
      }
      const data = await res.json();
      setItems(data.data.items || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error fetching reviewer queue.");
    } finally {
      setLoading(false);
    }
  };

  const fetchDuplicates = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reviewer/duplicates?status=ALL&limit=50");
      if (!res.ok) throw new Error("Failed to load duplicate review queue.");
      const data = await res.json();
      setDuplicates(data.data?.duplicates || []);
      setSupportAlerts(data.data?.supportAlerts || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error fetching duplicate links.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "DUPLICATES") {
      fetchDuplicates();
    } else {
      fetchQueue();
    }
  }, [activeTab, sort, status, type, verdict]);

  const handleResolveDuplicate = async (duplicateId, action) => {
    const note = (dupNoteById[duplicateId] || "").trim();
    if (note.length < 5) {
      alert("Please enter a resolution note of at least 5 characters.");
      return;
    }
    setResolvingDupId(duplicateId);
    try {
      const res = await fetch(`/api/reviewer/duplicates/${duplicateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(json?.error?.message || "Failed to update duplicate status.");
        return;
      }
      await fetchDuplicates();
    } catch {
      alert("Network error while resolving duplicate match.");
    } finally {
      setResolvingDupId(null);
    }
  };

  const handleQuickApprove = async (claimId) => {
    setAdjudicatingId(claimId);
    try {
      const res = await fetch(`/api/reviewer/claims/${claimId}/adjudicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          note: "Quick approved from reviewer queue desk.",
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        alert(err.error?.message || "Failed to approve claim.");
        return;
      }

      setItems((prev) =>
        prev.map((item) =>
          item.id === claimId
            ? {
                ...item,
                finalVerdict: item.aiVerdict,
                publishedAt: new Date(),
                submission: { ...item.submission, status: "PUBLISHED" },
              }
            : item
        )
      );
    } catch {
      alert("Network error approving claim.");
    } finally {
      setAdjudicatingId(null);
    }
  };

  const filteredItems = items.filter((item) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      item.text.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      (item.submission?.url && item.submission.url.toLowerCase().includes(q))
    );
  });

  const getVerdictBadge = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]";
      case "CONTRADICTED":
        return "bg-[#331C1C] text-[#E57878] border-[#573333]";
      case "MISLEADING":
        return "bg-[#332515] text-[#E5A963] border-[#57432B]";
      case "NOT_CHECKABLE":
        return "bg-[#2A2234] text-[#C4A3F7] border-[#4E3866]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-[#454D3E] gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-[#F1F0E8]">
              Reviewer Queue Desk
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-[#2E352D] text-[#B9BBAF] border border-[#454D3E]">
              Human-in-the-Loop Adjudication
            </span>
          </div>
          <p className="text-sm text-[#B9BBAF] mt-1">
            Prioritize viral claims, review retrieved authoritative citations, approve verified facts, or override AI suggestions.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1 bg-[#1C211C] border border-[#454D3E] p-1 rounded-lg text-xs">
            <button
              onClick={() => setActiveTab("CLAIMS")}
              className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                activeTab === "CLAIMS"
                  ? "bg-[#788766] text-[#F1F0E8]"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              Claims Queue
            </button>
            <button
              onClick={() => setActiveTab("DUPLICATES")}
              className={`px-3 py-1.5 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer ${
                activeTab === "DUPLICATES"
                  ? "bg-[#788766] text-[#F1F0E8]"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              <CopyCheck className="w-3.5 h-3.5" />
              <span>Duplicate Review &amp; Support Watch</span>
            </button>
          </div>
          <button
            onClick={() => (activeTab === "DUPLICATES" ? fetchDuplicates() : fetchQueue())}
            disabled={loading}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#252A24] hover:bg-[#2E352D] text-[#F1F0E8] border border-[#454D3E] flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#788766]" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {activeTab === "DUPLICATES" ? (
        <div className="space-y-6">
          {supportAlerts.length > 0 && (
            <div className="p-4 rounded-xl bg-[#332515] border border-[#57432B] space-y-2">
              <h2 className="text-xs font-mono font-bold uppercase text-[#E5A963] flex items-center gap-1.5">
                <ThumbsUp className="w-3.5 h-3.5" />
                <span>High-Velocity Community Support Alerts ({supportAlerts.length})</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {supportAlerts.map((al) => (
                  <div key={al.auditId} className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between">
                    <span className="font-mono text-[#F1F0E8]">Claim #{al.claimId.slice(0, 8)}</span>
                    <span className="text-[#E5A963] font-mono">
                      {al.recent10mCount} votes / 10m (Total: +{al.supportCount})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl space-y-3">
              <RefreshCw className="w-8 h-8 animate-spin text-[#788766] mx-auto" />
              <p className="text-xs text-[#B9BBAF] font-mono">Loading duplicate match queue...</p>
            </div>
          ) : duplicates.length === 0 ? (
            <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl text-[#B9BBAF]">
              No linked or uncertain duplicate claims found.
            </div>
          ) : (
            <div className="space-y-4">
              {duplicates.map((dup) => (
                <div key={dup.id} className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#383F36] pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#A3D995]">
                        STATUS: {dup.status}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#E5A963]">
                        MATCH: {dup.matchType} ({Math.round(dup.similarityScore * 100)}%)
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8]">
                        Community Support: +{dup.supportCount || 0}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#B9BBAF]">
                      Link ID: #{dup.id.slice(0, 8)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
                      <span className="text-[10px] font-mono uppercase text-[#B9BBAF] block">
                        Linked Submission (#{dup.originalSubmissionId.slice(0, 8)})
                      </span>
                      <p className="text-[#F1F0E8] font-medium">
                        {dup.originalSubmission?.rawText || dup.originalSubmission?.url || "(Image / External Ref)"}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
                      <span className="text-[10px] font-mono uppercase text-[#A3D995] block">
                        Canonical Claim (#{dup.canonicalClaimId.slice(0, 8)} • {dup.canonicalClaim?.finalVerdict || dup.canonicalClaim?.aiVerdict})
                      </span>
                      <p className="text-[#F1F0E8] font-semibold">"{dup.canonicalClaim?.text}"</p>
                    </div>
                  </div>

                  {dup.matchReason && (
                    <p className="text-[11px] text-[#B9BBAF]">{dup.matchReason}</p>
                  )}

                  {dup.reviewNote ? (
                    <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#E0EBE0]">
                      <strong className="text-[#A3D995]">Resolution Note ({dup.reviewedBy?.name || "Reviewer"}):</strong>{" "}
                      {dup.reviewNote}
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1">
                      <input
                        type="text"
                        value={dupNoteById[dup.id] || ""}
                        onChange={(e) => setDupNoteById((prev) => ({ ...prev, [dup.id]: e.target.value }))}
                        placeholder="Reviewer rationale (min 5 chars) to confirm, unlink, or dismiss..."
                        className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8]"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleResolveDuplicate(dup.id, "CONFIRM")}
                          disabled={resolvingDupId === dup.id}
                          className="px-3 py-2 rounded-lg bg-[#1E2E1C] hover:bg-[#2E452B] text-[#A3D995] border border-[#375231] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Confirm Match
                        </button>
                        <button
                          onClick={() => handleResolveDuplicate(dup.id, "UNLINK")}
                          disabled={resolvingDupId === dup.id}
                          className="px-3 py-2 rounded-lg bg-[#331C1C] hover:bg-[#492727] text-[#F08C8C] border border-[#5E2B2B] text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Link2Off className="w-3.5 h-3.5" />
                          <span>Unlink</span>
                        </button>
                        <button
                          onClick={() => handleResolveDuplicate(dup.id, "DISMISS")}
                          disabled={resolvingDupId === dup.id}
                          className="px-3 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] text-[#B9BBAF] border border-[#454D3E] text-xs cursor-pointer disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Controls & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl bg-[#252A24] border border-[#454D3E] shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#B9BBAF] uppercase tracking-wider mr-1">
            Sort by:
          </span>
          <button
            onClick={() => setSort("priority")}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
              sort === "priority"
                ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                : "bg-[#1C211C] text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2E352D]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Priority Rank</span>
          </button>
          <button
            onClick={() => setSort("viral")}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
              sort === "viral"
                ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                : "bg-[#1C211C] text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2E352D]"
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>Viral / Duplicate</span>
          </button>
          <button
            onClick={() => setSort("confidence_asc")}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
              sort === "confidence_asc"
                ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                : "bg-[#1C211C] text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2E352D]"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Low Confidence</span>
          </button>
          <button
            onClick={() => setSort("recency")}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
              sort === "recency"
                ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                : "bg-[#1C211C] text-[#B9BBAF] hover:text-[#F1F0E8] hover:bg-[#2E352D]"
            }`}
          >
            <span>Recency</span>
          </button>
        </div>

        <div className="relative min-w-[240px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search claim text or ID..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg text-[#F1F0E8] placeholder:text-[#B9BBAF] focus:outline-none focus:border-[#788766]"
          />
        </div>
      </div>

      {/* Sub-Filters */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1 bg-[#252A24] border border-[#454D3E] p-1 rounded-lg">
          {["AI_SUGGESTED", "IN_REVIEW", "ESCALATED", "PUBLISHED", "ALL"].map((st) => (
            <button
              key={st}
              onClick={() => setStatus(st)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                status === st
                  ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              {st === "AI_SUGGESTED" ? "Pending AI Suggested" : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-[#252A24] border border-[#454D3E] p-1 rounded-lg">
          {["ALL", "TEXT", "LINK", "IMAGE"].map((tp) => (
            <button
              key={tp}
              onClick={() => setType(tp)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                type === tp
                  ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              {tp}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-[#252A24] border border-[#454D3E] p-1 rounded-lg">
          {["ALL", "CONTRADICTED", "SUPPORTED", "MISLEADING", "UNVERIFIED"].map((vd) => (
            <button
              key={vd}
              onClick={() => setVerdict(vd)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                verdict === vd
                  ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              {vd}
            </button>
          ))}
        </div>
      </div>

      {/* Claim Cards List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[#788766] mx-auto" />
            <p className="text-xs text-[#B9BBAF] font-mono">Ranking claims in reviewer queue...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl text-[#B9BBAF] space-y-2">
            <p className="text-sm font-semibold text-[#F1F0E8]">No claims match the active filters.</p>
            <p className="text-xs text-[#B9BBAF]">Try switching status to ALL or clearing your search query.</p>
          </div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              className={`p-5 rounded-xl border transition-all shadow-2xs ${
                item.finalVerdict
                  ? "bg-[#252A24] border-[#384E34]"
                  : "bg-[#252A24] border-[#454D3E] hover:border-[#788766]"
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                      Claim #{item.id.slice(0, 8)}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E]">
                      Type: {item.submission?.type || "UNKNOWN"}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold border ${getVerdictBadge(
                        item.aiVerdict
                      )}`}
                    >
                      AI Suggested: {item.aiVerdict}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                      Confidence: {(item.aiConfidence * 100).toFixed(0)}%
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E]">
                      Priority: {item.priorityScore}
                    </span>

                    {item.duplicateCount > 1 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#331C1C] text-[#E57878] border border-[#573333] flex items-center gap-1 font-semibold">
                        <Flame className="w-3 h-3 text-red-400" />
                        <span>Recirculated Media ({item.duplicateCount}x)</span>
                      </span>
                    )}

                    {item.submission?.imageAnalysis?.flags?.map((flag, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#332515] text-[#E5A963] border border-[#57432B] flex items-center gap-1"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>{flag.length > 40 ? flag.slice(0, 40) + "..." : flag}</span>
                      </span>
                    ))}

                    {item.finalVerdict && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E2E1C] text-[#86BF78] border border-[#384E34] flex items-center gap-1 font-semibold">
                        <Check className="w-3 h-3" />
                        <span>PUBLISHED: {item.finalVerdict}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-base font-semibold text-[#F1F0E8] leading-snug">
                    "{item.text}"
                  </p>

                  {item.aiReasoning && (
                    <p className="text-xs text-[#B9BBAF] bg-[#1C211C] p-3 rounded-lg border border-[#454D3E] leading-relaxed">
                      <strong className="text-[#F1F0E8]">AI Grounding Reasoning:</strong> {item.aiReasoning}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-3 text-xs text-[#B9BBAF]">
                    <span>
                      Evidence: <strong className="text-[#F1F0E8]">{item.evidenceCount} primary citations</strong>
                    </span>
                    <span>&bull;</span>
                    <span>
                      Language: <strong className="uppercase text-[#F1F0E8]">{item.language}</strong>
                    </span>
                    <span>&bull;</span>
                    <span>
                      Submitted: <strong className="text-[#F1F0E8]">{new Date(item.createdAt).toLocaleDateString()}</strong>
                    </span>
                    {item.submission?.url && (
                      <>
                        <span>&bull;</span>
                        <a
                          href={item.submission.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#788766] hover:text-[#899776] hover:underline max-w-[200px] truncate inline-block"
                        >
                          Source URL: {item.submission.url}
                        </a>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0 md:min-w-[170px]">
                  <Link
                    href={`/reviewer/claim/${item.id}`}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <span>Review Evidence</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>

                  {!item.finalVerdict ? (
                    <button
                      onClick={() => handleQuickApprove(item.id)}
                      disabled={adjudicatingId === item.id}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1E2E1C] hover:bg-[#2D3B2B] text-[#86BF78] border border-[#384E34] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      title="1-Click Approve AI suggested verdict"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#86BF78]" />
                      <span>{adjudicatingId === item.id ? "Approving..." : "Quick Approve"}</span>
                    </button>
                  ) : (
                    <div className="text-center text-[11px] font-medium text-[#86BF78] bg-[#1E2E1C] border border-[#384E34] py-1.5 rounded-lg">
                      Adjudicated & Public
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
        </>
      )}
    </div>
  );
}