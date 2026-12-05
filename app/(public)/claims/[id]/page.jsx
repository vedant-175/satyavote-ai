import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import { CommunitySupportButton } from "@/components/claims/CommunitySupportButton";

const getPublishedClaim = cache(async (id, userId = null) => {
  const [claim, evidence, supportCount, userSupportRow] = await Promise.all([
    prisma.claim.findUnique({
      where: { id },
      select: {
        id: true,
        text: true,
        originalText: true,
        language: true,
        aiVerdict: true,
        aiConfidence: true,
        aiReasoning: true,
        finalVerdict: true,
        finalNote: true,
        publishedAt: true,
        topic: true,
        state: true,
        repeatCount: true,
        reviewedBy: {
          select: { name: true, role: true },
        },
        submission: {
          select: { type: true, url: true, createdAt: true },
        },
      },
    }),
    prisma.evidence.findMany({
      where: { claimId: id },
      select: {
        id: true,
        kind: true,
        sourceName: true,
        title: true,
        snippet: true,
        url: true,
        stance: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.claimSupport.count({ where: { claimId: id } }),
    userId
      ? prisma.claimSupport.findUnique({
          where: { userId_claimId: { userId, claimId: id } },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (!claim) return null;
  return {
    ...claim,
    evidence,
    _count: { supports: supportCount },
    ...(userId ? { supports: userSupportRow ? [{ id: userSupportRow.id }] : [] } : {}),
  };
});

function getVerdictLabel(verdict) {
  switch (verdict) {
    case "SUPPORTED":
      return "True";
    case "CONTRADICTED":
      return "False";
    case "MISLEADING":
      return "Misleading";
    case "UNVERIFIED":
      return "Unverified";
    case "NOT_CHECKABLE":
      return "Not Checkable";
    default:
      return verdict || "Unverified";
  }
}

function getVerdictEditorialStyles(verdict) {
  switch (verdict) {
    case "SUPPORTED":
      return {
        textColor: "text-[#A3D995]",
        accentBorder: "border-[#5E8254]",
        subtleBg: "bg-[#1E2E1C]/60",
        dotColor: "bg-[#A3D995]",
      };
    case "CONTRADICTED":
      return {
        textColor: "text-[#F08C8C]",
        accentBorder: "border-[#994B4B]",
        subtleBg: "bg-[#331C1C]/50",
        dotColor: "bg-[#F08C8C]",
      };
    case "MISLEADING":
      return {
        textColor: "text-[#F0B873]",
        accentBorder: "border-[#9C713D]",
        subtleBg: "bg-[#332515]/50",
        dotColor: "bg-[#F0B873]",
      };
    case "NOT_CHECKABLE":
      return {
        textColor: "text-[#C4A3F7]",
        accentBorder: "border-[#6F5594]",
        subtleBg: "bg-[#2A2234]/50",
        dotColor: "bg-[#C4A3F7]",
      };
    case "UNVERIFIED":
    default:
      return {
        textColor: "text-[#B9BBAF]",
        accentBorder: "border-[#5C6654]",
        subtleBg: "bg-[#1C211C]/70",
        dotColor: "bg-[#B9BBAF]",
      };
  }
}

function getLanguageName(code) {
  switch ((code || "").toLowerCase()) {
    case "en":
    case "":
      return "English";
    default:
      return `${code.toUpperCase()} (English-Normalized)`;
  }
}

function getRoleLabel(role) {
  switch (role) {
    case "REVIEWER":
      return "Fact-Check Reviewer";
    default:
      return role || "Fact-Check Team";
  }
}

function getEvidenceKindLabel(kind) {
  switch (kind) {
    case "OFFICIAL":
      return "Official Record";
    case "FACT_CHECK":
      return "Fact-check";
    case "WEB":
      return "Web Source";
    case "IMAGE":
      return "Image Evidence";
    default:
      return kind || null;
  }
}

function getEvidenceStanceInfo(stance) {
  switch (stance) {
    case "SUPPORTS":
      return {
        label: "Supports claim",
        color: "text-[#A3D995]",
      };
    case "CONTRADICTS":
      return {
        label: "Contradicts claim",
        color: "text-[#F08C8C]",
      };
    case "NEUTRAL":
      return {
        label: "Contextual reference",
        color: "text-[#B9BBAF]",
      };
    default:
      return null;
  }
}

function formatDate(dateVal) {
  if (!dateVal) return "";
  try {
    return new Date(dateVal).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const claim = await getPublishedClaim(id);

  if (!claim || !claim.finalVerdict) {
    return { title: "Claim Verification Report — SatyaVote AI" };
  }

  return {
    title: `[${getVerdictLabel(claim.finalVerdict)}] ${claim.text.slice(0, 60)} — SatyaVote AI`,
    description: `Fact-checking report: ${claim.text}`,
  };
}

export default async function ShareableClaimPage({ params }) {
  const [{ id }, jwtUser] = await Promise.all([params, peekJwtSession()]);
  const [claim, user] = await Promise.all([
    getPublishedClaim(id, jwtUser?.id || null),
    jwtUser ? getCurrentUser() : Promise.resolve(null),
  ]);

  if (!claim || !claim.finalVerdict || !claim.publishedAt) {
    notFound();
  }

  let userSupported = false;
  if (user) {
    if (jwtUser?.id === user.id && Array.isArray(claim.supports)) {
      userSupported = claim.supports.length > 0;
    } else {
      const userSupportRow = await prisma.claimSupport.findUnique({
        where: { userId_claimId: { userId: user.id, claimId: id } },
        select: { id: true },
      });
      userSupported = Boolean(userSupportRow);
    }
  }

  const finalVerdictLabel = getVerdictLabel(claim.finalVerdict);
  const verdictStyles = getVerdictEditorialStyles(claim.finalVerdict);
  const publishedDateFormatted = formatDate(claim.publishedAt);
  const hasDistinctOriginalText = Boolean(
    claim.originalText && claim.originalText.trim() !== claim.text.trim()
  );
  const hasMeaningfulAiAssessment = Boolean(
    claim.aiReasoning && claim.aiReasoning.trim().length > 0
  );
  const evidenceList = claim.evidence || [];

  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 w-full text-[#F1F0E8]">
      {/* Minimal Top Breadcrumb Navigation */}
      <nav
        aria-label="Claim navigation"
        className="flex flex-wrap items-center justify-between gap-2 pb-4 text-xs sm:text-sm"
      >
        <Link
          href="/claims"
          className="inline-flex items-center gap-1.5 font-semibold text-[#F1F0E8] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Public Claims</span>
        </Link>
        <span className="text-xs font-mono text-[#F1F0E8]/80">
          Report #{claim.id.slice(0, 8)}
        </span>
      </nav>

      {/* Editorial Article Container */}
      <article className="bg-[#252A24] border border-[#454D3E] rounded-lg px-6 sm:px-10 lg:px-12 py-8 sm:py-10 space-y-9">
        {/* 1. Claim Verdict Section */}
        <header className={`border-l-4 ${verdictStyles.accentBorder} ${verdictStyles.subtleBg} pl-5 pr-4 py-4 rounded-r-md space-y-2`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B9BBAF]">
            Fact-Check Verdict
          </p>
          <div className="flex items-center gap-3">
            <span className={`w-3 h-3 rounded-full shrink-0 ${verdictStyles.dotColor}`} aria-hidden="true" />
            <h1 className={`text-3xl sm:text-4xl font-serif font-bold tracking-tight ${verdictStyles.textColor}`}>
              {finalVerdictLabel}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-[#B9BBAF]">
            {publishedDateFormatted && (
              <time dateTime={new Date(claim.publishedAt).toISOString()}>
                Published on {publishedDateFormatted}
              </time>
            )}
            <span className="text-[#454D3E]" aria-hidden="true">&bull;</span>
            <span className="font-mono">Permalink ID: #{claim.id.slice(0, 8)}</span>
          </div>
        </header>

        {/* 2. Claim Information Section ("What was claimed?") */}
        <section aria-labelledby="claim-heading" className="space-y-4">
          <h2
            id="claim-heading"
            className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B9BBAF]"
          >
            What was claimed?
          </h2>

          <blockquote className="text-xl sm:text-2xl lg:text-[26px] font-serif font-semibold text-[#F1F0E8] leading-[1.4] break-words">
            &ldquo;{claim.text}&rdquo;
          </blockquote>

          {hasDistinctOriginalText && (
            <div className="mt-4 border-l-2 border-[#788766] bg-[#1C211C]/60 pl-4 pr-4 py-3 rounded-r-md space-y-1.5">
              <p className="text-xs font-medium text-[#B9BBAF]">
                Original submitted text ({getLanguageName(claim.language)})
              </p>
              <p className="text-sm sm:text-base text-[#F1F0E8]/95 leading-[1.75] break-words">
                &ldquo;{claim.originalText}&rdquo;
              </p>
            </div>
          )}
        </section>

        <hr className="border-[#454D3E]" />

        {/* 3. Fact-Checker's Conclusion (+ AI Preliminary Assessment) */}
        <section aria-labelledby="conclusion-heading" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
            <h2
              id="conclusion-heading"
              className="text-lg sm:text-xl font-bold text-[#F1F0E8] tracking-tight"
            >
              Fact-checker&apos;s conclusion
            </h2>
            <p className="text-xs text-[#A3D995]">
              {claim.reviewedBy?.name
                ? `${claim.reviewedBy.name} · ${getRoleLabel(claim.reviewedBy.role)}`
                : "Election Fact-Checking Team · Human Reviewer"}
            </p>
          </div>

          <div className="bg-[#1E2E1C]/45 border-l-3 border-[#788766] pl-5 pr-5 py-4 rounded-r-md space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#A3D995]">
              Human decision: {finalVerdictLabel}
            </p>
            <p className="text-sm sm:text-base text-[#F1F0E8] leading-[1.75] whitespace-pre-wrap break-words">
              {claim.finalNote?.trim()
                ? claim.finalNote
                : "Reviewed and adjudicated by the fact-checking desk."}
            </p>
          </div>

          <CommunitySupportButton
            claimId={claim.id}
            initialSupportCount={claim._count?.supports || 0}
            initialUserSupported={userSupported}
            initialAuthenticated={Boolean(user)}
          />

          {hasMeaningfulAiAssessment && (
            <div className="pt-2 pl-4 border-l-2 border-[#454D3E] space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#B9BBAF]">
                  AI preliminary assessment
                </h3>
                <span className="text-xs text-[#B9BBAF]">
                  Automated suggestion (not final decision):{" "}
                  <strong className="text-[#F1F0E8] font-medium">
                    {getVerdictLabel(claim.aiVerdict)}
                  </strong>
                  {typeof claim.aiConfidence === "number" && claim.aiConfidence > 0 && (
                    <span className="font-mono ml-1.5">
                      ({Math.round(claim.aiConfidence * 100)}% confidence)
                    </span>
                  )}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed break-words">
                {claim.aiReasoning}
              </p>
            </div>
          )}
        </section>

        <hr className="border-[#454D3E]" />

        {/* 4. Supporting Evidence List */}
        <section aria-labelledby="evidence-heading" className="space-y-4">
          <div className="space-y-1">
            <h2
              id="evidence-heading"
              className="text-lg sm:text-xl font-bold text-[#F1F0E8] tracking-tight"
            >
              Supporting evidence
            </h2>
            <p className="text-xs text-[#B9BBAF]">
              Primary sources and reference records examined during review.
            </p>
          </div>

          {evidenceList.length === 0 ? (
            <p className="text-sm text-[#B9BBAF] py-2">
              No supporting evidence sources are attached to this claim record.
            </p>
          ) : (
            <ol className="divide-y divide-[#454D3E]">
              {evidenceList.map((ev, index) => {
                const kindLabel = getEvidenceKindLabel(ev.kind);
                const stanceInfo = getEvidenceStanceInfo(ev.stance);
                const hasValidUrl =
                  ev.url &&
                  (ev.url.startsWith("http://") || ev.url.startsWith("https://"));

                return (
                  <li key={ev.id} className="py-5 first:pt-2 last:pb-1 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <span className="text-xs font-mono text-[#888E80]">
                          {String(index + 1).padStart(2, "0")}.
                        </span>
                        <h3 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
                          {ev.sourceName}
                        </h3>
                        {kindLabel && (
                          <span className="text-xs text-[#B9BBAF]">
                            &middot; {kindLabel}
                          </span>
                        )}
                      </div>

                      {stanceInfo && (
                        <span className={`text-xs font-medium ${stanceInfo.color}`}>
                          {stanceInfo.label}
                        </span>
                      )}
                    </div>

                    {ev.title && (
                      <p className="text-xs sm:text-sm font-medium text-[#F1F0E8]/90 pl-6">
                        {ev.title}
                      </p>
                    )}

                    {ev.snippet && (
                      <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed pl-6 break-words">
                        {ev.snippet}
                      </p>
                    )}

                    {hasValidUrl && (
                      <div className="pl-6 pt-0.5">
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#A3D995] hover:underline inline-flex items-center gap-1.5 font-medium break-all"
                        >
                          <span>{ev.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* 5. Compact Relevant Metadata Footer Row */}
        <footer className="border-t border-[#454D3E] pt-5">
          <dl className="flex flex-wrap items-baseline gap-x-8 gap-y-3 text-xs">
            {claim.topic && (
              <div>
                <dt className="text-[#888E80] inline mr-1.5">Category:</dt>
                <dd className="text-[#F1F0E8] font-medium inline">{claim.topic}</dd>
              </div>
            )}
            {claim.state && (
              <div>
                <dt className="text-[#888E80] inline mr-1.5">Jurisdiction:</dt>
                <dd className="text-[#F1F0E8] font-medium inline">{claim.state}</dd>
              </div>
            )}
            {claim.language && (
              <div>
                <dt className="text-[#888E80] inline mr-1.5">Language:</dt>
                <dd className="text-[#F1F0E8] font-medium inline">{getLanguageName(claim.language)}</dd>
              </div>
            )}
            <div>
              <dt className="text-[#888E80] inline mr-1.5">Evidence sources:</dt>
              <dd className="text-[#F1F0E8] font-medium inline">{evidenceList.length}</dd>
            </div>
          </dl>
        </footer>
      </article>
    </div>
  );
}
