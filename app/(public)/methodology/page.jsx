"use client";

import { useLanguage } from "@/lib/i18n/context";

export default function MethodologyPage() {
  const { t } = useLanguage();

  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 w-full space-y-8 text-[#F1F0E8]">
      {/* Header */}
      <header className="text-center space-y-2.5 pb-6 border-b border-[#454D3E]">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
          Verification Standards &amp; Ethics
        </p>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
          {t.methodology.pageTitle}
        </h1>
        <p className="text-sm sm:text-base text-[#F1F0E8]/90 leading-relaxed max-w-2xl mx-auto">
          {t.methodology.pageSubtitle}
        </p>
      </header>

      {/* Main Editorial Standards Document */}
      <article className="bg-[#252A24] border border-[#454D3E] rounded-lg px-6 sm:px-10 py-8 sm:py-10 space-y-9">
        {/* Statutory Disclaimer Callout */}
        <section className="border-l-4 border-[#9C713D] bg-[#332515]/50 pl-5 pr-4 py-4 rounded-r-md space-y-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F0B873]">
            {t.methodology.disclaimerTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#F1F0E8]/90 leading-relaxed">
            {t.methodology.disclaimerContent}
          </p>
        </section>

        {/* Core Ethics Statement */}
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-[#F1F0E8]">
            {t.methodology.ethicsNoteTitle}
          </h2>
          <p className="text-sm text-[#B9BBAF] leading-relaxed">
            {t.methodology.ethicsNoteContent}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#454D3E]">
            <div className="space-y-1 pt-2">
              <h3 className="text-xs font-semibold text-[#A3D995]">Zero Political Bias</h3>
              <p className="text-xs text-[#B9BBAF] leading-relaxed">
                Identical criteria applied across all parties, candidates, and electoral alliances.
              </p>
            </div>
            <div className="space-y-1 pt-2">
              <h3 className="text-xs font-semibold text-[#A3D995]">Strict Evidence Citation</h3>
              <p className="text-xs text-[#B9BBAF] leading-relaxed">
                Every verdict requires explicit citations of verifiable URLs and primary gazettes.
              </p>
            </div>
            <div className="space-y-1 pt-2">
              <h3 className="text-xs font-semibold text-[#C4A3F7]">Transparent Audit Trail</h3>
              <p className="text-xs text-[#B9BBAF] leading-relaxed">
                All AI suggestions, human overrides, and reviewer actions are logged immutably.
              </p>
            </div>
          </div>
        </section>

        <hr className="border-[#454D3E]" />

        {/* 1. Mandatory HITL Architecture */}
        <section className="space-y-2.5">
          <h2 className="text-lg sm:text-xl font-bold text-[#F1F0E8]">
            1. Mandatory Human-in-the-Loop (HITL) Architecture
          </h2>
          <p className="text-sm text-[#B9BBAF] leading-relaxed">
            Artificial intelligence models do not possess editorial autonomy in SatyaVote AI. Every AI-evaluated submission enters a provisional <code className="text-[#F0B873] font-mono text-xs bg-[#1C211C] px-1.5 py-0.5 rounded border border-[#454D3E]">AI_SUGGESTED</code> state and remains hidden from the public ledger until an accredited fact-checker reviews the evidence and issues an explicit <strong className="text-[#F1F0E8]">Approve</strong> or reasoned <strong className="text-[#F0B873]">Override</strong>.
          </p>
        </section>

        <hr className="border-[#454D3E]" />

        {/* 2. Strict 4-Tier Verdict Taxonomy */}
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-[#F1F0E8]">
            2. Verdict Taxonomy
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="border-l-2 border-[#5E8254] pl-4 space-y-1">
              <h3 className="text-sm font-semibold text-[#A3D995]">True (Supported)</h3>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
                Confirmed directly by official ECI circulars, statutory election manuals, or corroborated across multiple accredited news organizations.
              </p>
            </div>
            <div className="border-l-2 border-[#994B4B] pl-4 space-y-1">
              <h3 className="text-sm font-semibold text-[#F08C8C]">False (Contradicted)</h3>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
                Directly refuted by official ECI notices, state Chief Electoral Officer clarifications, or PIB Fact Check rebuttals.
              </p>
            </div>
            <div className="border-l-2 border-[#9C713D] pl-4 space-y-1">
              <h3 className="text-sm font-semibold text-[#F0B873]">Misleading</h3>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
                Contains factual footage or dates cropped out of context, recycled older elections, or manipulated framing designed to mislead voters.
              </p>
            </div>
            <div className="border-l-2 border-[#5C6654] pl-4 space-y-1">
              <h3 className="text-sm font-semibold text-[#B9BBAF]">Unverified</h3>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
                Insufficient authoritative evidence available. By policy, the platform marks unclear claims unverified rather than speculating.
              </p>
            </div>
          </div>
        </section>

        <hr className="border-[#454D3E]" />

        {/* 3. Indian Electoral Source Credibility Hierarchy */}
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-[#F1F0E8]">
            3. Source Credibility Hierarchy
          </h2>
          <ol className="divide-y divide-[#454D3E] text-xs sm:text-sm">
            <li className="py-3 flex flex-col sm:flex-row sm:items-baseline gap-2">
              <span className="font-mono text-xs text-[#A3D995] font-semibold sm:w-44 shrink-0">
                Tier 1 &middot; Official
              </span>
              <p className="text-[#B9BBAF] leading-relaxed">
                <strong className="text-[#F1F0E8]">Election Commission of India (eci.gov.in) &amp; State CEOs:</strong> Voter roll rules, candidate affidavit portals, Returning Officer handbooks, and Model Code of Conduct orders.
              </p>
            </li>
            <li className="py-3 flex flex-col sm:flex-row sm:items-baseline gap-2">
              <span className="font-mono text-xs text-[#A3D995] font-semibold sm:w-44 shrink-0">
                Tier 1 &middot; Fact-Check
              </span>
              <p className="text-[#B9BBAF] leading-relaxed">
                <strong className="text-[#F1F0E8]">PIB Fact Check (pib.gov.in) &amp; IFCN Signatories:</strong> Official rebuttals and accredited independent fact-checking reports.
              </p>
            </li>
            <li className="py-3 flex flex-col sm:flex-row sm:items-baseline gap-2">
              <span className="font-mono text-xs text-[#C4A3F7] font-semibold sm:w-44 shrink-0">
                Tier 2 &middot; Wire &amp; News
              </span>
              <p className="text-[#B9BBAF] leading-relaxed">
                <strong className="text-[#F1F0E8]">National News Outlets &amp; Wire Services (PTI, ANI):</strong> On-ground reporting, election press briefings, and counting room updates.
              </p>
            </li>
          </ol>
        </section>

        <hr className="border-[#454D3E]" />

        {/* 4. English-Only Processing & Community Support Limits */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-2.5">
            <h2 className="text-base sm:text-lg font-bold text-[#F1F0E8]">
              4. English-Only Claim Verification &amp; Community Support
            </h2>
            <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
              SatyaVote AI processes election claims strictly in English to maintain deterministic proposition comparison without cross-language translation drift. Users may also +1 support existing claims to signal review priority—community support is <strong>not</strong> evidence of truth and never influences verdicts.
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-base sm:text-lg font-bold text-[#F08C8C]">
              5. Stated Technical Limitations
            </h2>
            <ul className="text-xs sm:text-sm text-[#B9BBAF] space-y-2 list-disc list-inside leading-relaxed">
              <li>Satire or colloquialisms require human cultural review.</li>
              <li>Claims lacking evidence default strictly to Unverified.</li>
              <li>Opinions and political predictions are excluded as non-checkable.</li>
              <li>EXIF GPS and personal voter identifiers are stripped from uploads.</li>
            </ul>
          </div>
        </section>
      </article>
    </div>
  );
}
