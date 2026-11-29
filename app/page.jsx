import Link from "next/link";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const steps = [
    {
      step: "01",
      title: "Submit Information",
      description:
        "Share an election-related claim, news link, text, or image.",
    },
    {
      step: "02",
      title: "AI-Assisted Analysis",
      description:
        "The system examines the submitted information and gathers relevant supporting evidence.",
    },
    {
      step: "03",
      title: "Human Verification",
      description:
        "A human reviewer examines the evidence and makes the final verification decision.",
    },
  ];

  return (
    <div className="flex-1 w-full bg-[#747D62] text-[#F1F0E8] flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
      {/* Hero Section */}
      <div className="max-w-2xl w-full mx-auto text-center space-y-5">
        {/* Main Heading */}
        <h1 className="text-3xl sm:text-4xl md:text-[2.75rem] font-semibold tracking-tight text-[#F1F0E8] leading-[1.2]">
          Know the Facts. Make Informed Decisions.
        </h1>

        {/* Introduction */}
        <p className="text-base sm:text-lg text-[#F1F0E8]/90 leading-relaxed font-normal max-w-xl mx-auto">
          SatyaVote AI helps people examine election-related information through AI-assisted analysis, evidence collection, and human verification.
        </p>

        {/* Short Supporting Statement */}
        <p className="text-sm sm:text-base font-medium text-[#F1F0E8] tracking-normal italic pt-1">
          &ldquo;Before you believe it, take a moment to verify it.&rdquo;
        </p>

        {/* Primary Action Button */}
        <div className="pt-4 flex items-center justify-center">
          <Link
            href="/claims"
            className="inline-flex items-center justify-center px-8 py-3.5 rounded-md bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] font-semibold text-base transition-colors shadow-sm active:scale-[0.99]"
          >
            Explore Public Claims
          </Link>
        </div>
      </div>

      {/* 3-Step Platform Process Section */}
      <div className="max-w-4xl w-full mx-auto mt-14 sm:mt-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          {steps.map((item) => (
            <div
              key={item.step}
              className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 shadow-sm flex flex-col justify-start text-left"
            >
              <span className="text-[11px] font-mono font-semibold text-[#B9BBAF] uppercase tracking-wider mb-2">
                Step {item.step}
              </span>
              <h2 className="text-base font-semibold text-[#F1F0E8] tracking-tight">
                {item.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed mt-2">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
