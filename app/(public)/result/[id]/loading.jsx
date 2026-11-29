export default function ResultLoading() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-8 animate-pulse">
      <div className="border-b border-[#454D3E] pb-4 flex justify-between items-center">
        <div className="h-4 w-32 bg-[#2D332C] rounded" />
        <div className="h-4 w-24 bg-[#2D332C] rounded" />
      </div>

      <div className="p-6 rounded-2xl bg-[#252A24] border border-[#454D3E] space-y-4">
        <div className="flex justify-between items-center">
          <div className="h-6 w-36 bg-[#2D332C] rounded-lg" />
          <div className="h-4 w-28 bg-[#2D332C] rounded" />
        </div>
        <div className="h-8 w-3/4 bg-[#2D332C] rounded" />
        <div className="grid grid-cols-4 gap-3">
          <div className="h-12 bg-[#1C211C] rounded-lg" />
          <div className="h-12 bg-[#1C211C] rounded-lg" />
          <div className="h-12 bg-[#1C211C] rounded-lg" />
          <div className="h-12 bg-[#1C211C] rounded-lg" />
        </div>
      </div>

      <div className="space-y-4">
        <div className="h-6 w-48 bg-[#2D332C] rounded" />
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <div className="h-5 w-40 bg-[#2D332C] rounded" />
          <div className="h-16 bg-[#1C211C] rounded-lg" />
        </div>
      </div>
    </div>
  );
}
