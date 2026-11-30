"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Search,
  Flame,
  MapPin,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  ArrowRight,
  UserCheck,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";

export default function PublicClaimsPage() {
  const { t } = useLanguage();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [verdict, setVerdict] = useState("ALL");
  const [topic, setTopic] = useState("ALL");
  const [state, setState] = useState("ALL");
  const [language, setLanguage] = useState("ALL");
  const [sort, setSort] = useState("recency");
  const [copiedId, setCopiedId] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    async function loadUserSession() {
      try {
        const res = await fetch("/api/auth/session");
        if (res.ok) {
          const session = await res.json();
          if (session?.user?.role) {
            setCurrentUser(session.user);
          }
        }
      } catch {
        // Unauthenticated visitor
      }
    }
    loadUserSession();
  }, []);

  const fetchClaims = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        sort,
        limit: "40",
      });
      if (search.trim()) params.set("search", search.trim());
      if (verdict !== "ALL") params.set("verdict", verdict);
      if (topic !== "ALL") params.set("topic", topic);
      if (state !== "ALL") params.set("state", state);
      if (language !== "ALL") params.set("language", language);

      const res = await fetch(`/api/claims?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setClaims(json.data?.claims || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClaims();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verdict, topic, state, language, sort]);

  const handleCopyLink = (claimId) => {
    const url = `${window.location.origin}/claims/${claimId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(claimId);
    setTimeout(() => setCopiedId(null), 2500);
  };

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

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 text-[#F1F0E8]">
      {/* Header */}
      <div className="border-b border-[#454D3E] pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#252A24] border border-[#454D3E] text-xs font-medium text-[#A3D995] mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Certified Fact-Checking Database &bull; ECI Grounded</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F0E8]">
            {t.nav.publicClaims}
          </h1>
          <p className="text-sm text-[#F1F0E8]/90 mt-1 max-w-2xl leading-relaxed">
            Browse verified election claims adjudicated by accredited fact-checkers with primary statutory citations and virality metrics.
          </p>
        </div>
        {/* Submit action: visible ONLY to authenticated Citizen Submitters, never to logged out or reviewers */}
        {currentUser?.role === "SUBMITTER" && (
          <Link
            href="/submit"
            className="px-4 py-2.5 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold flex items-center gap-2 transition-colors w-fit shadow-xs"
          >
            <span>Submit a Claim</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Filter and Search Box */}
      <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchClaims()}
              placeholder={t.common.searchPlaceholder}
              className="w-full pl-9 pr-4 py-2 text-xs bg-[#1C211C] border border-[#454D3E] rounded-lg text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchClaims()}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] cursor-pointer transition-colors shadow-xs"
            >
              {t.common.search}
            </button>
            <div className="flex items-center gap-1 bg-[#1C211C] p-1 rounded-lg border border-[#454D3E] text-xs">
              <button
                onClick={() => setSort("recency")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                  sort === "recency"
                    ? "bg-[#788766] text-[#F1F0E8] font-semibold"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                {t.common.mostRecent}
              </button>
              <button
                onClick={() => setSort("viral")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                  sort === "viral"
                    ? "bg-[#331C1C] text-[#F08C8C] border border-[#5E2B2B] font-semibold"
                    : "text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                <Flame className="w-3 h-3 text-[#F08C8C]" />
                <span>{t.common.mostViral}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
          <div>
            <label className="text-[11px] text-[#B9BBAF] block mb-1 font-medium">{t.common.filter} Verdict:</label>
            <select
              value={verdict}
              onChange={(e) => setVerdict(e.target.value)}
              className="w-full bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
            >
              <option value="ALL" className="bg-[#1C211C] text-[#F1F0E8]">{t.common.allVerdicts}</option>
              <option value="CONTRADICTED" className="bg-[#1C211C] text-[#F1F0E8]">CONTRADICTED ({t.verdicts.CONTRADICTED.label})</option>
              <option value="SUPPORTED" className="bg-[#1C211C] text-[#F1F0E8]">SUPPORTED ({t.verdicts.SUPPORTED.label})</option>
              <option value="MISLEADING" className="bg-[#1C211C] text-[#F1F0E8]">MISLEADING ({t.verdicts.MISLEADING.label})</option>
              <option value="UNVERIFIED" className="bg-[#1C211C] text-[#F1F0E8]">UNVERIFIED ({t.verdicts.UNVERIFIED.label})</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] text-[#B9BBAF] block mb-1 font-medium">Topic / Category:</label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
            >
              <option value="ALL" className="bg-[#1C211C] text-[#F1F0E8]">{t.common.allTopics}</option>
              <option value="EVM & Voting Technology" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["EVM & Voting Technology"] || "EVM & Voting Technology"}</option>
              <option value="Voter Identification & Rolls" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["Voter Identification & Rolls"] || "Voter Identification & Rolls"}</option>
              <option value="Model Code of Conduct" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["Model Code of Conduct"] || "Model Code of Conduct"}</option>
              <option value="Polling Operations & Schedule" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["Polling Operations & Schedule"] || "Polling Operations & Schedule"}</option>
              <option value="Counting & Results" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["Counting & Results"] || "Counting & Results"}</option>
              <option value="General Election Information" className="bg-[#1C211C] text-[#F1F0E8]">{t.topics["General Election Information"] || "General Information"}</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] text-[#B9BBAF] block mb-1 font-medium">State / Jurisdiction:</label>
            <select
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="w-full bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
            >
              <option value="ALL" className="bg-[#1C211C] text-[#F1F0E8]">{t.common.allStates}</option>
              <option value="National" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["National"] || "National / ECI"}</option>
              <option value="Maharashtra" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Maharashtra"] || "Maharashtra"}</option>
              <option value="Uttar Pradesh" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Uttar Pradesh"] || "Uttar Pradesh"}</option>
              <option value="Punjab" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Punjab"] || "Punjab"}</option>
              <option value="Delhi" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Delhi"] || "Delhi"}</option>
              <option value="West Bengal" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["West Bengal"] || "West Bengal"}</option>
              <option value="Bihar" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Bihar"] || "Bihar"}</option>
              <option value="Karnataka" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Karnataka"] || "Karnataka"}</option>
              <option value="Tamil Nadu" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Tamil Nadu"] || "Tamil Nadu"}</option>
              <option value="Rajasthan" className="bg-[#1C211C] text-[#F1F0E8]">{t.states["Rajasthan"] || "Rajasthan"}</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] text-[#B9BBAF] block mb-1 font-medium">Language:</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full bg-[#1C211C] border border-[#454D3E] rounded-lg p-2 text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
            >
              <option value="ALL" className="bg-[#1C211C] text-[#F1F0E8]">All Languages</option>
              <option value="en" className="bg-[#1C211C] text-[#F1F0E8]">English (EN)</option>
              <option value="hi" className="bg-[#1C211C] text-[#F1F0E8]">हिन्दी (Hindi)</option>
              <option value="pa" className="bg-[#1C211C] text-[#F1F0E8]">ਪੰਜਾਬੀ (Punjabi)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Claims Stream */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[#788766] mx-auto" />
            <p className="text-xs text-[#B9BBAF] font-mono">{t.common.loading}</p>
          </div>
        ) : claims.length === 0 ? (
          <div className="p-16 text-center bg-[#252A24] border border-[#454D3E] rounded-xl text-[#B9BBAF] space-y-2">
            <ShieldCheck className="w-8 h-8 text-[#B9BBAF] mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-[#F1F0E8]">{t.common.noClaimsFound}</h3>
            <p className="text-xs text-[#B9BBAF] max-w-md mx-auto">
              No published claims match your search criteria. Per platform policy, only claims reviewed and certified by authorized fact-checkers are accessible publicly.
            </p>
          </div>
        ) : (
          claims.map((claim) => (
            <div
              key={claim.id}
              className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-all space-y-4 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#454D3E] pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2.5 py-0.5 rounded text-xs font-mono font-semibold border ${getVerdictStyle(claim.finalVerdict)}`}>
                    OFFICIAL VERDICT: {claim.finalVerdict}
                  </span>

                  {claim.repeatCount > 1 && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#331C1C] text-[#F08C8C] border border-[#5E2B2B] flex items-center gap-1 font-semibold">
                      <Flame className="w-3 h-3 text-[#F08C8C]" />
                      <span>Viral Recirculation ({claim.repeatCount}x)</span>
                    </span>
                  )}

                  {claim.topic && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E]">
                      {t.topics[claim.topic] || claim.topic}
                    </span>
                  )}

                  {claim.state && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#A3D995] border border-[#454D3E] flex items-center gap-1">
                      <MapPin className="w-2.5 h-2.5" />
                      <span>{t.states[claim.state] || claim.state}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono text-[#B9BBAF]">
                  <span>Published: {new Date(claim.publishedAt).toLocaleDateString()}</span>
                  <button
                    onClick={() => handleCopyLink(claim.id)}
                    className="p-1 rounded hover:bg-[#1C211C] text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors flex items-center gap-1 cursor-pointer"
                    title={t.common.copyLink}
                  >
                    {copiedId === claim.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#A3D995]" />
                        <span className="text-[#A3D995] text-[10px]">{t.common.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span className="text-[10px]">{t.common.share}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-base font-bold text-[#F1F0E8] leading-snug">
                  "{claim.text}"
                </h2>

                {claim.originalText && claim.originalText !== claim.text && (
                  <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs">
                    <span className="text-[10px] uppercase font-mono font-bold text-[#F0B873] block mb-0.5">
                      Original Text ({claim.language.toUpperCase()} Preserved)
                    </span>
                    <p className="text-[#F1F0E8] italic font-medium">"{claim.originalText}"</p>
                  </div>
                )}

                {claim.finalNote && (
                  <div className="text-xs text-[#E0EBE0] mt-2 bg-[#1E2E1C] p-3 rounded-lg border border-[#375231] leading-relaxed">
                    <strong className="text-[#A3D995] flex items-center gap-1.5 mb-1 font-semibold">
                      <UserCheck className="w-3.5 h-3.5 text-[#A3D995]" />
                      <span>Reviewer Determination ({claim.reviewedBy?.name || "Election Fact-Check Desk"}):</span>
                    </strong>
                    <p>{claim.finalNote}</p>
                  </div>
                )}
              </div>

              {claim.evidence && claim.evidence.length > 0 && (
                <div className="space-y-2 pt-1">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[#B9BBAF] block">
                    Certified Primary Citations ({claim.evidence.length})
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {claim.evidence.slice(0, 4).map((ev) => (
                      <div
                        key={ev.id}
                        className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F1F0E8]">{ev.sourceName}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#252A24] text-[#B9BBAF] border border-[#454D3E]">
                            {ev.stance}
                          </span>
                        </div>
                        {ev.title && (
                          <p className="text-[#B9BBAF] text-[11px] line-clamp-1">{ev.title}</p>
                        )}
                        {ev.url && (
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#A3D995] hover:underline inline-flex items-center gap-1 text-[11px] max-w-full truncate pt-0.5"
                          >
                            <span>{ev.url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between border-t border-[#454D3E]">
                <span className="text-xs text-[#B9BBAF] font-mono">Language: {claim.language.toUpperCase()}</span>
                <Link
                  href={`/claims/${claim.id}`}
                  className="text-xs text-[#A3D995] hover:text-[#BDEBB3] font-semibold inline-flex items-center gap-1"
                >
                  <span>{t.common.viewReport}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
