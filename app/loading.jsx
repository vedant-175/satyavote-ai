export default function GlobalLoading() {
  return (
    <div className="flex-1 w-full bg-[#747D62] text-[#F1F0E8] px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-56 rounded-md bg-[#252A24]/70" />
        <div className="h-4 w-80 rounded bg-[#252A24]/50" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="h-28 rounded-xl bg-[#252A24]/70 border border-[#454D3E]/50" />
          <div className="h-28 rounded-xl bg-[#252A24]/70 border border-[#454D3E]/50" />
          <div className="h-28 rounded-xl bg-[#252A24]/70 border border-[#454D3E]/50" />
        </div>
        <div className="h-52 rounded-xl bg-[#252A24]/70 border border-[#454D3E]/50" />
      </div>
    </div>
  );
}
