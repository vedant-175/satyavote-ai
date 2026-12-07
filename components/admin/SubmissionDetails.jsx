"use client";

import Link from "next/link";
import { ArrowLeft, ExternalLink, ShieldAlert, Image as ImageIcon } from "lucide-react";
import { AdminStatusBadge } from "./AdminStatusBadge";

export function SubmissionDetails({ submission }) {
  if (!submission) {
    return (
      <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF]">
        Submission record not found.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/submissions"
          className="inline-flex items-center gap-1.5 text-xs text-[#F1F0E8]/90 hover:text-[#F1F0E8] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Submissions</span>
        </Link>

        <div className="flex items-center gap-2">
          <AdminStatusBadge value={submission.type} />
          <AdminStatusBadge value={submission.status} />
        </div>
      </div>

      {/* Separation-of-duties notice */}
      <div className="p-3.5 rounded-xl bg-[#2C2416] border border-[#664D26] flex items-start gap-2.5 text-xs text-[#F0B873]">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Governance Boundary:</strong> Administrative views are read-only for claim verdicts. Only accredited human reviewers may approve, override, escalate, or publish claims through the Reviewer Queue.
        </p>
      </div>

      {/* Submission Core Metadata */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
        <div className="border-b border-[#454D3E] pb-3 flex flex-wrap justify-between gap-2">
          <div>
            <h1 className="text-lg sm:text-xl font-serif font-bold text-[#F1F0E8]">
              Submission #{submission.id}
            </h1>
            <p className="text-xs text-[#B9BBAF]">
              Created {new Date(submission.createdAt).toLocaleString()} &middot; Language:{" "}
              <span className="font-mono uppercase">{submission.language}</span>
            </p>
          </div>
          {submission.submitter && (
            <Link
              href={`/admin/users/${submission.submitter.id}`}
              className="text-xs font-mono text-[#A3D995] hover:underline self-start"
            >
              Submitter: {submission.submitter.email}
            </Link>
          )}
        </div>

        {submission.rawText && (
          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="text-[11px] font-mono uppercase text-[#B9BBAF]">Original Text Content</span>
            <p className="text-sm text-[#F1F0E8] whitespace-pre-wrap leading-relaxed">
              {submission.rawText}
            </p>
          </div>
        )}

        {submission.url && (
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1 text-xs">
            <span className="text-[11px] font-mono uppercase text-[#B9BBAF] block">Submitted URL</span>
            <a
              href={submission.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#A3D995] hover:underline inline-flex items-center gap-1 break-all"
            >
              <span>{submission.url}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        )}

        {submission.hasImage && submission.imageAccessUrl && (
          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-3">
            <div className="flex items-center gap-2 text-xs text-[#B9BBAF]">
              <ImageIcon className="w-4 h-4 text-[#A3D995]" />
              <span>Submitted Image (Served via Authenticated Proxy)</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={submission.imageAccessUrl}
              alt={`Submitted media for ${submission.id}`}
              className="max-h-72 rounded-lg border border-[#454D3E] object-contain bg-black/40"
            />
            {submission.imageAnalysis && (
              <div className="text-xs text-[#B9BBAF] space-y-1 pt-2 border-t border-[#454D3E]">
                {submission.imageAnalysis.ocrText && (
                  <p>
                    <strong className="text-[#F1F0E8]">OCR Text:</strong>{" "}
                    {submission.imageAnalysis.ocrText}
                  </p>
                )}
                {submission.imageAnalysis.flags?.length > 0 && (
                  <p>
                    <strong className="text-[#F1F0E8]">Flags:</strong>{" "}
                    {submission.imageAnalysis.flags.join(", ")}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {submission.linkedDuplicate && (
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#F0B873]">Duplicate Match Information</span>
              <AdminStatusBadge value={submission.linkedDuplicate.status} />
            </div>
            <p className="text-[#B9BBAF]">
              Type: {submission.linkedDuplicate.matchType} &middot; Similarity:{" "}
              {Math.round((submission.linkedDuplicate.similarityScore || 0) * 100)}%
            </p>
            {submission.linkedDuplicate.canonicalClaim && (
              <p className="text-[#F1F0E8]">
                Canonical Claim: &ldquo;{submission.linkedDuplicate.canonicalClaim.text}&rdquo;
              </p>
            )}
          </div>
        )}
      </section>

      {/* Extracted Claims & Evidence */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
          Extracted Claims &amp; Grounded Evidence ({submission.claims?.length || 0})
        </h2>

        {(!submission.claims || submission.claims.length === 0) ? (
          <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF]">
            No atomic claims extracted yet for this submission.
          </div>
        ) : (
          submission.claims.map((claim) => (
            <div
              key={claim.id}
              className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#454D3E] pb-3">
                <div className="space-y-1 max-w-3xl">
                  <p className="text-sm font-semibold text-[#F1F0E8]">&ldquo;{claim.text}&rdquo;</p>
                  <p className="text-[11px] font-mono text-[#B9BBAF]">
                    Claim #{claim.id} &middot; Topic: {claim.topic || "General"} &middot; State:{" "}
                    {claim.state || "National"} &middot; Confidence:{" "}
                    {Math.round((claim.aiConfidence || 0) * 100)}%
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AdminStatusBadge value={claim.aiVerdict} />
                  {claim.finalVerdict && <AdminStatusBadge value={claim.finalVerdict} />}
                </div>
              </div>

              {claim.aiReasoning && (
                <p className="text-xs text-[#B9BBAF] leading-relaxed">{claim.aiReasoning}</p>
              )}

              {claim.v2Metadata?.limitations?.length > 0 && (
                <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F0B873]">
                  <strong>Limitations:</strong> {claim.v2Metadata.limitations.join(" | ")}
                </div>
              )}

              <div className="space-y-2">
                <span className="text-[11px] font-mono uppercase text-[#B9BBAF] block">
                  Retrieved Evidence ({claim.evidence?.length || 0})
                </span>
                {(!claim.evidence || claim.evidence.length === 0) ? (
                  <p className="text-xs text-[#B9BBAF]">No evidence records attached.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {claim.evidence.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F1F0E8] truncate">
                            {ev.sourceName}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <AdminStatusBadge value={ev.stance} />
                            <AdminStatusBadge value={ev.retrievalStatus} />
                          </div>
                        </div>
                        {ev.title && <p className="text-[#F1F0E8] line-clamp-1">{ev.title}</p>}
                        {ev.snippet && <p className="text-[#B9BBAF] line-clamp-2">{ev.snippet}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </section>

      {/* Pipeline Runs & Human Review History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2">
            Pipeline Processing History
          </h2>
          {(!submission.pipelineRuns || submission.pipelineRuns.length === 0) ? (
            <p className="text-xs text-[#B9BBAF]">No pipeline stage runs recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {submission.pipelineRuns.map((run) => (
                <li
                  key={run.id}
                  className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono text-[#F1F0E8]">
                      {run.step} (attempt #{run.attempt})
                    </span>
                    {run.error && <p className="text-[11px] text-[#F08C8C]">{run.error}</p>}
                  </div>
                  <AdminStatusBadge value={run.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2">
            Human Review History
          </h2>
          {(!submission.reviewActions || submission.reviewActions.length === 0) ? (
            <p className="text-xs text-[#B9BBAF]">No human reviewer actions recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {submission.reviewActions.map((ra) => (
                <li key={ra.id} className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F1F0E8]">
                      {ra.reviewer?.name || ra.reviewer?.email}
                    </span>
                    <AdminStatusBadge value={ra.action} />
                  </div>
                  {ra.note && <p className="text-[#B9BBAF]">{ra.note}</p>}
                  <span className="text-[11px] font-mono text-[#B9BBAF] block">
                    {new Date(ra.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
