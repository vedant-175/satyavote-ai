"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { VerdictChart } from "./verdict-chart";
import { TopicChart } from "./topic-chart";
import { StateChart } from "./state-chart";

export function AnalyticsView({ stats }) {
  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto space-y-8 text-[#F1F0E8]">
      {/* Page Introduction */}
      <header className="text-center space-y-2.5 pb-6 border-b border-[#454D3E]">
        <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
          Public Fact-Check Summary
        </p>
        <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
          Analytics &amp; Trends
        </h1>
        <p className="text-sm sm:text-base text-[#F1F0E8]/90 max-w-2xl mx-auto leading-relaxed">
          An overview of published election fact-checks, their final human-reviewed verdicts, and the topics and regions covered.
        </p>
        <div className="pt-1">
          <Link
            href="/claims"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A3D995] hover:text-white transition-colors duration-200"
          >
            <span>Browse all published claims</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* 1. Four Meaningful Key Metrics */}
      <section aria-label="Key platform metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 sm:p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] hover:bg-[#2A3029] transition-all duration-200 space-y-1.5">
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Published Claims
          </span>
          <div className="text-3xl font-bold font-mono text-[#F1F0E8]">
            {stats.publishedClaims}
          </div>
          <p className="text-xs text-[#B9BBAF]">
            Completed human review and published
          </p>
        </div>

        <div className="p-5 sm:p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] hover:bg-[#2A3029] transition-all duration-200 space-y-1.5">
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Verified as True
          </span>
          <div className="text-3xl font-bold font-mono text-[#A3D995]">
            {stats.verifiedTrue}
          </div>
          <p className="text-xs text-[#B9BBAF]">
            Published claims confirmed true
          </p>
        </div>

        <div className="p-5 sm:p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] hover:bg-[#2A3029] transition-all duration-200 space-y-1.5">
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Misleading / False Claims
          </span>
          <div className="text-3xl font-bold font-mono text-[#F08C8C]">
            {stats.misleadingOrFalse}
          </div>
          <p className="text-xs text-[#B9BBAF]">
            Found misleading or factually false
          </p>
        </div>

        <div className="p-5 sm:p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] hover:bg-[#2A3029] transition-all duration-200 space-y-1.5">
          <span className="text-xs font-medium text-[#B9BBAF] block">
            Pending Reviews
          </span>
          <div className="text-3xl font-bold font-mono text-[#F0B873]">
            {stats.pendingReviews}
          </div>
          <p className="text-xs text-[#B9BBAF]">
            Submissions awaiting final decision
          </p>
        </div>
      </section>

      {/* 2. Simplified Charts */}
      <section aria-label="Claims breakdown charts" className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart A: Published Verdict Distribution */}
          <div className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-colors duration-200 space-y-4">
            <div className="border-b border-[#454D3E] pb-3 space-y-0.5">
              <h2 className="text-base font-semibold text-[#F1F0E8]">
                Published Verdict Distribution
              </h2>
              <p className="text-xs text-[#B9BBAF]">
                Final verdicts assigned across {stats.publishedClaims} published claim(s)
                {stats.aiHumanAgreementRate !== null ? ` • AI-Human Concordance: ${stats.aiHumanAgreementRate}%` : ""}
              </p>
            </div>
            <VerdictChart data={stats.verdictDistribution} />
          </div>

          {/* Chart B: Claims by Category */}
          <div className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-colors duration-200 space-y-4">
            <div className="border-b border-[#454D3E] pb-3 space-y-0.5">
              <h2 className="text-base font-semibold text-[#F1F0E8]">
                Claims by Category
              </h2>
              <p className="text-xs text-[#B9BBAF]">
                Topics represented among published fact-checks
              </p>
            </div>
            <TopicChart data={stats.claimsByCategory} />
          </div>
        </div>

        {/* Chart C: Claims by Jurisdiction */}
        <div className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-colors duration-200 space-y-4">
          <div className="border-b border-[#454D3E] pb-3 space-y-0.5">
            <h2 className="text-base font-semibold text-[#F1F0E8]">
              Claims by Jurisdiction
            </h2>
            <p className="text-xs text-[#B9BBAF]">
              Distribution across national and state election jurisdictions
            </p>
          </div>
          <StateChart data={stats.claimsByJurisdiction} />
        </div>
      </section>

      {/* 4. Understanding These Statistics */}
      <section
        aria-labelledby="understanding-stats-heading"
        className="p-6 sm:p-7 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-3"
      >
        <h2 id="understanding-stats-heading" className="text-base font-semibold text-[#F1F0E8]">
          Understanding These Statistics
        </h2>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-sm text-[#B9BBAF] leading-relaxed list-disc list-inside">
          <li>All statistics reflect real claim and submission records stored in the platform.</li>
          <li>Only published claims are included in the final verdict breakdown and charts.</li>
          <li>Pending submissions still under review are counted separately under Pending Reviews.</li>
          <li>Every final verdict represents a decision approved by a human fact-check reviewer.</li>
        </ul>
      </section>
    </div>
  );
}
