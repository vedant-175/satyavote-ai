export default function ClaimsLoading() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 animate-pulse">
      <div className="border-b border-[#454D3E] pb-6 space-y-3">
        <div className="h-5 w-40 bg-[#2D332C] rounded-full" />
        <div className="h-8 w-72 bg-[#2D332C] rounded-lg" />
        <div className="h-4 w-96 bg-[#252A24] rounded" />
      </div>

      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
        <div className="h-10 bg-[#1C211C] rounded-lg w-full" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="h-9 bg-[#1C211C] rounded-lg" />
          <div className="h-9 bg-[#1C211C] rounded-lg" />
          <div className="h-9 bg-[#1C211C] rounded-lg" />
          <div className="h-9 bg-[#1C211C] rounded-lg" />
        </div>
      </div>

      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
            <div className="flex justify-between items-center">
              <div className="h-6 w-32 bg-[#2D332C] rounded" />
              <div className="h-4 w-24 bg-[#2D332C] rounded" />
            </div>
            <div className="h-6 w-3/4 bg-[#2D332C] rounded" />
            <div className="h-16 bg-[#1C211C] rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-14 bg-[#1C211C] rounded-lg" />
              <div className="h-14 bg-[#1C211C] rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
