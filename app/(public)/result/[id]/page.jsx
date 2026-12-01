"use client";

import { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Link2,
  Image as ImageIcon,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Sparkles,
  ArrowLeft,
  Camera,
  Fingerprint,
  Search,
  Calendar,
  Cpu,
  AlertTriangle,
  Globe,
  Tag,
  Copy,
  Check,
} from "lucide-react";
import { CommunitySupportButton } from "@/components/claims/CommunitySupportButton";

const PIPELINE_STEPS = [
  {
    key: "RECEIVED",
    stepNum: 1,
    label: "Intake & Security Scan",
    desc: "Ingested with SSRF & payload guardrails verified",
  },
  {
    key: "PROCESSING",
    stepNum: 2,
    label: "Content & Claim Extraction",
    desc: "OCR extraction, web scraping & atomic claim breakdown",
  },
  {
    key: "AI_SUGGESTED",
    stepNum: 3,
    label: "Evidence Grounding & Scoring",
    desc: "Authoritative ECI/PIB matching & automated confidence scoring",
  },
  {
    key: "IN_REVIEW",
    stepNum: 4,
    label: "Human Reviewer Desk",
    desc: "Accredited fact-checkers adjudicating ground truth",
  },
  {
    key: "PUBLISHED",
    stepNum: 5,
    label: "Published Verdict",
    desc: "Certified determination published to public election ledger",
  },
];

