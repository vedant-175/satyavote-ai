"use client";

export function Footer() {
  return (
    <footer className="border-t border-[#454D3E] bg-[#22271F] text-[#B9BBAF] text-xs py-4 mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
        <span className="font-semibold text-[#F1F0E8]">
          SatyaVote AI
        </span>
        <p className="text-xs text-[#B9BBAF]">
          AI-assisted election information verification and human review platform.
        </p>
      </div>
    </footer>
  );
}
