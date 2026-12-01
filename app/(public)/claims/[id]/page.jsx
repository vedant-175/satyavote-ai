import { prisma } from "@/lib/db/prisma";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ShieldCheck,
  ExternalLink,
  ArrowLeft,
  Calendar,
  Flame,
  UserCheck,
} from "lucide-react";
import { CommunitySupportButton } from "@/components/claims/CommunitySupportButton";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const claim = await prisma.claim.findUnique({
    where: { id },
    select: { text: true, finalVerdict: true },
  });

  if (!claim || !claim.finalVerdict) {
    return { title: "Claim Verification Report — SatyaVote AI" };
  }

  return {
    title: `[${claim.finalVerdict}] ${claim.text.slice(0, 60)}... — SatyaVote AI`,
    description: `Official election fact-check verification: ${claim.text}`,
  };
}

export default async function ShareableClaimPage({ params }) {
  const { id } = await params;

  const claim = await prisma.claim.findUnique({
    where: { id },
    include: {
      evidence: {
        orderBy: { createdAt: "asc" },
      },
      reviewedBy: {
        select: { name: true, role: true },
      },
      submission: {
        select: { type: true, url: true, createdAt: true },
      },
      _count: {
        select: { supports: true },
      },
    },
  });

  if (!claim || !claim.finalVerdict || !claim.publishedAt) {
    notFound();
  }

  const getVerdictStyle = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "bg-[#1E2E1C] text-[#A3D995] border-[#375231]";
      case "CONTRADICTED":
        return "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]";
      case "MISLEADING":
        return "bg-[#332515] text-[#F0B873] border-[#5E4425]";
      case "NOT_CHECKABLE":
        return "bg-[#2D2438] text-[#C4A3F7] border-[#4E3866]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  const getStanceStyle = (stance) => {
    switch (stance) {
      case "SUPPORTS":
        return "bg-[#1E2E1C] text-[#A3D995] border-[#375231]";
      case "CONTRADICTS":
        return "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]";
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 text-[#F1F0E8]">
      {/* Top back navigation */}
      <div className="flex items-center justify-between border-b border-[#454D3E] pb-4">
        <Link
          href="/claims"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Claims Database</span>
        </Link>
        <span className="text-xs font-mono text-[#B9BBAF]">
          Permalink ID: #{claim.id.slice(0, 8)}
        </span>
      </div>

      {/* Main Claim Card */}
      <div className="p-6 sm:p-8 rounded-2xl bg-[#252A24] border border-[#454D3E] space-y-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#454D3E] pb-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-3 py-1 rounded-lg text-sm font-mono font-bold border uppercase tracking-wide shadow-xs ${getVerdictStyle(
                claim.finalVerdict
              )}`}
            >
              OFFICIAL VERDICT: {claim.finalVerdict}
            </span>

            {claim.repeatCount > 1 && (
              <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-[#331C1C] text-[#F08C8C] border border-[#5E2B2B] flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#F08C8C]" />
                <span>Viral Claim ({claim.repeatCount}x Recirculated)</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-[#B9BBAF]">
            <Calendar className="w-3.5 h-3.5 text-[#B9BBAF]" />
            <span>Certified on {new Date(claim.publishedAt).toLocaleDateString()}</span>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-[#B9BBAF] font-mono">
              Verified Statement
            </span>
            {claim.language !== "en" && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#A3D995] border border-[#454D3E] flex items-center gap-1">
                <span>Source Language: {claim.language.toUpperCase()}</span>
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-[#F1F0E8] leading-snug">
            "{claim.text}"
          </h1>

          {claim.originalText && claim.originalText !== claim.text && (
            <div className="p-3.5 rounded-xl bg-[#1C211C] border border-[#454D3E] space-y-1">
              <span className="text-[10px] uppercase font-mono font-bold text-[#F0B873] block tracking-wide">
                Original Submitted Text ({claim.language.toUpperCase()} Preserved)
              </span>
              <p className="text-sm font-medium text-[#F1F0E8] italic">
                "{claim.originalText}"
              </p>
            </div>
          )}
        </div>

        {claim.finalNote && (
          <div className="p-4 rounded-xl bg-[#1E2E1C] border border-[#375231] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A3D995]">
              <UserCheck className="w-4 h-4 text-[#A3D995]" />
              <span>Human Fact-Checker Determination ({claim.reviewedBy?.name || "Election Review Desk"}):</span>
            </div>
            <p className="text-xs text-[#E0EBE0] leading-relaxed">
              {claim.finalNote}
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-xs">
          <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[10px] text-[#B9BBAF] uppercase block font-mono">Category</span>
            <span className="font-semibold text-[#F1F0E8]">{claim.topic || "General"}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[10px] text-[#B9BBAF] uppercase block font-mono">Jurisdiction</span>
            <span className="font-semibold text-[#F1F0E8]">{claim.state || "National"}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[10px] text-[#B9BBAF] uppercase block font-mono">Language</span>
            <span className="font-mono text-[#F1F0E8] uppercase">{claim.language}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[10px] text-[#B9BBAF] uppercase block font-mono">Verified Evidence</span>
            <span className="font-semibold text-[#F1F0E8]">{claim.evidence.length} Citations</span>
          </div>
        </div>

        <CommunitySupportButton
          claimId={claim.id}
          initialSupportCount={claim._count?.supports || 0}
        />
      </div>

      {/* Primary Evidence Section */}
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#F1F0E8] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#A3D995]" />
            <span>Primary Statutory & Authoritative Evidence ({claim.evidence.length})</span>
          </h2>
          <p className="text-xs text-[#B9BBAF] mt-1">
            Official instructions, fact-check clarifications, and press releases supporting this verdict determination.
          </p>
        </div>

        <div className="space-y-3">
          {claim.evidence.map((ev) => (
            <div
              key={ev.id}
              className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-all space-y-2.5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#F1F0E8]">{ev.sourceName}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#B9BBAF] border border-[#454D3E]">
                    {ev.kind}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold border ${getStanceStyle(
                    ev.stance
                  )}`}
                >
                  STANCE: {ev.stance}
                </span>
              </div>

              {ev.title && (
                <h3 className="text-xs font-semibold text-[#F1F0E8]">{ev.title}</h3>
              )}

              {ev.snippet && (
                <p className="text-xs text-[#B9BBAF] leading-relaxed bg-[#1C211C] p-3 rounded-lg border border-[#454D3E]">
                  {ev.snippet}
                </p>
              )}

              {ev.url && (
                <div className="pt-1">
                  <a
                    href={ev.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#A3D995] hover:underline inline-flex items-center gap-1.5 font-medium"
                  >
                    <span>View Primary Source Document</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
