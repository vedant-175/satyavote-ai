"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { Search, Plus } from "lucide-react";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton, CardListSkeleton } from "@/components/ui/LoadingIndicator";

const PAGE_SIZE = 6;

export function PublicClaimsClient({
  initialClaims = [],
  initialTotal = 0,
  initialTotalPages = 1,
  userRole = null,
}) {
  const [claims, setClaims] = useState(initialClaims);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const initialLoader = useTimedLoading({ allowSupersede: true });
  const loadMoreLoader = useTimedLoading();
  const runInitialRef = initialLoader.run;
  const runLoadMoreRef = loadMoreLoader.run;
  const requestSeqRef = useRef(0);
  const [error, setError] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [verdict, setVerdict] = useState("ALL");
  const [sort, setSort] = useState("recency");
  const isFirstRender = useRef(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchClaims = useCallback(
    async (pageToFetch = 1, isLoadMore = false, overrideSearch) => {
      const seq = ++requestSeqRef.current;
      const runLoader = isLoadMore ? runLoadMoreRef : runInitialRef;
      if (!isLoadMore) {
        setError(null);
      }

      try {
        const outcome = await runLoader(async () => {
          const params = new URLSearchParams({
            view: "summary",
            page: String(pageToFetch),
            limit: String(PAGE_SIZE),
            sort,
          });

          const activeSearch = overrideSearch !== undefined ? overrideSearch : searchQuery;
          if (activeSearch) params.set("search", activeSearch);
          if (verdict !== "ALL") params.set("verdict", verdict);

          const res = await fetch(`/api/claims?${params.toString()}`);
          if (!res.ok) {
            throw new Error("Failed to load claims.");
          }
          return res.json();
        });

        if (!outcome || seq !== requestSeqRef.current) return;
        const incomingClaims = outcome.data?.claims || [];
        const total = outcome.data?.total || 0;
        const totalP = outcome.data?.totalPages || 1;

        setTotalCount(total);
        setTotalPages(totalP);
        setPage(pageToFetch);

        if (isLoadMore) {
          setClaims((prev) => {
            const existingIds = new Set(prev.map((c) => c.id));
            const uniqueIncoming = incomingClaims.filter((c) => !existingIds.has(c.id));
            return [...prev, ...uniqueIncoming];
          });
        } else {
          setClaims(incomingClaims);
        }
      } catch (err) {
        if (seq === requestSeqRef.current) {
          setError(err instanceof Error ? err.message : "Error fetching claims.");
        }
      }
    },
    [searchQuery, verdict, sort, runInitialRef, runLoadMoreRef]
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    fetchClaims(1, false);
  }, [fetchClaims]);

  const handleLoadMore = () => {
    if (loadMoreLoader.isPending || initialLoader.isPending || page >= totalPages) return;
    fetchClaims(page + 1, true);
  };

  const getVerdictLabel = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "True";
      case "CONTRADICTED":
        return "False";
      case "MISLEADING":
        return "Misleading";
      case "UNVERIFIED":
        return "Unverified";
      default:
        return v || "Unverified";
    }
  };

  const getVerdictBadgeStyle = (v) => {
    switch (v) {
      case "SUPPORTED":
        return "bg-[#1E2E1C] text-[#A3D995] border-[#375231]";
      case "CONTRADICTED":
        return "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]";
      case "MISLEADING":
        return "bg-[#332515] text-[#F0B873] border-[#5E4425]";
      case "UNVERIFIED":
      default:
        return "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return "";
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return "";
    }
  };

  return (
    <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 w-full space-y-7 text-[#F1F0E8]">
      {/* 1. Centered Prominent Introduction */}
      <header className="text-center space-y-3 pb-2">
        <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#F1F0E8]/85">
          Verified Election Ledger
        </p>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
          Public Claims
        </h1>
        <p className="text-sm sm:text-base text-[#F1F0E8]/90 max-w-2xl mx-auto leading-relaxed">
          Explore election-related claims that have been reviewed and verified by our fact-checking team.
        </p>

        {/* Role-based Submit a Claim button (Citizens only) */}
        {userRole === "SUBMITTER" && (
          <div className="pt-2">
            <Link
              href="/submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] text-xs font-semibold transition-all duration-200 shadow-xs hover:-translate-y-0.5"
            >
              <Plus className="w-3.5 h-3.5 text-[#A3D995]" />
              <span>Submit a Claim</span>
            </Link>
          </div>
        )}
      </header>

      {/* 2. Search and Filters Toolbar */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-[#252A24] border border-[#454D3E] shadow-lg flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#B9BBAF]" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const trimmed = searchInput.trim();
                setSearchQuery(trimmed);
                fetchClaims(1, false, trimmed);
              }
            }}
            placeholder="Search published claims..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-[#1C211C] border border-[#454D3E] rounded-md text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766] transition-colors duration-200"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="verdict-filter" className="text-xs text-[#B9BBAF] font-medium shrink-0">
              Verdict:
            </label>
            <select
              id="verdict-filter"
              value={verdict}
              onChange={(e) => setVerdict(e.target.value)}
              className="bg-[#1C211C] border border-[#454D3E] rounded-md px-2.5 py-2 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer transition-colors duration-200"
            >
              <option value="ALL">All Verdicts</option>
              <option value="SUPPORTED">True</option>
              <option value="CONTRADICTED">False</option>
              <option value="MISLEADING">Misleading</option>
              <option value="UNVERIFIED">Unverified</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="sort-select" className="text-xs text-[#B9BBAF] font-medium shrink-0">
              Sort:
            </label>
            <select
              id="sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="bg-[#1C211C] border border-[#454D3E] rounded-md px-2.5 py-2 text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer transition-colors duration-200"
            >
              <option value="recency">Most Recent</option>
              <option value="oldest">Oldest</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. Editorial Claims List */}
      <section aria-label="Published claims list">
        {initialLoader.isPending ? (
          <CardListSkeleton
            phase={initialLoader.phase}
            count={3}
            loadingText="Updating claims..."
            stillProcessingText="Still loading claims..."
          />
        ) : error ? (
          <div className="p-8 text-center bg-[#252A24] border border-[#454D3E] rounded-lg text-xs text-[#F08C8C] space-y-2">
            <p className="font-semibold">{error}</p>
            <LoadingButton
              type="button"
              phase={initialLoader.phase}
              loadingText="Retrying..."
              stillProcessingText="Still loading..."
              onClick={() => fetchClaims(1, false)}
              className="px-3 py-1.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] hover:bg-[#2E352D] text-xs font-medium cursor-pointer transition-colors duration-200 disabled:opacity-60"
            >
              <span>Try Again</span>
            </LoadingButton>
          </div>
        ) : claims.length === 0 ? (
          <div className="p-12 text-center bg-[#252A24] border border-[#454D3E] rounded-lg text-[#B9BBAF] space-y-2">
            <h2 className="text-sm font-semibold text-[#F1F0E8]">No claims found</h2>
            <p className="text-xs text-[#B9BBAF] max-w-md mx-auto leading-relaxed">
              No published claims match your search or filter criteria. Try adjusting your search query or selecting a different verdict filter.
            </p>
          </div>
        ) : (
          <div className="bg-[#252A24] border border-[#454D3E] rounded-xl divide-y divide-[#454D3E] shadow-xl overflow-hidden">
            {claims.map((claim) => (
              <article
                key={claim.id}
                className="p-5 sm:p-6 hover:bg-[#2A3029] transition-colors duration-200 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded text-xs font-semibold border ${getVerdictBadgeStyle(
                        claim.finalVerdict
                      )}`}
                    >
                      {getVerdictLabel(claim.finalVerdict)}
                    </span>
                    {claim.repeatCount > 1 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#331C1C] text-[#F08C8C] border border-[#5E2B2B]">
                        Viral ({claim.repeatCount}x)
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1C211C] text-[#A3D995] border border-[#454D3E]">
                      +{claim.supportCount || 0} Support
                    </span>
                  </div>
                  <time
                    dateTime={claim.publishedAt}
                    className="text-xs text-[#B9BBAF] font-mono"
                  >
                    {formatDate(claim.publishedAt)}
                  </time>
                </div>

                <h2 className="text-base sm:text-lg font-serif font-semibold text-[#F1F0E8] leading-snug break-words">
                  &ldquo;{claim.text}&rdquo;
                </h2>

                {claim.finalNote && (
                  <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed line-clamp-2">
                    {claim.finalNote}
                  </p>
                )}

                <div className="pt-1 flex items-center justify-end">
                  <Link
                    href={`/claims/${claim.id}`}
                    className="text-xs text-[#A3D995] hover:text-white font-semibold inline-flex items-center gap-1 transition-colors duration-200"
                  >
                    <span>View Details</span>
                    <span aria-hidden="true">&rarr;</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 5. Load More Functionality */}
        {!initialLoader.isPending && claims.length < totalCount && (
          <div className="pt-6 flex justify-center">
            <LoadingButton
              type="button"
              phase={loadMoreLoader.phase}
              loadingText="Loading more..."
              stillProcessingText="Still loading..."
              spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
              contentClassName="inline-flex items-center justify-center gap-2"
              onClick={handleLoadMore}
              className="px-6 py-2.5 rounded-lg bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] text-xs font-semibold transition-all duration-200 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
            >
              <span>Load More</span>
            </LoadingButton>
          </div>
        )}
      </section>
    </div>
  );
}
