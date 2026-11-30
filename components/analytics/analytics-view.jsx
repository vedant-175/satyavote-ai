"use client";

import React from "react";
import {
  ShieldCheck,
  CheckCircle2,
  Clock,
  Flame,
  Scale,
  Users,
  BrainCircuit,
  ArrowUpRight,
  Info,
  TrendingUp,
} from "lucide-react";
import { VerdictChart } from "./verdict-chart";
import { TopicChart } from "./topic-chart";
import { StateChart } from "./state-chart";
import { useLanguage } from "@/lib/i18n/context";
import Link from "next/link";

export function AnalyticsView({ stats }) {
  const { t } = useLanguage();

  return (
    <div className="space-y-8 text-[#F1F0E8]">
      {/* Header */}
      <div className="border-b border-[#454D3E] pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#252A24] border border-[#454D3E] text-xs font-semibold text-[#A3D995] mb-2">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Public Transparency Dashboard &bull; Live Telemetry</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F0E8]">
            {t.analytics.pageTitle}
          </h1>
          <p className="text-sm text-[#F1F0E8]/90 mt-1 max-w-2xl leading-relaxed">
            {t.analytics.pageSubtitle}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/claims"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <span>{t.nav.publicClaims}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/methodology"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#252A24] hover:bg-[#2D332C] text-[#F1F0E8] border border-[#454D3E] flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <Info className="w-3.5 h-3.5 text-[#B9BBAF]" />
            <span>{t.nav.methodology}</span>
          </Link>
        </div>
      </div>

      {/* Top 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2 hover:border-[#788766] transition-colors shadow-xs">
          <div className="flex items-center justify-between text-[#B9BBAF] text-xs font-medium">
            <span>{t.analytics.verifiedClaims}</span>
            <ShieldCheck className="w-4 h-4 text-[#A3D995]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#F1F0E8]">
            {stats.publishedClaims}
          </div>
          <p className="text-[11px] text-[#B9BBAF]">
            Out of <span className="font-mono text-[#F1F0E8] font-semibold">{stats.totalClaims}</span> atomic claims extracted
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2 hover:border-[#788766] transition-colors shadow-xs">
          <div className="flex items-center justify-between text-[#B9BBAF] text-xs font-medium">
            <span>{t.analytics.aiHumanAgreement}</span>
            <BrainCircuit className="w-4 h-4 text-[#A3D995]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#A3D995]">
            {stats.aiHumanAgreementRate !== null ? `${stats.aiHumanAgreementRate}%` : "Insufficient data"}
          </div>
          <p className="text-[11px] text-[#B9BBAF]">
            <span className="font-mono text-[#A3D995] font-semibold">
              {stats.humanApprovedCount ?? Math.max(0, (stats.totalReviewed || 0) - (stats.overriddenCount || 0))}
            </span>{" "}
            agreed &bull;{" "}
            <span className="font-mono text-[#F0B873] font-semibold">{stats.overriddenCount || 0}</span>{" "}
            reviewer overrides
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2 hover:border-[#788766] transition-colors shadow-xs">
          <div className="flex items-center justify-between text-[#B9BBAF] text-xs font-medium">
            <span>{t.analytics.avgReviewTime}</span>
            <Clock className="w-4 h-4 text-[#C4A3F7]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#F1F0E8]">
            {stats.avgReviewTimeMinutes !== null ? `~${stats.avgReviewTimeMinutes}m` : "Insufficient data"}
          </div>
          <p className="text-[11px] text-[#B9BBAF]">
            Pipeline failures: <span className="font-mono text-[#F1F0E8]">{stats.pipelineFailures ?? 0}</span> &bull; Unretrieved leads: <span className="font-mono text-[#F1F0E8]">{stats.evidenceRetrievalFailures ?? 0}</span>
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2 hover:border-[#788766] transition-colors shadow-xs">
          <div className="flex items-center justify-between text-[#B9BBAF] text-xs font-medium">
            <span>{t.analytics.viralIncidents}</span>
            <Flame className="w-4 h-4 text-[#F08C8C]" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-mono text-[#F08C8C]">
            {stats.viralIncidents}
          </div>
          <p className="text-[11px] text-[#B9BBAF]">
            Spikes with &ge; 3 repeat submissions
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-3">
            <h2 className="text-sm font-semibold text-[#F1F0E8] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#A3D995]" />
              <span>{t.analytics.verdictDistributionTitle}</span>
            </h2>
            <span className="text-[11px] font-mono text-[#B9BBAF]">
              {stats.publishedClaims} verified
            </span>
          </div>
          <VerdictChart data={stats.verdictDistribution} />
        </div>

        <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-3">
            <h2 className="text-sm font-semibold text-[#F1F0E8] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#A3D995]" />
              <span>{t.analytics.trendingTopicsTitle}</span>
            </h2>
            <span className="text-[11px] font-mono text-[#B9BBAF]">
              Top Election Subjects
            </span>
          </div>
          <TopicChart data={stats.trendingTopics} />
        </div>

        <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-3">
            <h2 className="text-sm font-semibold text-[#F1F0E8] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#A3D995]" />
              <span>{t.analytics.geographicBreakdownTitle}</span>
            </h2>
            <span className="text-[11px] font-mono text-[#B9BBAF]">
              Jurisdiction Spread
            </span>
          </div>
          <StateChart data={stats.claimsByState} />
        </div>

        <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-5 flex flex-col justify-between shadow-xs">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#454D3E] pb-3">
              <h2 className="text-sm font-semibold text-[#F1F0E8] flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-[#A3D995]" />
                <span>{t.analytics.agreementInsightsTitle}</span>
              </h2>
              <span className="text-xs font-mono font-bold text-[#A3D995]">
                {stats.aiHumanAgreementRate !== null ? `${stats.aiHumanAgreementRate}% Concordance` : "Insufficient data"}
              </span>
            </div>

            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              In accordance with our <strong>Mandatory Human-in-the-Loop (HITL)</strong> governance model, AI does not publish claims autonomously. When AI evidence grounding concurs with accredited human fact-checkers, claims receive 1-click authorization. When evidence is ambiguous or context is missed, human reviewers override the verdict with documented justification notes.
            </p>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#F1F0E8]">Concordant AI Predictions</span>
                <span className="font-mono text-[#A3D995] font-bold">
                  {stats.totalReviewed - stats.overriddenCount} ({stats.aiHumanAgreementRate !== null ? `${stats.aiHumanAgreementRate}%` : "—"})
                </span>
              </div>
              <div className="w-full bg-[#1C211C] rounded-full h-2 overflow-hidden border border-[#454D3E]">
                <div
                  className="bg-[#788766] h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, stats.aiHumanAgreementRate ?? 0)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-[#F1F0E8]">Reviewer Overrides (Reasoned Corrections)</span>
                <span className="font-mono text-[#F0B873] font-bold">
                  {stats.overriddenCount} ({stats.totalReviewed > 0 && stats.aiHumanAgreementRate !== null ? `${(100 - stats.aiHumanAgreementRate).toFixed(1)}%` : "—"})
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-2 text-xs">
            <div className="flex items-center gap-2 text-[#F1F0E8] font-semibold">
              <Users className="w-4 h-4 text-[#A3D995]" />
              <span>Editorial Governance Team</span>
            </div>
            <p className="text-[#B9BBAF] text-[11px] leading-relaxed">
              Currently maintained by accredited fact-checkers adhering to the Election Commission of India (ECI) public verification guidelines.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
