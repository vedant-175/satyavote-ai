"use client";

import {
  BookOpen,
  AlertTriangle,
  Scale,
  CheckCircle2,
  FileText,
  Globe2,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";

export default function MethodologyPage() {
  const { t } = useLanguage();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 text-[#F1F0E8]">
      {/* Header */}
      <div className="space-y-3 border-b border-[#454D3E] pb-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#252A24] border border-[#454D3E] text-xs font-semibold text-[#A3D995]">
          <BookOpen className="w-3.5 h-3.5" />
          <span>System Transparency, Ethics & Limitations</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F1F0E8]">
          {t.methodology.pageTitle}
        </h1>
        <p className="text-sm sm:text-base text-[#F1F0E8]/90 leading-relaxed max-w-3xl">
          {t.methodology.pageSubtitle}
        </p>
      </div>

      {/* Statutory Disclaimer Box */}
      <div className="p-6 rounded-xl bg-[#332515] border border-[#5E4425] space-y-2 shadow-xs">
        <div className="flex items-center gap-2.5 text-[#F0B873] font-bold text-sm">
          <AlertTriangle className="w-5 h-5 text-[#F0B873] shrink-0" />
          <span>{t.methodology.disclaimerTitle}</span>
        </div>
        <p className="text-xs text-[#B9BBAF] leading-relaxed">
          {t.methodology.disclaimerContent}
        </p>
      </div>

      {/* Core Ethics Statement */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F1F0E8]">
          <div className="w-9 h-9 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#A3D995] shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">{t.methodology.ethicsNoteTitle}</h2>
            <p className="text-xs text-[#B9BBAF]">Core commitment to impartial, evidence-bound verification</p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
          {t.methodology.ethicsNoteContent}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="font-semibold text-[#A3D995] block">Zero Political Bias</span>
            <span className="text-[#B9BBAF] text-[11px] leading-relaxed">Identical criteria applied across all parties, candidates, and electoral alliances.</span>
          </div>
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="font-semibold text-[#A3D995] block">Strict Evidence Citation</span>
            <span className="text-[#B9BBAF] text-[11px] leading-relaxed">Every verdict requires explicit citations of verifiable URLs and primary gazettes.</span>
          </div>
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="font-semibold text-[#C4A3F7] block">Transparent Audit Trail</span>
            <span className="text-[#B9BBAF] text-[11px] leading-relaxed">All AI suggestions, human overrides, and administrative actions are logged immutably.</span>
          </div>
        </div>
      </section>

      {/* 1. Mandatory HITL Architecture */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F1F0E8]">
          <div className="w-9 h-9 rounded-lg bg-[#1E2E1C] border border-[#375231] flex items-center justify-center text-[#A3D995] shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">1. Mandatory Human-In-The-Loop (HITL) Architecture</h2>
            <p className="text-xs text-[#B9BBAF]">AI assists; accredited human fact-checkers decide</p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
          Artificial intelligence models do not possess editorial autonomy in SatyaVote AI. Every AI-evaluated submission lands in the provisional state of <code className="text-[#F0B873] font-mono bg-[#1C211C] px-1.5 py-0.5 rounded border border-[#454D3E]">AI_SUGGESTED</code>. It is invisible to the public database until an accredited fact-checker reviews the supporting evidence, assesses context, and issues an explicit <strong className="text-[#F1F0E8]">Approve</strong> or reasoned <strong className="text-[#F0B873]">Override</strong>.
        </p>
      </section>

      {/* 2. Strict 4-Tier Verdict Taxonomy */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F1F0E8]">
          <div className="w-9 h-9 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#A3D995] shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">2. Strict 4-Tier Verdict Taxonomy</h2>
            <p className="text-xs text-[#B9BBAF]">Clear, unambiguous categories mapped to evidence grounding</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#A3D995] uppercase tracking-wide">SUPPORTED</span>
              <span className="text-[10px] font-mono text-[#A3D995] bg-[#1E2E1C] px-2 py-0.5 rounded border border-[#375231]">Truthful</span>
            </div>
            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              The claim is directly confirmed by official ECI circulars, statutory election manuals, or corroborated across multiple accredited news organizations.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F08C8C] uppercase tracking-wide">CONTRADICTED</span>
              <span className="text-[10px] font-mono text-[#F08C8C] bg-[#331C1C] px-2 py-0.5 rounded border border-[#5E2B2B]">False / Debunked</span>
            </div>
            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              Directly refuted by official ECI notices, state Chief Electoral Officer clarifications, or PIB Fact Check rebuttals.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F0B873] uppercase tracking-wide">MISLEADING</span>
              <span className="text-[10px] font-mono text-[#F0B873] bg-[#332515] px-2 py-0.5 rounded border border-[#5E4425]">Deceptive Context</span>
            </div>
            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              Contains factual footage or dates cropped out of context, recycled older elections, or manipulated headlines designed to mislead voters.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#B9BBAF] uppercase tracking-wide">UNVERIFIED</span>
              <span className="text-[10px] font-mono text-[#B9BBAF] bg-[#1C211C] px-2 py-0.5 rounded border border-[#454D3E]">Inconclusive</span>
            </div>
            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              Insufficient authoritative evidence available in real-time. By hard rule, the platform falls back to unverified rather than guessing or hallucinating.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Indian Electoral Source Hierarchy */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F1F0E8]">
          <div className="w-9 h-9 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#A3D995] shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">3. Indian Electoral Source Credibility Hierarchy</h2>
            <p className="text-xs text-[#B9BBAF]">Precedence order of authoritative documentation</p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
          In evaluating claims regarding Indian elections, evidence is evaluated in tiered priority:
        </p>

        <div className="space-y-3 pt-1 text-xs">
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="px-2 py-0.5 rounded bg-[#252A24] text-[#A3D995] font-mono text-[10px] font-bold shrink-0 border border-[#454D3E]">TIER 1 (OFFICIAL)</span>
            <p className="text-[#B9BBAF] leading-relaxed">
              <strong className="text-[#F1F0E8]">Election Commission of India (eci.gov.in) & State CEOs:</strong> Voter roll rules, candidate affidavit portals, Returning Officer handbooks, and Model Code of Conduct orders.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="px-2 py-0.5 rounded bg-[#1E2E1C] text-[#A3D995] font-mono text-[10px] font-bold shrink-0 border border-[#375231]">TIER 1 (FACT-CHECK)</span>
            <p className="text-[#B9BBAF] leading-relaxed">
              <strong className="text-[#F1F0E8]">PIB Fact Check (pib.gov.in) & IFCN Signatories:</strong> Official debunks issued by the Government of India and accredited independent fact-checking consortia.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="px-2 py-0.5 rounded bg-[#2D2438] text-[#C4A3F7] font-mono text-[10px] font-bold shrink-0 border border-[#4E3866]">TIER 2 (ESTABLISHED MEDIA)</span>
            <p className="text-[#B9BBAF] leading-relaxed">
              <strong className="text-[#F1F0E8]">National News Outlets & Wire Services (PTI, ANI):</strong> On-ground reporting, election press briefings, and live counting room updates.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Multilingual Processing */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F1F0E8]">
          <div className="w-9 h-9 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-center text-[#A3D995] shrink-0">
            <Globe2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">4. Multilingual Processing & Original Text Preservation</h2>
            <p className="text-xs text-[#B9BBAF]">English, Hindi (हिन्दी), Punjabi (ਪੰਜਾਬੀ) support</p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
          Indian election disinformation predominantly circulates in regional languages across private messaging apps. SatyaVote AI identifies source languages automatically, translates text for cross-database evidence matching, and always preserves the original verbatim language alongside the normalized analysis.
        </p>
      </section>

      {/* 5. Stated Technical Limitations */}
      <section className="bg-[#331C1C]/40 border border-[#5E2B2B] rounded-xl p-6 sm:p-8 space-y-4 shadow-xs">
        <div className="flex items-center gap-3 text-[#F08C8C]">
          <div className="w-9 h-9 rounded-lg bg-[#331C1C] border border-[#5E2B2B] flex items-center justify-center text-[#F08C8C] shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">5. Stated Technical & Systemic Limitations</h2>
            <p className="text-xs text-[#F08C8C]/80">Transparent boundaries of automated assistance</p>
          </div>
        </div>
        <ul className="text-xs sm:text-sm text-[#B9BBAF] space-y-3 list-disc list-inside ml-1">
          <li>
            <strong className="text-[#F1F0E8]">Sarcasm, Satire, & Colloquialisms:</strong> Satirical memes or regional slang may mislead automated entailment engines. Reviewers inspect full cultural contexts.
          </li>
          <li>
            <strong className="text-[#F1F0E8]">Zero-Hallucination Guardrail:</strong> When evidence is absent, the AI model is forbidden from speculating. It will always return <code className="text-[#F1F0E8] font-mono bg-[#1C211C] px-1 rounded border border-[#454D3E]">UNVERIFIED</code>.
          </li>
          <li>
            <strong className="text-[#F1F0E8]">Opinions & Subjective Predictions:</strong> Political rhetoric, rally attendance debates, and speculative predictions are flagged as <span className="text-[#C4A3F7] font-mono">NOT_CHECKABLE</span> and excluded from factual verdicts.
          </li>
          <li>
            <strong className="text-[#F1F0E8]">Privacy & Redaction:</strong> When processing forwarded ballot images or voter IDs, EXIF GPS coordinates and personal voter identifiers are stripped to protect voter secrecy.
          </li>
        </ul>
      </section>
    </div>
  );
}
