export default function AnalyticsLoading() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 animate-pulse">
      <div className="border-b border-[#454D3E] pb-6 space-y-3 flex flex-col items-center">
        <div className="h-4 w-36 bg-[#252A24] rounded" />
        <div className="h-9 w-64 bg-[#252A24] rounded-lg" />
        <div className="h-4 w-96 max-w-full bg-[#252A24] rounded" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-3">
            <div className="h-3.5 w-28 bg-[#1C211C] rounded" />
            <div className="h-8 w-14 bg-[#1C211C] rounded" />
            <div className="h-3 w-36 bg-[#1C211C] rounded" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[1, 2].map((i) => (
          <div key={i} className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-4">
            <div className="h-5 w-48 bg-[#1C211C] rounded" />
            <div className="h-64 bg-[#1C211C] rounded-lg" />
          </div>
        ))}
      </div>

      <div className="p-6 rounded-lg bg-[#252A24] border border-[#454D3E] space-y-4">
        <div className="h-5 w-48 bg-[#1C211C] rounded" />
        <div className="h-52 bg-[#1C211C] rounded-lg" />
      </div>
    </div>
  );
}