export default function SubmissionResultPage({ params }) {
  const { id } = use(params);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const fetchStatus = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshing(true);
      try {
        const res = await fetch(`/api/submissions/${id}`);
        if (!res.ok) {
          if (res.status === 404) {
            setError("Submission not found. Please verify the ID.");
          } else {
            setError("Failed to retrieve submission details.");
          }
          return;
        }
        const json = await res.json();
        setData(json.data);
        setLastUpdated(new Date());
        setError(null);
      } catch {
        setError("Network error while polling status.");
      } finally {
        setLoading(false);
        if (manual) setIsRefreshing(false);
      }
    },
    [id]
  );

  const handleRetryVerification = async () => {
    setIsRetrying(true);
    try {
      const res = await fetch("/api/pipeline/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: id }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setError(errJson?.error?.message || "Failed to trigger verification retry.");
      }
      await fetchStatus(true);
    } catch {
      setError("Failed to trigger verification retry.");
    } finally {
      setIsRetrying(false);
    }
  };

  useEffect(() => {
    fetchStatus();

    // Poll every 3 seconds if status is pending
    const interval = setInterval(() => {
      if (data?.status === "RECEIVED" || data?.status === "PROCESSING") {
        fetchStatus();
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [fetchStatus, data?.status]);

  const copyIdToClipboard = () => {
    if (!id) return;
    navigator.clipboard?.writeText(id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 space-y-4 text-[#F1F0E8]">
        <div className="w-12 h-12 rounded-xl bg-[#252A24] border border-[#454D3E] flex items-center justify-center text-[#86BF78] shadow-xs">
          <RefreshCw className="w-6 h-6 animate-spin" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-sm font-semibold text-[#F1F0E8]">Loading Verification Status</p>
          <p className="text-xs text-[#B9BBAF] font-mono">Querying submission #{id ? id.slice(0, 10) : ""}...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-[#F1F0E8]">
        <div className="max-w-md w-full bg-[#252A24] border border-[#454D3E] rounded-xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-[#331C1C] border border-[#573333] flex items-center justify-center text-[#E57878] mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-[#F1F0E8]">Unable to Load Submission</h1>
          <p className="text-xs text-[#B9BBAF] leading-relaxed">
            {error || "The requested verification record does not exist or has expired."}
          </p>
          <div className="pt-2">
            <Link
              href="/submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold transition-colors shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Submit New Claim</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const getStepIndex = (status) => {
    switch (status) {
      case "RECEIVED":
        return 0;
      case "PROCESSING":
        return 1;
      case "AI_SUGGESTED":
        return 2;
      case "IN_REVIEW":
        return 3;
      case "PUBLISHED":
        return 4;
      case "ESCALATED":
        return 3;
      case "REJECTED":
        return 4;
      default:
        return 0;
    }
  };

  const currentStep = getStepIndex(data.status);
  const isEscalated = data.status === "ESCALATED";
  const isRejected = data.status === "REJECTED";
  const rejectionReason =
    (data.pipelineRuns || []).slice().reverse().find((r) => r.error)?.error ||
    (data.imageAnalysis?.flags || []).find((f) => f.includes("Rejected")) ||
    null;

  // Helper for status badge presentation
  const renderStatusBadge = (status) => {
    switch (status) {
      case "PUBLISHED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#1E2E1C] text-[#86BF78] border border-[#384E34] shadow-xs">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#86BF78]" />
            <span>PUBLISHED & VERIFIED</span>
          </span>
        );
      case "IN_REVIEW":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#1E2E1C] text-[#86BF78] border border-[#384E34] shadow-xs">
            <Clock className="w-3.5 h-3.5 text-[#86BF78]" />
            <span>IN HUMAN REVIEW</span>
          </span>
        );
      case "AI_SUGGESTED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#332515] text-[#E5A963] border border-[#57432B] shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#E5A963]" />
            <span>AI ANALYSIS COMPLETE</span>
          </span>
        );
      case "PROCESSING":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#332515] text-[#E5A963] border border-[#57432B] shadow-xs">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#E5A963]" />
            <span>PROCESSING INGESTION</span>
          </span>
        );
      case "ESCALATED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#332515] text-[#E5A963] border border-[#57432B] shadow-xs">
            <AlertTriangle className="w-3.5 h-3.5 text-[#E5A963]" />
            <span>ESCALATED</span>
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#331C1C] text-[#E57878] border border-[#573333] shadow-xs">
            <AlertCircle className="w-3.5 h-3.5 text-[#E57878]" />
            <span>REJECTED</span>
          </span>
        );
      case "FAILED":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#331C1C] text-[#E57878] border border-[#573333] shadow-xs">
            <AlertCircle className="w-3.5 h-3.5 text-[#E57878]" />
            <span>PIPELINE FAILED</span>
          </span>
        );
      case "RECEIVED":
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#252A24] text-[#B9BBAF] border border-[#454D3E] shadow-xs">
            <Clock className="w-3.5 h-3.5 text-[#B9BBAF]" />
            <span>SUBMISSION RECEIVED</span>
          </span>
        );
    }
  };

  const getLanguageLabel = (code) => {
    if (!code || code === "en") return "English";
    return `Legacy (${String(code).toUpperCase()})`;
  };

  // Content parsing: check if rawText contains separated context notes
  const isLinkOrImage = data.type === "LINK" || data.type === "IMAGE";
  const separateContextNotes = isLinkOrImage ? data.rawText : null;
  const primaryTextContent = !isLinkOrImage ? data.rawText : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-8 text-[#F1F0E8]">
      {/* 1. Improved Claim Information Header */}
      <div className="space-y-4 border-b border-[#454D3E] pb-6">
        {/* Navigation Breadcrumb / Back Link */}
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Submitter Dashboard</span>
          </Link>
          <span className="text-[11px] text-[#B9BBAF] font-mono">
            Auto-refreshes during processing
          </span>
        </div>

        {/* Header Main Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            {/* Metadata Pills */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={copyIdToClipboard}
                title="Click to copy full submission ID"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#252A24] hover:bg-[#2E352D] text-[#F1F0E8] border border-[#454D3E] text-xs font-mono font-medium transition-colors cursor-pointer"
              >
                <span>ID: #{data.id.slice(0, 10)}</span>
                {copiedId ? (
                  <Check className="w-3 h-3 text-[#86BF78]" />
                ) : (
                  <Copy className="w-3 h-3 text-[#B9BBAF]" />
                )}
              </button>

              {renderStatusBadge(data.status)}

              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E] text-xs font-mono">
                <Tag className="w-3 h-3 text-[#B9BBAF]" />
                <span>{data.type} Intake</span>
              </span>
            </div>

            {/* Page Title */}
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F0E8]">
              Election Verification Status Tracker
            </h1>

            {/* Ingestion Meta Line */}
            <div className="flex items-center gap-4 text-xs text-[#B9BBAF] flex-wrap pt-0.5">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>
                  Submitted {new Date(data.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })} at{" "}
                  {new Date(data.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <span className="text-[#454D3E]">&bull;</span>
              <div className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>Language: <strong className="text-[#F1F0E8]">{getLanguageLabel(data.language)}</strong></span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 shrink-0 self-start md:self-center">
            {(data.status === "FAILED" || data.status === "RECEIVED") && (
              <button
                onClick={handleRetryVerification}
                disabled={isRetrying}
                className="h-9 px-3.5 rounded-lg bg-[#332515] hover:bg-[#42301B] border border-[#57432B] text-xs font-semibold text-[#E5A963] inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? "animate-spin" : ""}`} />
                <span>{isRetrying ? "Retrying..." : "Retry Verification"}</span>
              </button>
            )}
            <button
              onClick={() => fetchStatus(true)}
              disabled={isRefreshing}
              className="h-9 px-3.5 rounded-lg bg-[#252A24] hover:bg-[#2E352D] border border-[#454D3E] text-xs font-semibold text-[#F1F0E8] inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#86BF78]" : "text-[#B9BBAF]"}`} />
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </button>
            <Link
              href="/submit"
              className="h-9 px-4 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <span>New Submission</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 2. Redesigned Verification Pipeline Stepper (Visual Centerpiece) */}
      <div className="rounded-2xl bg-[#1C211C] border border-[#454D3E] p-6 sm:p-8 shadow-md text-[#F1F0E8] space-y-6">
        {/* Stepper Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#454D3E] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#1E2E1C] border border-[#384E34] flex items-center justify-center text-[#86BF78]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold tracking-wider text-[#F1F0E8] uppercase">
                Verification Pipeline Progress
              </h2>
              <p className="text-[11px] text-[#B9BBAF]">
                Automated multi-stage fact verification and accredited human review
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-[#B9BBAF]">
            <span className="w-2 h-2 rounded-full bg-[#78A76E] animate-pulse" />
            <span>Polled: {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
          </div>
        </div>

        {/* 5-Stage Stepper Grid */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
          {PIPELINE_STEPS.map((step, idx) => {
            const isCompleted = idx < currentStep;
            const isCurrent = idx === currentStep;

            return (
              <div
                key={step.key}
                className={`relative rounded-xl p-4 transition-all duration-300 border flex flex-col justify-between ${
                  isCurrent
                    ? isEscalated
                      ? "bg-[#2E2016] border-[#B45309] shadow-lg ring-1 ring-[#F59E0B]/30"
                      : isRejected
                      ? "bg-[#2D1B1B] border-[#991B1B] shadow-lg ring-1 ring-[#EF4444]/30"
                      : "bg-[#273223] border-[#5E7952] shadow-lg ring-1 ring-[#82A874]/40"
                    : isCompleted
                    ? "bg-[#21291E] border-[#313E2C] hover:border-[#41533A]"
                    : "bg-[#181D16]/80 border-[#242C20] opacity-65"
                }`}
              >
                <div>
                  {/* Step Number and Status Indicator */}
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className={`text-[10px] font-mono uppercase font-bold px-1.5 py-0.5 rounded ${
                        isCurrent
                          ? "bg-[#1C2519] text-[#86BF78] border border-[#3E5236]"
                          : isCompleted
                          ? "bg-[#1A2218] text-[#7A9870]"
                          : "text-[#6B7565]"
                      }`}
                    >
                      Stage {step.stepNum}
                    </span>

                    {/* Stage State Icon */}
                    {isCompleted ? (
                      <div className="w-6 h-6 rounded-full bg-[#2A3724] border border-[#48633D] text-[#86BF78] flex items-center justify-center">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </div>
                    ) : isCurrent ? (
                      isEscalated ? (
                        <div className="w-6 h-6 rounded-full bg-[#3D2817] border border-[#B45309] text-[#F59E0B] flex items-center justify-center animate-pulse">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </div>
                      ) : isRejected ? (
                        <div className="w-6 h-6 rounded-full bg-[#3D1A1A] border border-[#991B1B] text-[#F87171] flex items-center justify-center">
                          <AlertCircle className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#374732] border-2 border-[#82A874] text-[#F1F0E8] flex items-center justify-center shadow-sm">
                          <span className="w-2 h-2 rounded-full bg-[#86BF78] animate-ping" />
                        </div>
                      )
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-[#1F251C] border border-[#454D3E] flex items-center justify-center text-[#5C6656]">
                        <Clock className="w-3 h-3" />
                      </div>
                    )}
                  </div>

                  {/* Stage Label */}
                  <h3
                    className={`text-xs font-bold leading-tight ${
                      isCurrent
                        ? "text-[#F1F0E8]"
                        : isCompleted
                        ? "text-[#C4D4BF]"
                        : "text-[#7B8675]"
                    }`}
                  >
                    {step.label}
                  </h3>

                  {/* Stage Description */}
                  <p
                    className={`text-[11px] mt-1.5 leading-snug ${
                      isCurrent
                        ? "text-[#B8C8B4]"
                        : isCompleted
                        ? "text-[#7B8E75]"
                        : "text-[#586153]"
                    }`}
                  >
                    {step.desc}
                  </p>
                </div>

                {/* State Tag at bottom of stage card */}
                <div className="pt-3 mt-2 border-t border-[#454D3E]">
                  {isCurrent ? (
                    <span
                      className={`text-[9px] font-mono font-bold tracking-wider uppercase px-1.5 py-0.5 rounded ${
                        isEscalated
                          ? "bg-[#3D2817] text-[#F59E0B] border border-[#B45309]"
                          : isRejected
                          ? "bg-[#3D1A1A] text-[#F87171] border border-[#991B1B]"
                          : "bg-[#1E2E1C] text-[#86BF78] border border-[#384E34]"
                      }`}
                    >
                      {isEscalated ? "ESCALATED" : isRejected ? "REJECTED" : "ACTIVE NOW"}
                    </span>
                  ) : isCompleted ? (
                    <span className="text-[9px] font-mono text-[#78A76E] tracking-wider uppercase font-semibold">
                      COMPLETED
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono text-[#586153] tracking-wider uppercase">
                      UPCOMING
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Active Stage Status Banner */}
        <div
          className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            isEscalated
              ? "bg-[#291D13] border-[#B45309]/60 text-[#F2D0B0]"
              : isRejected
              ? "bg-[#281515] border-[#991B1B]/60 text-[#F0C0C0]"
              : data.status === "PUBLISHED"
              ? "bg-[#1F2B1C] border-[#375231] text-[#CBE7C6]"
              : data.status === "IN_REVIEW"
              ? "bg-[#222C1E] border-[#3A4E34] text-[#D3E3CE]"
              : data.status === "AI_SUGGESTED"
              ? "bg-[#232C20] border-[#394B34] text-[#D4E4CF]"
              : "bg-[#20271C] border-[#323E2D] text-[#CAD7C5]"
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            <div
              className={`w-2.5 h-2.5 rounded-full mt-1 sm:mt-0 shrink-0 ${
                isEscalated
                  ? "bg-[#F59E0B] animate-pulse"
                  : isRejected
                  ? "bg-[#EF4444]"
                  : "bg-[#78A76E] animate-pulse"
              }`}
            />
            <div>
              <strong className="block sm:inline font-semibold text-[#F1F0E8]">
                {data.status === "RECEIVED" && "Intake Completed & Guardrails Cleared:"}
                {data.status === "PROCESSING" && "Automated Ingestion & Parsing Underway:"}
                {data.status === "AI_SUGGESTED" && "AI Evidence Grounding Completed:"}
                {data.status === "IN_REVIEW" && "Human Review Desk Adjudication Active:"}
                {data.status === "PUBLISHED" && "Official Determination Certified & Published:"}
                {data.status === "ESCALATED" && "Escalation in Progress:"}
                {data.status === "REJECTED" && "Verification Terminated:"}
              </strong>{" "}
              <span className="opacity-90">
                {data.status === "RECEIVED" &&
                  "Content is safely ingested into the verification pipeline. SSRF checks passed."}
                {data.status === "PROCESSING" &&
                  "Extracting OCR text, crawling cited public links, and isolating individual checkable statements."}
                {data.status === "AI_SUGGESTED" &&
                  "Preliminary verdicts generated from authoritative records. Enqueued for accredited reviewer adjudication."}
                {data.status === "IN_REVIEW" &&
                  "An accredited fact-checker is examining official source evidence and certifying the final election verdict."}
                {data.status === "PUBLISHED" &&
                  "The claim and all supporting evidence have been archived to the public verification database."}
                {data.status === "ESCALATED" &&
                  "Claim escalated to senior review for jurisdiction resolution or secondary evidence inspection."}
                {data.status === "REJECTED" &&
                  (rejectionReason ||
                    "This submission is outside SatyaVote AI's election-verification scope or did not meet verification guidelines.")}
              </span>
            </div>
          </div>

          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-[#1C211C] border border-[#454D3E] text-[#86BF78] shrink-0 font-semibold self-start sm:self-auto">
            QUEUE: {data.status}
          </span>
        </div>
      </div>

      {/* 3. Improved Submitted Input Content Card */}
      <div className="rounded-xl bg-[#252A24] border border-[#454D3E] p-6 sm:p-7 space-y-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#454D3E] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#86BF78]">
              {data.type === "LINK" ? (
                <Link2 className="w-4 h-4" />
              ) : data.type === "IMAGE" ? (
                <ImageIcon className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#F1F0E8] uppercase tracking-wider">
                Submitted Content ({data.type})
              </h2>
              <p className="text-[11px] text-[#B9BBAF]">
                Original material submitted by the citizen for election accuracy verification
              </p>
            </div>
          </div>

          <span className="text-xs font-mono px-2.5 py-1 rounded bg-[#1C211C] text-[#86BF78] border border-[#454D3E] font-semibold">
            Format: {data.type}
          </span>
        </div>

        {/* URL Content Section */}
        {data.url && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B9BBAF] font-mono block">
              Source URL Submitted for Fact-Check:
            </span>
            <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Link2 className="w-4 h-4 text-[#86BF78] shrink-0 mt-0.5" />
                <span className="text-xs sm:text-sm font-mono text-[#F1F0E8] break-all select-all">
                  {data.url}
                </span>
              </div>
              <a
                href={data.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-md bg-[#2E352D] hover:bg-[#384236] text-xs font-semibold text-[#F1F0E8] border border-[#454D3E] inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto transition-colors"
              >
                <span>Open Link</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        {/* Primary Submitted Text Content */}
        {primaryTextContent && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B9BBAF] font-mono block">
              Submitted Claim Statement / Text Content:
            </span>
            <div className="p-5 rounded-lg bg-[#1C211C] border border-[#454D3E] border-l-4 border-l-[#788766] text-sm sm:text-base text-[#F1F0E8] leading-relaxed whitespace-pre-wrap font-sans">
              "{primaryTextContent}"
            </div>
          </div>
        )}

        {/* Submitted Image Asset (Private RBAC Proxy) */}
        {(data.imageAccessUrl || data.imageUrl) && (
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B9BBAF] font-mono block">
              Submitted Election Graphic / Flyer:
            </span>
            <div className="rounded-xl bg-[#1C211C] border border-[#454D3E] p-3 flex flex-col items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.imageAccessUrl || data.imageUrl}
                alt="Submitted election flyer"
                className="max-h-80 object-contain rounded-lg"
              />
            </div>
          </div>
        )}

        {/* Visually Separated Submitter Context / Notes */}
        {separateContextNotes && (
          <div className="pt-2">
            <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
              <span className="text-[10px] uppercase font-mono font-bold text-[#86BF78] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>Submitter Context & Circulation Notes:</span>
              </span>
              <p className="text-xs text-[#B9BBAF] leading-relaxed whitespace-pre-wrap pl-5">
                {separateContextNotes}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 4. Image Forensics & Visual Verification Panel (Preserved & Styled Consistently) */}
      {data.imageAnalysis && (
        <div className="rounded-xl bg-[#252A24] border border-[#454D3E] p-6 sm:p-7 space-y-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#454D3E] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#86BF78]">
                <Camera className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#F1F0E8] uppercase tracking-wider">
                  Image Forensics & Visual Analysis
                </h2>
                <p className="text-[11px] text-[#B9BBAF]">
                  Automated EXIF inspection, perceptual hash comparison, and reverse indexing
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {data.imageAnalysis.perceptualHash && (
                <span className="text-[10px] font-mono px-2.5 py-1 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] flex items-center gap-1">
                  <Fingerprint className="w-3 h-3 text-[#86BF78]" />
                  <span>dHash: {data.imageAnalysis.perceptualHash}</span>
                </span>
              )}
              {data.imageAnalysis.aiGeneratedScore !== null &&
                data.imageAnalysis.aiGeneratedScore !== undefined && (
                  <span
                    className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded border uppercase flex items-center gap-1 ${
                      data.imageAnalysis.aiGeneratedScore >= 0.65
                        ? "bg-[#331C1C] text-[#E57878] border-[#573333]"
                        : data.imageAnalysis.aiGeneratedScore >= 0.35
                        ? "bg-[#332515] text-[#E5A963] border-[#57432B]"
                        : "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                    }`}
                  >
                    <Cpu className="w-3 h-3" />
                    <span>
                      AI Likelihood: {Math.round(data.imageAnalysis.aiGeneratedScore * 100)}%
                    </span>
                  </span>
                )}
            </div>
          </div>

          {/* Forensic Technical Details Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* EXIF Metadata Card */}
            <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-2.5 text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F1F0E8] font-mono flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>EXIF Metadata</span>
              </span>
              <div className="space-y-1.5 text-[#B9BBAF] pt-1">
                <div>
                  <span className="text-[10px] block uppercase font-mono text-[#B9BBAF]">Capture Date:</span>
                  <span className="text-[#F1F0E8] font-mono">
                    {data.imageAnalysis.exifJson?.captureDate || "None / Stripped"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] block uppercase font-mono text-[#B9BBAF]">Camera / Device:</span>
                  <span className="text-[#F1F0E8]">
                    {[data.imageAnalysis.exifJson?.make, data.imageAnalysis.exifJson?.model]
                      .filter(Boolean)
                      .join(" ") || "Unspecified"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] block uppercase font-mono text-[#B9BBAF]">Software:</span>
                  <span className="text-[#F1F0E8]">
                    {data.imageAnalysis.exifJson?.software || "None recorded"}
                  </span>
                </div>
              </div>
            </div>

            {/* Reverse Image Search Card */}
            <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-2.5 text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F1F0E8] font-mono flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>Reverse Image Index</span>
              </span>
              <div className="space-y-1.5 text-[#B9BBAF] pt-1">
                <div>
                  <span className="text-[10px] block uppercase font-mono text-[#B9BBAF]">Earliest Appearance:</span>
                  <span className="text-[#F1F0E8] font-mono">
                    {data.imageAnalysis.reverseSearchJson?.earliestAppearanceDate || "Current election cycle"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] block uppercase font-mono text-[#B9BBAF]">Web Occurrences:</span>
                  <span className="text-[#F1F0E8]">
                    {data.imageAnalysis.reverseSearchJson?.totalMatches ?? 0} historical match(es)
                  </span>
                </div>
              </div>
            </div>

            {/* Extracted OCR Transcription Card */}
            <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-2.5 text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F1F0E8] font-mono flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#86BF78]" />
                <span>OCR Extracted Text</span>
              </span>
              <div className="space-y-1.5 pt-1">
                <p className="text-[#F1F0E8] bg-[#252A24] p-2.5 rounded border border-[#454D3E] max-h-36 overflow-y-auto leading-relaxed text-xs">
                  {data.imageAnalysis.ocrText || "No visible text detected"}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Claims Identified for Verification (Extracted Atomic Claims) */}
      <div className="rounded-xl bg-[#252A24] border border-[#454D3E] p-6 sm:p-7 space-y-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#454D3E] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#86BF78]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#F1F0E8] uppercase tracking-wider">
                Claims Identified for Verification ({data.claims.length})
              </h2>
              <p className="text-[11px] text-[#B9BBAF]">
                Individual factual assertions extracted for evidence grounding and fact-checker review
              </p>
            </div>
          </div>

          <span className="text-xs text-[#B9BBAF] font-mono">
            {data.claims.length === 0
              ? isRejected
                ? "Rejected — Not Election-Related"
                : "Awaiting Claim Extraction"
              : `${data.claims.length} Extracted Claim(s)`}
          </span>
        </div>

        {data.claims.length === 0 ? (
          data.linkedDuplicate?.canonicalClaim ? (
            <div className="p-6 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#323830] pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono uppercase px-2.5 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] border border-[#375231] font-semibold">
                    Linked Canonical Claim ({data.linkedDuplicate.matchType})
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#252A24] border border-[#454D3E] text-[#B9BBAF]">
                    Status: {data.linkedDuplicate.status}
                  </span>
                </div>
                {data.linkedDuplicate.canonicalClaim.finalVerdict && (
                  <Link
                    href={`/claims/${data.linkedDuplicate.canonicalClaim.id}`}
                    className="text-xs font-semibold text-[#A3D995] hover:underline inline-flex items-center gap-1"
                  >
                    <span>View Verified Public Report</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-bold text-[#F1F0E8]">
                  "{data.linkedDuplicate.canonicalClaim.text}"
                </p>
                {data.linkedDuplicate.matchReason && (
                  <p className="text-xs text-[#B9BBAF]">{data.linkedDuplicate.matchReason}</p>
                )}
              </div>

              <CommunitySupportButton
                claimId={data.linkedDuplicate.canonicalClaim.id}
                initialSupportCount={data.linkedDuplicate.canonicalClaim.supportCount || 0}
              />
            </div>
          ) : isRejected ? (
            <div className="p-10 text-center bg-[#281515]/60 border border-[#991B1B]/60 rounded-xl text-xs text-[#F0C0C0] space-y-2.5">
              <AlertCircle className="w-8 h-8 text-[#F87171] mx-auto" />
              <p className="font-semibold text-sm text-[#F1F0E8]">
                Submission Automatically Rejected by AI Engine
              </p>
              <p className="text-xs text-[#F0C0C0] max-w-lg mx-auto leading-relaxed">
                {rejectionReason ||
                  "SatyaVote AI strictly verifies election, voting, candidate, EVM, voter ID, and ECI-related claims. Submitted text, links, or images outside this scope are rejected automatically."}
              </p>
            </div>
          ) : (
            <div className="p-10 text-center bg-[#1C211C] border border-[#454D3E] rounded-xl text-xs text-[#B9BBAF] space-y-2.5">
              <Clock className="w-8 h-8 text-[#B9BBAF] mx-auto animate-pulse" />
              <p className="font-semibold text-sm text-[#F1F0E8]">Claim Extraction in Progress</p>
              <p className="text-xs text-[#B9BBAF] max-w-md mx-auto leading-relaxed">
                The automated intake pipeline is currently parsing the content, decomposing compound statements into atomic claims, and querying authoritative repositories.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-6">
            {data.claims.map((claim, claimIdx) => (
              <div
                key={claim.id}
                className="p-5 sm:p-6 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-4 shadow-xs"
              >
                {/* Claim Card Top Metadata Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#454D3E] pb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-semibold text-[#F1F0E8]">
                      Claim {claimIdx + 1} of {data.claims.length}
                    </span>
                    <span className="text-[#454D3E]">&bull;</span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase font-medium ${
                        claim.checkable
                          ? "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                          : "bg-[#252A24] text-[#B9BBAF] border-[#454D3E]"
                      }`}
                    >
                      {claim.checkable ? "Checkable Factual" : "Opinion / Procedural"}
                    </span>
                    <span className="text-[10px] font-mono text-[#B9BBAF] uppercase">
                      Lang: {claim.language}
                    </span>
                  </div>

                  {/* Compact Verdict & Review Status Label */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {claim.finalVerdict ? (
                      <span
                        className={`text-xs font-mono font-bold px-3 py-1 rounded-md border uppercase flex items-center gap-1.5 shadow-xs ${
                          claim.finalVerdict === "CONTRADICTED"
                            ? "bg-[#331C1C] text-[#E57878] border-[#573333]"
                            : claim.finalVerdict === "SUPPORTED"
                            ? "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                            : claim.finalVerdict === "MISLEADING"
                            ? "bg-[#332515] text-[#E5A963] border-[#57432B]"
                            : "bg-[#252A24] text-[#B9BBAF] border-[#454D3E]"
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>OFFICIAL VERDICT: {claim.finalVerdict}</span>
                      </span>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded border uppercase ${
                            claim.aiVerdict === "CONTRADICTED"
                              ? "bg-[#331C1C] text-[#E57878] border-[#573333]"
                              : claim.aiVerdict === "SUPPORTED"
                              ? "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]"
                              : claim.aiVerdict === "MISLEADING"
                              ? "bg-[#332515] text-[#E5A963] border-[#57432B]"
                              : "bg-[#252A24] text-[#B9BBAF] border-[#454D3E]"
                          }`}
                        >
                          AI SUGGESTED: {claim.aiVerdict}
                        </span>
                        {claim.aiConfidence > 0 && (
                          <span
                            title="Internal heuristic score reflecting source reliability, entailment, and independence (not a statistically calibrated probability)"
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#252A24] border border-[#454D3E] text-[#86BF78]"
                          >
                            Heuristic Score: {Math.round(claim.aiConfidence * 100)}%
                          </span>
                        )}
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#332515] text-[#E5A963] border border-[#57432B]">
                          Preliminary — Pending Human Review
                        </span>
                      </div>
                    )}

                    {claim.checkable &&
                      ["AI_SUGGESTED", "IN_REVIEW", "ESCALATED", "PUBLISHED"].includes(data.status) && (
                        <CommunitySupportButton
                          claimId={claim.id}
                          initialSupportCount={claim.supportCount || 0}
                          compact
                        />
                      )}
                  </div>
                </div>

                {/* Confidence Score Basis Explanation (Phase 4 Transparency) */}
                {claim.aiConfidence > 0 && claim.v2Metadata?.confidenceMeta && (
                  <div className="p-3 rounded-lg bg-[#252A24] border border-[#454D3E] text-[11px] text-[#B9BBAF] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono uppercase text-[10px] font-semibold text-[#86BF78]">
                        Confidence Basis ({claim.v2Metadata.confidenceMeta.kind || "INTERNAL_HEURISTIC_ESTIMATE"})
                      </span>
                      <span className="font-mono text-[10px] text-[#B9BBAF]">
                        Evidence Quality: {Math.round((claim.v2Metadata.confidenceMeta.evidenceQualityScore || 0) * 100)}%
                      </span>
                    </div>
                    <p className="text-[11px] text-[#B9BBAF] leading-snug">
                      {claim.v2Metadata.confidenceMeta.note}
                    </p>
                    {claim.v2Metadata.confidenceMeta.factors && claim.v2Metadata.confidenceMeta.factors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {claim.v2Metadata.confidenceMeta.factors.map((f, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E]"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Claim Statement Heading */}
                <div className="py-1 space-y-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#B9BBAF] block mb-1">
                    Asserted Claim Statement:
                  </span>
                  <p className="text-base sm:text-lg font-semibold text-[#F1F0E8] leading-relaxed border-l-3 border-[#788766] pl-3.5 my-1 font-serif">
                    "{claim.text}"
                  </p>
                  {claim.originalText && claim.originalText !== claim.text && (
                    <div className="text-xs text-[#B9BBAF] bg-[#252A24] border border-[#454D3E] rounded p-2.5">
                      <span className="text-[10px] font-mono uppercase text-[#86BF78] block mb-0.5">
                        Original Language Text ({claim.language?.toUpperCase()}):
                      </span>
                      <span className="italic">"{claim.originalText}"</span>
                    </div>
                  )}
                  {claim.v2Metadata?.entities && claim.v2Metadata.entities.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {claim.v2Metadata.entities.slice(0, 6).map((ent, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#252A24] text-[#B9BBAF] border border-[#454D3E]"
                        >
                          {ent}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Similar Claim Match Banner */}
                {claim.matchedClaimId && (
                  <div className="p-3.5 rounded-lg bg-[#1E2E1C] border border-[#384E34] text-xs text-[#86BF78] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#86BF78] shrink-0" />
                      <span>
                        <strong>Identical Claim Previously Verified:</strong> Matched existing certified record.
                      </span>
                    </div>
                    <Link
                      href={`/claims/${claim.matchedClaimId}`}
                      target="_blank"
                      className="text-xs font-semibold text-[#86BF78] hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>View Certified Record</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                )}

                {/* 5. Reviewer Update (Subtle Olive-Green Treatment) */}
                {claim.finalNote && (
                  <div className="rounded-lg bg-[#1E2E1C] border border-[#384E34] border-l-4 border-l-[#788766] p-4 space-y-1.5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] uppercase font-mono font-bold text-[#86BF78] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#86BF78]" />
                        <span>Accredited Reviewer Determination & Notes:</span>
                      </span>
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[#1E2E1C] text-[#86BF78] border border-[#384E34]">
                        HUMAN CERTIFIED
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm leading-relaxed text-[#F1F0E8] font-sans pl-5">
                      {claim.finalNote}
                    </p>
                  </div>
                )}

                {/* AI Grounded Reasoning (Clean neutral card) */}
                {claim.aiReasoning && !claim.finalNote && (
                  <div className="rounded-lg bg-[#252A24] border border-[#454D3E] border-l-4 border-l-[#E5A963] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] uppercase font-mono font-bold text-[#E5A963] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#E5A963]" />
                        <span>AI-Generated Preliminary Arbitration (Unreviewed):</span>
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#332515] text-[#E5A963] border border-[#57432B]">
                        PRELIMINARY AI FINDING
                      </span>
                    </div>
                    <p className="text-xs text-[#B9BBAF] leading-relaxed pl-5">
                      {claim.aiReasoning}
                    </p>
                    {claim.v2Metadata?.limitations && claim.v2Metadata.limitations.length > 0 && (
                      <ul className="list-disc pl-8 space-y-0.5 text-[11px] text-[#B9BBAF]/90">
                        {claim.v2Metadata.limitations.slice(0, 3).map((lim, i) => (
                          <li key={i}>{lim}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Retrieved Grounding Evidence Sources */}
                <div className="pt-3 border-t border-[#454D3E] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#F1F0E8] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#86BF78]" />
                        <span>Evidence-Backed Findings ({claim.evidence?.length || 0})</span>
                      </span>
                      <span className="text-[11px] text-[#B9BBAF]">
                        Citations cross-checked against official gazettes, ECI notifications, and press archives
                      </span>
                    </div>
                    {claim.evidence && claim.evidence.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-[#1E2E1C] text-[#86BF78] border border-[#384E34]">
                          Supporting: {claim.evidence.filter((e) => (e.v2Assessment?.stance || e.stance) === "SUPPORTS").length}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#331C1C] text-[#E57878] border border-[#573333]">
                          Contradicting: {claim.evidence.filter((e) => (e.v2Assessment?.stance || e.stance) === "CONTRADICTS").length}
                        </span>
                      </div>
                    )}
                  </div>

                  {!claim.evidence || claim.evidence.length === 0 ? (
                    <div className="p-3.5 rounded-lg bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF] flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-[#B9BBAF] animate-spin" />
                      <span>Evidence gathering and cross-source verification in progress...</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {claim.evidence.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3.5 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#5D6657] transition-colors space-y-2 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-[#F1F0E8]">
                                {ev.sourceName}
                              </span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E] font-medium uppercase">
                                {ev.kind}{ev.sourceAuthority ? ` • ${ev.sourceAuthority}` : ""}
                              </span>
                              {ev.v2Assessment?.relevanceStatus && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                                  {ev.v2Assessment.relevanceStatus} ({Math.round((ev.v2Assessment.relevanceScore || 0) * 100)}%)
                                </span>
                              )}
                              {ev.isIndependent === false ? (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#332515] text-[#E5A963] border border-[#57432B]">
                                  SYNDICATED
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E2E1C] text-[#86BF78] border border-[#384E34]">
                                  INDEPENDENT
                                </span>
                              )}
                            </div>

                            {/* Clear Supporting vs Contradicting Stance Badge */}
                            <span
                              className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 ${
                                (ev.v2Assessment?.stance || ev.stance) === "SUPPORTS"
                                  ? "bg-[#1E2E1C] text-[#86BF78] border border-[#384E34]"
                                  : (ev.v2Assessment?.stance || ev.stance) === "CONTRADICTS"
                                  ? "bg-[#331C1C] text-[#E57878] border border-[#573333]"
                                  : "bg-[#252A24] text-[#B9BBAF] border border-[#454D3E]"
                              }`}
                            >
                              {(ev.v2Assessment?.stance || ev.stance) === "SUPPORTS" ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3 text-[#86BF78]" />
                                  <span>SUPPORTS CLAIM</span>
                                </>
                              ) : (ev.v2Assessment?.stance || ev.stance) === "CONTRADICTS" ? (
                                <>
                                  <AlertCircle className="w-3 h-3 text-[#E57878]" />
                                  <span>CONTRADICTS CLAIM</span>
                                </>
                              ) : (
                                <span>{ev.v2Assessment?.stance || "CONTEXTUAL CITATION"}</span>
                              )}
                            </span>
                          </div>

                          {ev.title && (
                            <div className="text-xs font-semibold text-[#F1F0E8]">
                              {ev.url ? (
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#86BF78] hover:underline inline-flex items-center gap-1.5"
                                >
                                  <span>{ev.title}</span>
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                </a>
                              ) : (
                                <span>{ev.title}</span>
                              )}
                            </div>
                          )}

                          {ev.snippet && (
                            <p className="text-xs text-[#B9BBAF] leading-relaxed bg-[#1C211C] p-3 rounded border border-[#454D3E] italic">
                              "{ev.snippet}"
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B9BBAF]">
                            {ev.v2Assessment?.assessmentReason && (
                              <span className="text-[11px] text-[#B9BBAF]">
                                <strong className="text-[#F1F0E8] font-medium">Assessment:</strong>{" "}
                                {ev.v2Assessment.assessmentReason}
                              </span>
                            )}
                            <div className="flex items-center gap-3 font-mono text-[10px] text-[#B9BBAF]/80 ml-auto">
                              {ev.publicationTimestamp && (
                                <span>
                                  Published: {new Date(ev.publicationTimestamp).toLocaleDateString()}
                                </span>
                              )}
                              {ev.retrievedAt && (
                                <span>
                                  Retrieved: {new Date(ev.retrievedAt).toLocaleDateString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Footer Navigation */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#B9BBAF] pt-2 border-t border-[#454D3E]">
        <Link
          href="/claims"
          className="hover:text-[#F1F0E8] inline-flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Browse Public Verified Claims</span>
        </Link>
        <Link
          href="/methodology"
          className="hover:text-[#F1F0E8] inline-flex items-center gap-1.5 transition-colors"
        >
          <span>Verification Methodology & Platform Limitations</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}
