export default function ClaimsLoading() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-6 animate-pulse">
      {/* Heading Skeleton */}
      <div className="border-b border-[#454D3E] pb-5 space-y-2">
        <div className="h-7 w-48 bg-[#252A24] rounded-lg" />
        <div className="h-4 w-96 max-w-full bg-[#252A24] rounded" />
      </div>

      {/* Filter Bar Skeleton */}
      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="h-9 bg-[#1C211C] rounded-lg flex-1" />
        <div className="flex items-center gap-3">
          <div className="h-9 w-32 bg-[#1C211C] rounded-lg" />
          <div className="h-9 w-28 bg-[#1C211C] rounded-lg" />
        </div>
      </div>

      {/* Claim Cards Skeleton */}
      <div className="space-y-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
            <div className="flex justify-between items-center">
              <div className="h-5 w-20 bg-[#1C211C] rounded" />
              <div className="h-4 w-24 bg-[#1C211C] rounded" />
            </div>
            <div className="h-5 w-4/5 bg-[#1C211C] rounded" />
            <div className="h-12 bg-[#1C211C] rounded-lg" />
            <div className="pt-2 flex justify-end border-t border-[#454D3E]/60">
              <div className="h-4 w-20 bg-[#1C211C] rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
