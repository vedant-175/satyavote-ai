"use client";

import { useState, useCallback } from "react";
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
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function ClaimReviewClient({ claimId, initialClaim }) {
  const router = useRouter();

  const [claim, setClaim] = useState(initialClaim);
  const [error, setError] = useState(initialClaim ? null : "Claim record not found.");

  const [activeAction, setActiveAction] = useState("APPROVE");
  const [overrideVerdict, setOverrideVerdict] = useState(
    initialClaim?.finalVerdict || initialClaim?.aiVerdict || "MISLEADING"
  );
  const [note, setNote] = useState("");
  const adjudicateLoader = useTimedLoading();
  const [actionSuccess, setActionSuccess] = useState(null);
  const [actionError, setActionError] = useState(null);

  const fetchClaim = useCallback(async () => {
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
    }
  }, [claimId]);

  const handleAdjudicate = async () => {
    if (adjudicateLoader.isPending) return;
    setActionError(null);
    setActionSuccess(null);

    if (activeAction === "OVERRIDE") {
      if (!note || note.trim().length < 5) {
        setActionError(
          "Please provide a justification note (at least 5 characters) for overriding the AI verdict."
        );
        return;
      }
    } else if (activeAction === "ESCALATE") {
      if (!note || note.trim().length < 3) {
        setActionError(
          "Please provide an escalation note (at least 3 characters) for senior review."
        );
        return;
      }
    }

    try {
      const outcome = await adjudicateLoader.run(async () => {
        const res = await fetch(`/api/reviewer/claims/${claimId}/adjudicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: activeAction,
            newVerdict: activeAction === "OVERRIDE" ? overrideVerdict : undefined,
            note: note.trim() || undefined,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to submit adjudication." };
        }

        await fetchClaim();
        return { ok: true };
      });

      if (!outcome) return;
      if (outcome.error) {
        setActionError(outcome.error);
        return;
      }

      setActionSuccess(`Claim successfully ${activeAction.toLowerCase()}d and audit log entry created.`);
    } catch {
      setActionError("Network error submitting review.");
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
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6">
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

      {actionError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs flex items-center justify-between shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F08C8C] shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-[#F08C8C] hover:text-[#F1F0E8] font-bold ml-4 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          aria-live="polite"
          className="p-4 rounded-xl bg-[#1E2E1C] border border-[#384E34] text-[#86BF78] text-xs flex items-center justify-between shadow-2xs"
        >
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
              <div className="flex items-center gap-2 flex-wrap">
                {claim.supportCount > 0 && (
                  <span
                    title="Community +1 support indicates citizen attention priority only, never factual truth."
                    className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] border border-[#375231]"
                  >
                    Community +{claim.supportCount} Attention
                  </span>
                )}
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                  Language: {claim.language.toUpperCase()}
                </span>
              </div>
            </div>

            <p className="text-lg font-bold text-[#F1F0E8] leading-snug">
              "{claim.text}"
            </p>

            <div className="p-3.5 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F1F0E8] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#788766]" />
                  <span>AI Suggested Grounding</span>
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-mono font-semibold border ${getVerdictStyle(
                      claim.aiVerdict
                    )}`}
                  >
                    {claim.aiVerdict}
                  </span>
                  <span className="text-xs text-[#B9BBAF] font-mono">
                    {(claim.aiConfidence * 100).toFixed(0)}% Confidence
                  </span>
                </div>
              </div>

              {claim.aiReasoning && (
                <p className="text-xs text-[#B9BBAF] leading-relaxed pt-1">
                  {claim.aiReasoning}
                </p>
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
              <div className="p-6 text-center bg-[#252A24] border border-[#454D3E] rounded-lg text-[#B9BBAF] text-xs">
                No primary evidence retrieved for this claim.
              </div>
            ) : (
              <div className="bg-[#252A24] border border-[#454D3E] rounded-lg divide-y divide-[#454D3E]">
                {claim.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 hover:bg-[#2A3029] transition-colors duration-200 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[#F1F0E8]">{ev.sourceName}</span>
                        <span className="text-[11px] font-mono text-[#B9BBAF]">
                          &middot; {ev.kind}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold border ${getStanceStyle(
                          ev.stance
                        )}`}
                      >
                        {ev.stance}
                      </span>
                    </div>

                    {ev.title && (
                      <h4 className="text-xs font-medium text-[#F1F0E8]">{ev.title}</h4>
                    )}

                    {ev.snippet && (
                      <p className="text-xs text-[#B9BBAF] leading-relaxed">
                        {ev.snippet}
                      </p>
                    )}

                    {ev.url && (
                      <div className="pt-0.5">
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-[#A3D995] hover:underline inline-flex items-center gap-1 max-w-full truncate"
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

                <LoadingButton
                  type="button"
                  phase={adjudicateLoader.phase}
                  loadingText="Publishing..."
                  stillProcessingText="Still publishing..."
                  spinnerClassName="w-4 h-4"
                  contentClassName="inline-flex items-center justify-center gap-2"
                  onClick={handleAdjudicate}
                  className="w-full py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  <span>Approve &amp; Publish Claim</span>
                </LoadingButton>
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

                <LoadingButton
                  type="button"
                  phase={adjudicateLoader.phase}
                  loadingText="Saving..."
                  stillProcessingText="Still saving..."
                  spinnerClassName="w-4 h-4"
                  contentClassName="inline-flex items-center justify-center gap-2"
                  onClick={handleAdjudicate}
                  className="w-full py-2.5 rounded-lg bg-[#57432B] hover:bg-[#6E5536] text-[#E5A963] border border-[#E5A963]/30 text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Save Override &amp; Publish</span>
                </LoadingButton>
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

                <LoadingButton
                  type="button"
                  phase={adjudicateLoader.phase}
                  loadingText="Escalating..."
                  stillProcessingText="Still escalating..."
                  spinnerClassName="w-4 h-4"
                  contentClassName="inline-flex items-center justify-center gap-2"
                  onClick={handleAdjudicate}
                  className="w-full py-2.5 rounded-lg bg-[#2E352D] hover:bg-[#454D3E] text-[#F1F0E8] border border-[#454D3E] text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>Escalate Submission</span>
                </LoadingButton>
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