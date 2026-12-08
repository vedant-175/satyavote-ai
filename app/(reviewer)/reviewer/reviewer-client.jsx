"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Search,
  CheckCircle2,
  ArrowRight,
  Flame,
  AlertTriangle,
  GitMerge,
  ThumbsUp,
  Unlink2,
  XCircle,
  ExternalLink,
} from "lucide-react";
import {
  useTimedLoading,
  useKeyedTimedLoading,
  useTimedPhase,
} from "@/lib/hooks/use-timed-loading";
import {
  LoadingButton,
  CardListSkeleton,
  InlineLoadingStatus,
} from "@/components/ui/LoadingIndicator";

export function ReviewerQueueClient({
  initialItems = [],
  initialCounts = { pending: 0, inReview: 0, published: 0, escalated: 0 },
  initialDuplicates = [],
  initialSupportAlerts = [],
}) {
  const [items, setItems] = useState(initialItems);
  const [counts, setCounts] = useState(initialCounts);
  const queueLoader = useTimedLoading({ allowSupersede: true });
  const runQueueRef = queueLoader.run;
  const queueSeqRef = useRef(0);
  const [error, setError] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);

  const [sort, setSort] = useState("priority");
  const [status, setStatus] = useState("AI_SUGGESTED");
  const [type, setType] = useState("ALL");
  const [verdict, setVerdict] = useState("ALL");
  const [search, setSearch] = useState("");
  const isFirstRender = useRef(true);
  const isFirstDupTab = useRef(true);

  const approveLoader = useKeyedTimedLoading();

  // Duplicate Review & Community Support Watch State (preloaded via SSR!)
  const [workspaceTab, setWorkspaceTab] = useState("QUEUE");
  const [duplicates, setDuplicates] = useState(initialDuplicates);
  const [supportAlerts, setSupportAlerts] = useState(initialSupportAlerts);
  const [dupStatusFilter, setDupStatusFilter] = useState("ALL");
  const dupQueueLoader = useTimedLoading({ allowSupersede: true });
  const runDupQueueRef = dupQueueLoader.run;
  const dupSeqRef = useRef(0);
  const [dupError, setDupError] = useState(null);
  const [dupBanner, setDupBanner] = useState(null);
  const dupActionLoader = useKeyedTimedLoading();
  const [dupNotes, setDupNotes] = useState({});
  const processingBannerPhase = useTimedPhase(
    Boolean(counts?.processing > 0 && status === "AI_SUGGESTED")
  );

  const fetchDuplicates = useCallback(async () => {
    const seq = ++dupSeqRef.current;
    try {
      const outcome = await runDupQueueRef(async () => {
        const res = await fetch(
          `/api/reviewer/duplicates?status=${encodeURIComponent(dupStatusFilter)}&limit=50`
        );
        if (!res.ok) {
          throw new Error("Failed to load duplicate review queue.");
        }
        return res.json();
      });
      if (!outcome || seq !== dupSeqRef.current) return;
      setDuplicates(outcome.data?.duplicates || []);
      setSupportAlerts(outcome.data?.supportAlerts || []);
      setDupError(null);
    } catch (err) {
      if (seq === dupSeqRef.current) {
        setDupError(err instanceof Error ? err.message : "Error loading duplicate matches.");
      }
    }
  }, [dupStatusFilter, runDupQueueRef]);

  useEffect(() => {
    if (workspaceTab !== "DUPLICATES") return;
    if (isFirstDupTab.current && dupStatusFilter === "ALL") {
      isFirstDupTab.current = false;
      return;
    }
    fetchDuplicates();
  }, [workspaceTab, dupStatusFilter, fetchDuplicates]);

  const isDupRowPending = (dupId) =>
    dupActionLoader.isPending(`${dupId}:CONFIRM`) ||
    dupActionLoader.isPending(`${dupId}:UNLINK`) ||
    dupActionLoader.isPending(`${dupId}:DISMISS`);

  const fetchQueue = useCallback(
    async ({ silent = false } = {}) => {
      const seq = ++queueSeqRef.current;
      const runFetch = async () => {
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
        return res.json();
      };

      try {
        const data = silent ? await runFetch() : await runQueueRef(runFetch);
        if (!data || seq !== queueSeqRef.current) return;
        setItems(data.data.items || []);
        if (data.data.counts) {
          setCounts(data.data.counts);
        }
        setError(null);
      } catch (err) {
        if (seq === queueSeqRef.current) {
          setError(err instanceof Error ? err.message : "Error fetching reviewer queue.");
        }
      }
    },
    [sort, status, type, verdict, runQueueRef]
  );

  const handleResolveDuplicate = async (duplicateId, action) => {
    if (isDupRowPending(duplicateId)) return;
    setDupError(null);
    setDupBanner(null);

    const defaultNote =
      action === "UNLINK"
        ? "Unlinked from canonical claim and queued for standalone review."
        : action === "CONFIRM"
        ? "Confirmed proposition-level duplicate association."
        : "Dismissed duplicate alert after manual comparison.";
    const note = (dupNotes[duplicateId] || defaultNote).trim();
    if (note.length < 5) {
      setDupError("Please enter a resolution note of at least 5 characters.");
      return;
    }

    try {
      const outcome = await dupActionLoader.run(`${duplicateId}:${action}`, async () => {
        const res = await fetch(`/api/reviewer/duplicates/${duplicateId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, note }),
        });
        const json = await res.json().catch(() => ({}));
        return { ok: res.ok, json };
      });

      if (!outcome) return;
      if (!outcome.ok) {
        setDupError(outcome.json?.error?.message || "Failed to update duplicate link.");
        return;
      }

      setDupBanner(
        action === "UNLINK"
          ? "Submission unlinked and queued for standalone review."
          : action === "CONFIRM"
          ? "Confirmed duplicate association."
          : "Dismissed duplicate alert."
      );
      await fetchDuplicates();
      if (outcome.json?.data?.queuedForStandalone) {
        fetchQueue({ silent: true });
      }
    } catch {
      setDupError("Network error while updating duplicate association.");
    }
  };

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    if (workspaceTab !== "QUEUE" || !counts?.processing || counts.processing <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      fetchQueue({ silent: true });
    }, 2000);
    return () => clearTimeout(timer);
  }, [workspaceTab, counts?.processing, fetchQueue]);

  const handleQuickApprove = async (claimId) => {
    if (approveLoader.isPending(claimId)) return;
    setError(null);
    setActionBanner(null);

    try {
      const outcome = await approveLoader.run(claimId, async () => {
        const res = await fetch(`/api/reviewer/claims/${claimId}/adjudicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "APPROVE",
            note: "Quick approved from reviewer queue desk.",
          }),
        });
        const json = await res.json().catch(() => ({}));
        return { ok: res.ok, json };
      });

      if (!outcome) return;
      if (!outcome.ok) {
        setError(outcome.json?.error?.message || "Failed to approve claim.");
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
      setCounts((prev) => ({
        ...prev,
        pending: Math.max(0, prev.pending - 1),
        published: prev.published + 1,
      }));
      setActionBanner(`Claim #${claimId.slice(0, 8)} approved and published.`);
    } catch {
      setError("Network error approving claim.");
    }
  };

  const filteredItems = useMemo(() => {
    if (!search) return items;
    const q = search.toLowerCase();
    return items.filter(
      (item) =>
        item.text.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        (item.submission?.url && item.submission.url.toLowerCase().includes(q))
    );
  }, [items, search]);

  const getVerdictLabel = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "True";
      case "CONTRADICTED":
        return "False";
      case "MISLEADING":
        return "Misleading";
      case "NOT_CHECKABLE":
        return "Not Checkable";
      default:
        return "Unverified";
    }
  };

  const getVerdictBadge = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "bg-[#1E2E1C] text-[#A3D995] border-[#375231]";
      case "CONTRADICTED":
        return "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]";
      case "MISLEADING":
        return "bg-[#332515] text-[#F0B873] border-[#5E4425]";
      case "NOT_CHECKABLE":
        return "bg-[#2A2234] text-[#C4A3F7] border-[#4E3866]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-7 text-[#F1F0E8]">
      {/* Introduction Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between pb-6 border-b border-[#454D3E] gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
            Human-in-the-Loop Adjudication Workspace
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
            Reviewer Queue Desk
          </h1>
          <p className="text-sm sm:text-base text-[#F1F0E8]/90 max-w-2xl leading-relaxed">
            Prioritize election claims, inspect primary source evidence, approve verified findings, or override automated suggestions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-end">
          <div className="inline-flex rounded-lg bg-[#1C211C] border border-[#454D3E] p-1">
            <button
              type="button"
              onClick={() => setWorkspaceTab("QUEUE")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                workspaceTab === "QUEUE"
                  ? "bg-[#788766] text-[#F1F0E8]"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              Adjudication Queue
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab("DUPLICATES")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                workspaceTab === "DUPLICATES"
                  ? "bg-[#788766] text-[#F1F0E8]"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>Duplicate &amp; Support Watch</span>
            </button>
          </div>

          <LoadingButton
            type="button"
            phase={
              workspaceTab === "DUPLICATES"
                ? dupQueueLoader.phase
                : queueLoader.phase
            }
            loadingText="Refreshing..."
            stillProcessingText="Still refreshing..."
            spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            onClick={() => (workspaceTab === "DUPLICATES" ? fetchDuplicates() : fetchQueue())}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] inline-flex items-center gap-1.5 transition-colors duration-200 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#B9BBAF]" />
            <span>Refresh</span>
          </LoadingButton>
        </div>
      </header>

      {workspaceTab === "QUEUE" ? (
        <>
          {/* Real Queue Status Overview Bar (Interactive Tabs) */}
      <section
        aria-label="Reviewer queue counts"
        className="bg-[#252A24] border border-[#454D3E] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#454D3E]"
      >
        <button
          type="button"
          onClick={() => setStatus("AI_SUGGESTED")}
          className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
            status === "AI_SUGGESTED" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
          }`}
        >
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Pending Review
          </span>
          <span className="text-2xl sm:text-3xl font-bold font-mono text-[#F0B873] mt-1 block">
            {counts.pending}
          </span>
          <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
            Awaiting human adjudication
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatus("IN_REVIEW")}
          className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
            status === "IN_REVIEW" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
          }`}
        >
          <span className="text-xs font-medium text-[#B9BBAF] block">
            In Review
          </span>
          <span className="text-2xl sm:text-3xl font-bold font-mono text-[#F1F0E8] mt-1 block">
            {counts.inReview}
          </span>
          <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
            Under active examination
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatus("PUBLISHED")}
          className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
            status === "PUBLISHED" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
          }`}
        >
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Published
          </span>
          <span className="text-2xl sm:text-3xl font-bold font-mono text-[#A3D995] mt-1 block">
            {counts.published}
          </span>
          <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
            Certified on public ledger
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatus("ESCALATED")}
          className={`p-5 text-left transition-colors duration-200 cursor-pointer ${
            status === "ESCALATED" ? "bg-[#2A3029]" : "hover:bg-[#2A3029]"
          }`}
        >
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Escalated
          </span>
          <span className="text-2xl sm:text-3xl font-bold font-mono text-[#C4A3F7] mt-1 block">
            {counts.escalated}
          </span>
          <span className="text-[11px] text-[#B9BBAF] mt-0.5 block">
            Flagged for senior review
          </span>
        </button>
      </section>

      {/* Queue Controls & Filter Bar */}
      <div className="p-4 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 bg-[#1C211C] border border-[#454D3E] p-1 rounded-md text-xs">
            {[
              { key: "AI_SUGGESTED", label: "Pending Review" },
              { key: "IN_REVIEW", label: "In Review" },
              { key: "ESCALATED", label: "Escalated" },
              { key: "PUBLISHED", label: "Published" },
              { key: "ALL", label: "All Claims" },
            ].map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => setStatus(st.key)}
                className={`px-2.5 py-1.5 rounded transition-colors duration-200 cursor-pointer ${
                  status === st.key
                    ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative min-w-[240px] flex-1 lg:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search claim text or ID..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#1C211C] border border-[#454D3E] rounded-md text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766] transition-colors duration-200"
            />
          </div>
        </div>

        {/* Sort, Type & Verdict Selectors */}
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#454D3E] text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#B9BBAF] font-medium">Sort:</span>
            {[
              { key: "priority", label: "Priority Rank" },
              { key: "confidence_asc", label: "Low Confidence" },
              { key: "recency", label: "Most Recent" },
            ].map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSort(s.key)}
                className={`px-2.5 py-1 rounded transition-colors duration-200 cursor-pointer ${
                  sort === s.key
                    ? "bg-[#1C211C] text-[#A3D995] border border-[#454D3E] font-semibold"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 ml-auto">
            <div className="flex items-center gap-1.5">
              <label htmlFor="queue-type-filter" className="text-[#B9BBAF]">Type:</label>
              <select
                id="queue-type-filter"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="bg-[#1C211C] border border-[#454D3E] rounded px-2 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer"
              >
                <option value="ALL">All Types</option>
                <option value="TEXT">Text</option>
                <option value="LINK">Link</option>
                <option value="IMAGE">Image</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="queue-verdict-filter" className="text-[#B9BBAF]">AI Verdict:</label>
              <select
                id="queue-verdict-filter"
                value={verdict}
                onChange={(e) => setVerdict(e.target.value)}
                className="bg-[#1C211C] border border-[#454D3E] rounded px-2 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer"
              >
                <option value="ALL">All Suggestions</option>
                <option value="CONTRADICTED">False</option>
                <option value="SUPPORTED">True</option>
                <option value="MISLEADING">Misleading</option>
                <option value="UNVERIFIED">Unverified</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Claim Queue List */}
      <section aria-label="Claims awaiting review">
        {counts.processing > 0 && status === "AI_SUGGESTED" && filteredItems.length > 0 && (
          <div className="mb-4 p-3.5 rounded-lg bg-[#252A24] border border-[#454D3E] flex items-center justify-between gap-3 text-xs text-[#F1F0E8]">
            <div className="flex items-center gap-2.5">
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#F0B873] shrink-0 ${
                  processingBannerPhase === "animating" ? "animate-spin" : ""
                }`}
              />
              <span>
                <strong>{counts.processing}</strong> submission(s) currently running in the AI verification pipeline — extracted claims will appear here automatically.
              </span>
            </div>
          </div>
        )}

        {actionBanner && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 p-3.5 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995] flex items-center justify-between gap-2"
          >
            <span>{actionBanner}</span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-[#A3D995] hover:text-white font-bold cursor-pointer"
              aria-label="Dismiss status message"
            >
              &times;
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 p-4 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]"
          >
            {error}
          </div>
        )}

        {queueLoader.isPending ? (
          <CardListSkeleton
            phase={queueLoader.phase}
            count={3}
            loadingText="Updating reviewer queue..."
            stillProcessingText="Still loading queue..."
          />
        ) : filteredItems.length === 0 ? (
          <div className="p-14 text-center bg-[#252A24] border border-[#454D3E] rounded-lg text-[#B9BBAF] space-y-2">
            <p className="text-sm font-semibold text-[#F1F0E8]">
              {counts.processing > 0 && status === "AI_SUGGESTED"
                ? `${counts.processing} submission(s) currently processing in the AI pipeline...`
                : "No claims match the active filters."}
            </p>
            <p className="text-xs text-[#B9BBAF]">
              {counts.processing > 0 && status === "AI_SUGGESTED"
                ? "New submissions appear in Pending Review automatically as soon as claim extraction completes."
                : "Switch status tabs above or clear your search query to view additional claims."}
            </p>
          </div>
        ) : (
          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg divide-y divide-[#454D3E]">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                className="p-5 sm:p-6 hover:bg-[#2A3029] transition-colors duration-200"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    {/* Compact Metadata Line */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded font-semibold border ${getVerdictBadge(
                          item.aiVerdict
                        )}`}
                      >
                        AI Suggestion: {getVerdictLabel(item.aiVerdict)} ({(item.aiConfidence * 100).toFixed(0)}%)
                      </span>

                      <span className="text-[11px] font-mono text-[#B9BBAF]">
                        Priority {item.priorityScore}
                      </span>

                      <span className="text-[#454D3E]">&bull;</span>

                      <span className="text-[11px] font-mono text-[#B9BBAF]">
                        #{item.id.slice(0, 8)} &middot; {item.submission?.type || "TEXT"}
                      </span>

                      {item.duplicateCount > 1 && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-[#331C1C] text-[#F08C8C] border border-[#5E2B2B] inline-flex items-center gap-1 font-medium">
                          <Flame className="w-3 h-3" />
                          <span>Recirculated ({item.duplicateCount}x)</span>
                        </span>
                      )}

                      {item.supportCount > 0 && (
                        <span
                          title="Community +1 support indicates citizen attention priority, never proof of truth."
                          className="text-[11px] px-2 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] border border-[#375231] inline-flex items-center gap-1 font-medium"
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span>+{item.supportCount} Support</span>
                        </span>
                      )}

                      {item.submission?.imageAnalysis?.flags?.map((flag, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] px-2 py-0.5 rounded bg-[#332515] text-[#F0B873] border border-[#5E4425] inline-flex items-center gap-1"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{flag.length > 40 ? flag.slice(0, 40) + "..." : flag}</span>
                        </span>
                      ))}

                      {item.finalVerdict && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] border border-[#375231] font-semibold">
                          Published: {getVerdictLabel(item.finalVerdict)}
                        </span>
                      )}
                    </div>

                    {/* Claim Statement */}
                    <h2 className="text-base sm:text-lg font-serif font-semibold text-[#F1F0E8] leading-snug break-words">
                      &ldquo;{item.text}&rdquo;
                    </h2>

                    {/* AI Reasoning Preview */}
                    {item.aiReasoning && (
                      <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed line-clamp-2">
                        <strong className="text-[#F1F0E8] font-medium">Preliminary reasoning:</strong>{" "}
                        {item.aiReasoning}
                      </p>
                    )}

                    {/* Source & Evidence Footer Line */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#B9BBAF]">
                      <span>
                        <strong className="text-[#F1F0E8] font-medium">{item.evidenceCount}</strong> evidence citation(s)
                      </span>
                      <span>&bull;</span>
                      <span className="uppercase font-mono text-[11px]">{item.language}</span>
                      <span>&bull;</span>
                      <span>Submitted {new Date(item.createdAt).toLocaleDateString()}</span>
                      {item.submission?.url && (
                        <>
                          <span>&bull;</span>
                          <a
                            href={item.submission.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#A3D995] hover:underline max-w-[240px] truncate inline-block align-bottom"
                          >
                            {item.submission.url}
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Adjudication Actions */}
                  <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0 md:min-w-[185px]">
                    <Link
                      href={`/reviewer/claim/${item.id}`}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] flex items-center justify-center gap-1.5 transition-colors duration-200"
                    >
                      <span>Examine &amp; Adjudicate</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>

                    {!item.finalVerdict ? (
                      <LoadingButton
                        type="button"
                        phase={approveLoader.getPhase(item.id)}
                        loadingText="Approving..."
                        stillProcessingText="Still approving..."
                        spinnerClassName="w-3.5 h-3.5"
                        contentClassName="inline-flex items-center justify-center gap-1.5"
                        onClick={() => handleQuickApprove(item.id)}
                        className="px-4 py-2 text-xs font-medium rounded-lg bg-[#1C211C] hover:bg-[#1E2E1C] text-[#A3D995] border border-[#375231] flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        title="1-Click Approve AI suggested verdict"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Quick Approve</span>
                      </LoadingButton>
                    ) : (
                      <div className="text-center text-[11px] font-medium text-[#A3D995] bg-[#1E2E1C]/60 border border-[#375231] py-1.5 rounded-lg">
                        Adjudicated &amp; Public
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
        </>
      ) : (
        <section aria-label="Duplicate review and support watch" className="space-y-6">
          {/* Suspicious +1 Support Activity Alerts */}
          {supportAlerts.length > 0 && (
            <div className="p-4 rounded-xl bg-[#332515] border border-[#5E4425] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#F0B873]">
                <AlertTriangle className="w-4 h-4 text-[#F0B873]" />
                <span>Support Velocity Alerts ({supportAlerts.length})</span>
              </div>
              <p className="text-xs text-[#F1F0E8]/90">
                Unusual bursts of community +1 votes were flagged for audit inspection. Community support counts never alter AI or reviewer verdicts.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                {supportAlerts.map((alertItem) => (
                  <div
                    key={alertItem.auditId}
                    className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-[#F0B873] font-semibold">
                        Claim #{String(alertItem.claimId).slice(0, 8)}
                      </span>
                      <span className="block text-[11px] text-[#B9BBAF]">
                        {alertItem.recent10mCount} votes in 10m (total +{alertItem.supportCount})
                      </span>
                    </div>
                    <Link
                      href={`/reviewer/claim/${alertItem.claimId}`}
                      className="text-xs font-semibold text-[#A3D995] hover:underline inline-flex items-center gap-1"
                    >
                      <span>Inspect</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#252A24] border border-[#454D3E] rounded-lg px-4 py-3 text-xs">
            <div className="flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-[#A3D995]" />
              <span className="font-semibold text-[#F1F0E8]">Linked &amp; Uncertain Duplicate Claims</span>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="dup-status-filter" className="text-[#B9BBAF]">Filter Status:</label>
              <select
                id="dup-status-filter"
                value={dupStatusFilter}
                onChange={(e) => setDupStatusFilter(e.target.value)}
                className="bg-[#1C211C] border border-[#454D3E] rounded px-2.5 py-1 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer"
              >
                <option value="ALL">All Records</option>
                <option value="PENDING_CONFIRMATION">Pending Confirmation</option>
                <option value="CONFIRMED_DUPLICATE">Confirmed Duplicate</option>
                <option value="UNLINKED">Unlinked</option>
                <option value="DISMISSED">Dismissed</option>
              </select>
            </div>
          </div>

          {dupBanner && (
            <div
              role="status"
              aria-live="polite"
              className="p-4 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995] flex items-center justify-between gap-2"
            >
              <span>{dupBanner}</span>
              <button
                type="button"
                onClick={() => setDupBanner(null)}
                className="text-[#A3D995] hover:text-white font-bold cursor-pointer"
                aria-label="Dismiss status message"
              >
                &times;
              </button>
            </div>
          )}

          {dupError && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]"
            >
              {dupError}
            </div>
          )}

          {dupQueueLoader.isPending ? (
            <CardListSkeleton
              phase={dupQueueLoader.phase}
              count={3}
              loadingText="Loading duplicate associations..."
              stillProcessingText="Still loading duplicates..."
            />
          ) : duplicates.length === 0 ? (
            <div className="p-14 text-center bg-[#252A24] border border-[#454D3E] rounded-lg text-[#B9BBAF] space-y-2">
              <p className="text-sm font-semibold text-[#F1F0E8]">No duplicate claim records match this filter.</p>
              <p className="text-xs text-[#B9BBAF]">
                Submissions linked to existing canonical election claims appear here for reviewer audit or unlinking.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {duplicates.map((dup) => (
                <article
                  key={dup.id}
                  className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#454D3E] pb-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span className="px-2 py-0.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] font-semibold">
                        {dup.status}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#332515] border border-[#5E4425] text-[#F0B873]">
                        {dup.matchType}
                      </span>
                      {dup.supportCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#1E2E1C] border border-[#375231] text-[#A3D995]">
                          +{dup.supportCount} Support
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-[#B9BBAF]">
                      Created {new Date(dup.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
                      <span className="text-[10px] font-mono uppercase text-[#B9BBAF] block">
                        Original Submission #{String(dup.originalSubmissionId).slice(0, 8)} ({dup.originalSubmission?.type || "TEXT"})
                      </span>
                      <p className="text-xs sm:text-sm text-[#F1F0E8] leading-relaxed">
                        {dup.originalSubmission?.rawText || dup.originalSubmission?.url || "No raw text recorded."}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#375231] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase text-[#A3D995] block">
                          Canonical Claim #{String(dup.canonicalClaimId).slice(0, 8)}
                        </span>
                        <Link
                          href={`/reviewer/claim/${dup.canonicalClaimId}`}
                          className="text-[11px] text-[#A3D995] hover:underline inline-flex items-center gap-1"
                        >
                          <span>Review Canonical</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                      <p className="text-xs sm:text-sm font-serif text-[#F1F0E8] leading-relaxed">
                        &ldquo;{dup.canonicalClaim?.text}&rdquo;
                      </p>
                    </div>
                  </div>

                  {dup.matchReason && (
                    <p className="text-xs text-[#B9BBAF]">
                      <strong className="text-[#F1F0E8]">Match analysis:</strong> {dup.matchReason}
                    </p>
                  )}

                  {dup.reviewNote && (
                    <p className="text-xs text-[#A3D995] bg-[#1E2E1C]/60 border border-[#375231] rounded px-3 py-2">
                      <strong>Reviewer resolution note:</strong> {dup.reviewNote}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-[#454D3E]">
                    <input
                      type="text"
                      value={dupNotes[dup.id] ?? ""}
                      onChange={(e) =>
                        setDupNotes((prev) => ({ ...prev, [dup.id]: e.target.value }))
                      }
                      placeholder="Optional audit note (min 5 chars; auto-filled on click if blank)..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766]"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <LoadingButton
                        type="button"
                        phase={dupActionLoader.getPhase(`${dup.id}:CONFIRM`)}
                        loadingText="Confirming..."
                        stillProcessingText="Still processing..."
                        spinnerClassName="w-3.5 h-3.5"
                        contentClassName="inline-flex items-center justify-center gap-1"
                        onClick={() => handleResolveDuplicate(dup.id, "CONFIRM")}
                        disabled={
                          isDupRowPending(dup.id) || dup.status === "CONFIRMED_DUPLICATE"
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#1E2E1C] hover:bg-[#273C24] border border-[#375231] text-[#A3D995] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm</span>
                      </LoadingButton>
                      <LoadingButton
                        type="button"
                        phase={dupActionLoader.getPhase(`${dup.id}:UNLINK`)}
                        loadingText="Unlinking..."
                        stillProcessingText="Still processing..."
                        spinnerClassName="w-3.5 h-3.5"
                        contentClassName="inline-flex items-center justify-center gap-1"
                        onClick={() => handleResolveDuplicate(dup.id, "UNLINK")}
                        disabled={isDupRowPending(dup.id) || dup.status === "UNLINKED"}
                        className="px-3 py-1.5 rounded-lg bg-[#332515] hover:bg-[#42301C] border border-[#5E4425] text-[#F0B873] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Unlink2 className="w-3.5 h-3.5" />
                        <span>Unlink &amp; Re-check</span>
                      </LoadingButton>
                      <LoadingButton
                        type="button"
                        phase={dupActionLoader.getPhase(`${dup.id}:DISMISS`)}
                        loadingText="Dismissing..."
                        stillProcessingText="Still processing..."
                        spinnerClassName="w-3.5 h-3.5"
                        contentClassName="inline-flex items-center justify-center gap-1"
                        onClick={() => handleResolveDuplicate(dup.id, "DISMISS")}
                        disabled={isDupRowPending(dup.id) || dup.status === "DISMISSED"}
                        className="px-3 py-1.5 rounded-lg bg-[#1C211C] hover:bg-[#2E352D] border border-[#454D3E] text-[#B9BBAF] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </LoadingButton>
                    </div>
                  </div>
                  {isDupRowPending(dup.id) && (
                    <InlineLoadingStatus
                      phase={
                        dupActionLoader.getPhase(`${dup.id}:CONFIRM`) !== "idle"
                          ? dupActionLoader.getPhase(`${dup.id}:CONFIRM`)
                          : dupActionLoader.getPhase(`${dup.id}:UNLINK`) !== "idle"
                          ? dupActionLoader.getPhase(`${dup.id}:UNLINK`)
                          : dupActionLoader.getPhase(`${dup.id}:DISMISS`)
                      }
                      loadingText="Updating duplicate association..."
                      stillProcessingText="Still processing update..."
                    />
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
