"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  AlertOctagon,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Sparkles,
  ShieldCheck,
  Check,
  AlertTriangle,
  History,
} from "lucide-react";

export default function ClaimReviewPage({ params }) {
  const { id: claimId } = use(params);
  const router = useRouter();

  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activeAction, setActiveAction] = useState("APPROVE");
  const [overrideVerdict, setOverrideVerdict] = useState("MISLEADING");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState(null);

  const fetchClaim = async () => {

    setLoading(true);
    try {
      const res = await fetch(`/api/reviewer/claims/${claimId}`);
      if (!res.ok) {
        throw new Error("Failed to load claim review details.");
      }
      const data = await res.json();
      setClaim(data.data);
      if (data.data.finalVerdict) {
        setOverrideVerdict(data.data.finalVerdict);
      } else {
        setOverrideVerdict(data.data.aiVerdict);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading claim.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClaim();
  }, [claimId]);

  const handleAdjudicate = async () => {
    if (activeAction === "OVERRIDE") {
      if (!note || note.trim().length < 5) {
        alert("Please provide a justification note (at least 5 characters) for overriding the AI verdict.");
        return;
      }
    } else if (activeAction === "ESCALATE") {
      if (!note || note.trim().length < 3) {
        alert("Please provide an escalation note (at least 3 characters) for senior review.");
        return;
      }
    }

    setSubmitting(true);
    setActionSuccess(null);

    try {
      const res = await fetch(`/api/reviewer/claims/${claimId}/adjudicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: activeAction,
          newVerdict: activeAction === "OVERRIDE" ? overrideVerdict : undefined,
          note: note.trim() || undefined,
          version: claim?.version,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        alert(errJson.error?.message || "Failed to submit adjudication.");
        return;
      }

      setActionSuccess(`Claim successfully ${activeAction.toLowerCase()}d and audit log entry created.`);
      await fetchClaim();
    } catch {
      alert("Network error submitting review.");
    } finally {
      setSubmitting(false);
    }
  };

  const getVerdictStyle = (v) => {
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

  const getStanceStyle = (stance) => {
    switch (stance) {
      case "SUPPORTS":
        return "bg-[#1E2E1C] text-[#86BF78] border-[#384E34]";
      case "CONTRADICTS":
        return "bg-[#331C1C] text-[#E57878] border-[#573333]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-16 space-y-3">
        <div className="w-10 h-10 border-2 border-[#788766] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-[#B9BBAF] font-mono">Loading claim review workspace...</p>
      </div>
    );
  }

  if (error || !claim) {
    return (
      <div className="max-w-xl mx-auto my-16 p-8 bg-[#252A24] border border-[#454D3E] rounded-xl text-center space-y-4 shadow-sm">
        <AlertTriangle className="w-8 h-8 text-[#E57878] mx-auto" />
        <h2 className="text-lg font-bold text-[#F1F0E8]">Unable to load claim</h2>
        <p className="text-xs text-[#B9BBAF]">{error || "Claim record not found."}</p>
        <Link
          href="/reviewer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#788766] text-[#F1F0E8] text-xs font-semibold hover:bg-[#899776] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Reviewer Queue</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#454D3E] gap-3">
        <div className="flex items-center gap-2">
          <Link
            href="/reviewer"
            className="p-1.5 rounded-lg bg-[#252A24] hover:bg-[#2E352D] text-[#B9BBAF] hover:text-[#F1F0E8] border border-[#454D3E] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-2 text-xs font-mono text-[#B9BBAF]">
            <Link href="/reviewer" className="hover:text-[#F1F0E8]">
              Reviewer Queue
            </Link>
            <span>/</span>
            <span className="text-[#F1F0E8] font-bold">Claim #{claim.id.slice(0, 8)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#B9BBAF]">
            Submission Status: <strong className="text-[#F1F0E8] font-mono">{claim.submission.status}</strong>
          </span>
          {claim.finalVerdict && (
            <span
              className={`px-2.5 py-0.5 rounded text-xs font-mono font-semibold border ${getVerdictStyle(
                claim.finalVerdict
              )}`}
            >
              PUBLISHED: {claim.finalVerdict}
            </span>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="p-4 rounded-xl bg-[#1E2E1C] border border-[#384E34] text-[#86BF78] text-xs flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#86BF78] shrink-0" />
            <span>{actionSuccess}</span>
          </div>
          <button
            onClick={() => setActionSuccess(null)}
            className="text-[#86BF78] hover:text-[#F1F0E8] font-bold ml-4 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main Grid: 3 columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Col: Original Submission */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3 shadow-2xs">
            <h2 className="text-xs font-semibold text-[#F1F0E8] uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-[#788766]" />
              <span>Original Submission</span>
            </h2>

            <div className="text-xs space-y-2 text-[#B9BBAF]">
              <div className="flex items-center justify-between border-b border-[#454D3E] pb-2">
                <span>Type</span>
                <span className="font-mono uppercase text-[#F1F0E8]">{claim.submission.type}</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#454D3E] pb-2">
                <span>Language</span>
                <span className="font-mono uppercase text-[#F1F0E8]">{claim.submission.language}</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#454D3E] pb-2">
                <span>Submitted</span>
                <span className="font-mono text-[#F1F0E8]">
                  {new Date(claim.submission.createdAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            <div className="pt-2">
              <span className="text-[11px] font-semibold text-[#B9BBAF] block mb-1">
                Raw Input Content:
              </span>
              {claim.submission.url && (
                <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs break-all">
                  <a
                    href={claim.submission.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#788766] hover:text-[#899776] hover:underline flex items-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{claim.submission.url}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 ml-auto" />
                  </a>
                </div>
              )}

              {(claim.submission.imageAccessUrl || claim.submission.imageUrl) && (
                <div className="mt-2 rounded-lg overflow-hidden border border-[#454D3E]">
                  <img
                    src={claim.submission.imageAccessUrl || claim.submission.imageUrl}
                    alt="Submitted Election Media"
                    className="w-full max-h-48 object-cover bg-black/40"
                  />
                </div>
              )}

              {claim.submission.rawText && (
                <div className="mt-2 p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F1F0E8] leading-relaxed max-h-56 overflow-y-auto">
                  {claim.submission.rawText}
                </div>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3 shadow-2xs">
            <h2 className="text-xs font-semibold text-[#F1F0E8] uppercase tracking-wider flex items-center gap-2">
              <span>Extracted Claims ({claim.submission.claims.length})</span>
            </h2>
            <div className="space-y-2">
              {claim.submission.claims.map((sc, idx) => (
                <Link
                  key={sc.id}
                  href={`/reviewer/claim/${sc.id}`}
                  className={`block p-2.5 rounded-lg text-xs transition-all border ${
                    sc.id === claim.id
                      ? "bg-[#2E352D] border-[#788766] text-[#F1F0E8] font-semibold"
                      : "bg-[#1C211C] hover:bg-[#2E352D] border-[#454D3E] text-[#B9BBAF]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] text-[#B9BBAF]">Claim #{idx + 1}</span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${getVerdictStyle(
                        sc.finalVerdict || sc.aiVerdict
                      )}`}
                    >
                      {sc.finalVerdict || sc.aiVerdict}
                    </span>
                  </div>
                  <p className="line-clamp-2">{sc.text}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Center Col: Claim Under Review & Evidence */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-mono tracking-wider text-[#B9BBAF] font-semibold">
                Atomic Claim Under Adjudication
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                Language: {claim.language.toUpperCase()}
              </span>
            </div>

            <p className="text-lg font-bold text-[#F1F0E8] leading-snug">
              "{claim.text}"
            </p>

            {claim.originalText && claim.originalText !== claim.text && (
              <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#B9BBAF]">
                <span className="text-[10px] font-mono uppercase text-[#788766] block mb-0.5">
                  Original Untranslated Source ({claim.language.toUpperCase()}):
                </span>
                <span className="italic">"{claim.originalText}"</span>
              </div>
            )}

            {claim.v2Metadata?.entities && claim.v2Metadata.entities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1C211C] text-[#A3D995] border border-[#384E34] uppercase">
                  {claim.v2Metadata.claimType || "FACTUAL"}
                </span>
                {claim.v2Metadata.entities.slice(0, 6).map((ent, idx) => (
                  <span
                    key={idx}
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]"
                  >
                    {ent}
                  </span>
                ))}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F0E8] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#788766]" />
                  <span>Deterministic Arbitration & AI Grounding</span>
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-mono font-semibold border ${getVerdictStyle(
                      claim.aiVerdict
                    )}`}
                  >
                    {claim.aiVerdict}
                  </span>
                  <span
                    title="Internal heuristic score reflecting source authority and entailment (not a calibrated probability)"
                    className="text-xs text-[#B9BBAF] font-mono"
                  >
                    {(claim.aiConfidence * 100).toFixed(0)}% Heuristic Score
                  </span>
                </div>
              </div>

              {claim.aiReasoning && (
                <p className="text-xs text-[#B9BBAF] leading-relaxed pt-1">
                  {claim.aiReasoning}
                </p>
              )}

              {claim.v2Metadata?.conflicts?.hasConflict && (
                <div className="p-2 rounded bg-[#332515] border border-[#57432B] text-[#E5A963] text-[11px] flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{claim.v2Metadata.conflicts.summary || "Evidence conflict detected; resolve before certification."}</span>
                </div>
              )}

              {claim.v2Metadata?.limitations && claim.v2Metadata.limitations.length > 0 && (
                <div className="pt-1 border-t border-[#454D3E]/60">
                  <span className="text-[10px] font-mono uppercase text-[#B9BBAF] block mb-1">
                    Verification Limitations & Advisories:
                  </span>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#B9BBAF]">
                    {claim.v2Metadata.limitations.slice(0, 4).map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {claim.submission.imageAnalysis && (
            <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3 shadow-2xs">
              <h3 className="text-xs font-semibold text-[#F1F0E8] uppercase tracking-wider flex items-center gap-2">
                <ImageIcon className="w-3.5 h-3.5 text-[#788766]" />
                <span>Forensic Image Analysis</span>
              </h3>

              {claim.submission.imageAnalysis.flags.length > 0 && (
                <div className="space-y-1.5">
                  {claim.submission.imageAnalysis.flags.map((flag, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-[#332515] border border-[#57432B] text-[#E5A963] text-xs flex items-center gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{flag}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded bg-[#1C211C] border border-[#454D3E]">
                  <span className="text-[10px] text-[#B9BBAF] uppercase block">Perceptual Hash (dHash)</span>
                  <span className="font-mono text-[#F1F0E8] truncate block">
                    {claim.submission.imageAnalysis.perceptualHash || "N/A"}
                  </span>
                </div>
                <div className="p-2 rounded bg-[#1C211C] border border-[#454D3E]">
                  <span className="text-[10px] text-[#B9BBAF] uppercase block">AI Generation Likelihood</span>
                  <span className="font-mono text-[#F1F0E8]">
                    {claim.submission.imageAnalysis.aiGeneratedScore !== null
                      ? `${(claim.submission.imageAnalysis.aiGeneratedScore * 100).toFixed(0)}% (Estimate)`
                      : "N/A"}
                  </span>
                </div>
              </div>

              {claim.submission.imageAnalysis.ocrText && (
                <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs">
                  <span className="text-[10px] text-[#B9BBAF] uppercase font-semibold block mb-1">
                    OCR Transcribed Text:
                  </span>
                  <p className="text-[#F1F0E8] italic line-clamp-3">
                    "{claim.submission.imageAnalysis.ocrText}"
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F1F0E8] uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[#788766]" />
                <span>Retrieved Primary Evidence ({claim.evidence.length})</span>
              </h3>
            </div>

            {claim.evidence.length === 0 ? (
              <div className="p-6 text-center bg-[#252A24] border border-[#454D3E] rounded-xl text-[#B9BBAF] text-xs">
                No primary evidence retrieved for this claim.
              </div>
            ) : (
              <div className="space-y-2.5">
                {claim.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-xl bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-colors space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-[#F1F0E8]">{ev.sourceName}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                          {ev.kind}
                        </span>
                        {ev.retrievalStatus && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#1C211C] text-[#A3D995] border border-[#454D3E]">
                            {ev.retrievalStatus}
                          </span>
                        )}
                        {ev.v2Assessment?.relevanceStatus && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                            REL: {ev.v2Assessment.relevanceStatus} ({Math.round((ev.v2Assessment.relevanceScore || 0) * 100)}%)
                          </span>
                        )}
                        {ev.isIndependent === false && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#332515] text-[#E5A963] border border-[#57432B]">
                            SYNDICATED / DUPLICATE
                          </span>
                        )}
                        {ev.actualHostname && (
                          <span className="text-[10px] font-mono text-[#B9BBAF]">
                            [{ev.actualHostname}]
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold border ${getStanceStyle(
                          ev.v2Assessment?.stance || ev.stance
                        )}`}
                      >
                        {ev.v2Assessment?.stance || ev.stance}
                      </span>
                    </div>

                    {ev.v2Assessment?.assessmentReason && (
                      <div className="text-[10px] font-mono text-[#788766]">
                        Entailment Check: {ev.v2Assessment.assessmentReason}
                      </div>
                    )}

                    {ev.title && (
                      <h4 className="text-xs font-medium text-[#F1F0E8]">{ev.title}</h4>
                    )}

                    {(ev.exactPassage || ev.snippet) && (
                      <p className="text-xs text-[#B9BBAF] leading-relaxed bg-[#1C211C] p-2.5 rounded-lg border border-[#454D3E]">
                        {ev.exactPassage || ev.snippet}
                      </p>
                    )}

                    {ev.contentHash && (
                      <div className="text-[10px] font-mono text-[#B9BBAF] truncate">
                        SHA-256: {ev.contentHash}
                      </div>
                    )}

                    {ev.url && (
                      <div className="pt-1">
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#788766] hover:text-[#899776] hover:underline inline-flex items-center gap-1 max-w-full truncate"
                        >
                          <span>{ev.url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Adjudication Control & Audit Trail */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4 shadow-2xs">
            <div>
              <h2 className="text-sm font-bold text-[#F1F0E8] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#788766]" />
                <span>Adjudication Control</span>
              </h2>
              <p className="text-xs text-[#B9BBAF] mt-1">
                Certify this claim for public verification or override the automated assessment.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[#1C211C] p-1 rounded-lg border border-[#454D3E]">
              <button
                type="button"
                onClick={() => setActiveAction("APPROVE")}
                className={`py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  activeAction === "APPROVE"
                    ? "bg-[#788766] text-[#F1F0E8] shadow-xs"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => setActiveAction("OVERRIDE")}
                className={`py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  activeAction === "OVERRIDE"
                    ? "bg-[#332515] text-[#E5A963] border border-[#57432B] shadow-xs"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                Override
              </button>
              <button
                type="button"
                onClick={() => setActiveAction("ESCALATE")}
                className={`py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  activeAction === "ESCALATE"
                    ? "bg-[#2E352D] text-[#F1F0E8] border border-[#454D3E] shadow-xs"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                Escalate
              </button>
            </div>

            {activeAction === "APPROVE" && (
              <div className="space-y-3 pt-1">
                <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#384E34] text-xs text-[#86BF78] space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#86BF78]" />
                    <span>Approve AI-Suggested Verdict</span>
                  </p>
                  <p className="text-[#86BF78]/90 text-[11px] leading-relaxed">
                    This accepts <strong>{claim.aiVerdict}</strong> with {(claim.aiConfidence * 100).toFixed(0)}% confidence and certifies it for the public verification database.
                  </p>
                </div>

                <div>
                  <label className="text-xs text-[#B9BBAF] block mb-1">Optional Reviewer Note:</label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="E.g., Corroborated against ECI standard instructions compendium."
                    rows={3}
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2.5 text-[#F1F0E8] placeholder:text-[#B9BBAF] focus:outline-none focus:border-[#788766]"
                  />
                </div>

                <button
                  onClick={handleAdjudicate}
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? "Publishing..." : "Approve & Publish Claim"}</span>
                </button>
              </div>
            )}

            {activeAction === "OVERRIDE" && (
              <div className="space-y-3 pt-1">
                <div className="p-3 rounded-lg bg-[#332515] border border-[#57432B] text-xs text-[#E5A963] space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-[#E5A963]" />
                    <span>Override AI Verdict</span>
                  </p>
                  <p className="text-[#E5A963]/90 text-[11px] leading-relaxed">
                    Select a new certified verdict. A justification note is <strong>mandatory</strong> for audit transparency.
                  </p>
                </div>

                <div>
                  <label className="text-xs text-[#F1F0E8] block mb-1 font-semibold">New Certified Verdict:</label>
                  <div className="grid grid-cols-2 gap-2">
                    {["CONTRADICTED", "SUPPORTED", "MISLEADING", "UNVERIFIED"].map((vd) => (
                      <button
                        key={vd}
                        type="button"
                        onClick={() => setOverrideVerdict(vd)}
                        className={`py-2 px-2.5 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer ${
                          overrideVerdict === vd
                            ? `${getVerdictStyle(vd)} ring-2 ring-[#788766]`
                            : "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E] hover:border-[#788766]"
                        }`}
                      >
                        {vd}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-[#F1F0E8] block mb-1 font-semibold">
                    Mandatory Justification Note: <span className="text-red-400">*</span>
                  </label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Provide specific reason why AI suggestion is being overridden..."
                    rows={4}
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2.5 text-[#F1F0E8] placeholder:text-[#B9BBAF] focus:outline-none focus:border-[#788766]"
                  />
                  <span className="text-[10px] text-[#B9BBAF] mt-0.5 block">
                    Minimum 5 characters required for compliance.
                  </span>
                </div>

                <button
                  onClick={handleAdjudicate}
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-[#57432B] hover:bg-[#6E5536] text-[#E5A963] border border-[#E5A963]/30 text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>{submitting ? "Recording Override..." : "Save Override & Publish"}</span>
                </button>
              </div>
            )}

            {activeAction === "ESCALATE" && (
              <div className="space-y-3 pt-1">
                <div className="p-3 rounded-lg bg-[#2A2234] border border-[#4E3866] text-xs text-[#C4A3F7] space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertOctagon className="w-4 h-4 text-[#C4A3F7]" />
                    <span>Escalate Claim</span>
                  </p>
                  <p className="text-[#C4A3F7]/90 text-[11px] leading-relaxed">
                    Flags submission for senior editorial review before public release.
                  </p>
                </div>

                <div>
                  <label className="text-xs text-[#F1F0E8] block mb-1 font-semibold">
                    Escalation Rationale: <span className="text-red-400">*</span>
                  </label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Detail doubts, jurisdictional issues, or pending official releases..."
                    rows={4}
                    className="w-full text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg p-2.5 text-[#F1F0E8] placeholder:text-[#B9BBAF] focus:outline-none focus:border-[#788766]"
                  />
                </div>

                <button
                  onClick={handleAdjudicate}
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-[#2E352D] hover:bg-[#454D3E] text-[#F1F0E8] border border-[#454D3E] text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>{submitting ? "Escalating..." : "Escalate Submission"}</span>
                </button>
              </div>
            )}
          </div>

          {/* Audit Trail */}
          <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3 shadow-2xs">
            <h3 className="text-xs font-semibold text-[#F1F0E8] uppercase tracking-wider flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-[#788766]" />
              <span>Adjudication Audit Trail ({claim.reviewActions.length})</span>
            </h3>

            {claim.reviewActions.length === 0 ? (
              <div className="p-4 text-center bg-[#1C211C] border border-[#454D3E] rounded-lg text-[#B9BBAF] text-xs">
                No human review actions recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {claim.reviewActions.map((ra) => (
                  <div
                    key={ra.id}
                    className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#F1F0E8]">{ra.reviewer.name || ra.reviewer.email}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#2E352D] text-[#B9BBAF]">
                        {ra.action}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#B9BBAF] flex items-center gap-2 font-mono">
                      <span>{ra.fromVerdict || "NONE"}</span>
                      <span>&rarr;</span>
                      <span className="text-[#F1F0E8] font-bold">{ra.toVerdict || "ESCALATED"}</span>
                    </div>

                    {ra.note && (
                      <p className="text-[#B9BBAF] text-[11px] italic pt-0.5">
                        "{ra.note}"
                      </p>
                    )}

                    <span className="text-[10px] text-[#B9BBAF] block pt-1 font-mono">
                      {new Date(ra.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}