import Link from "next/link";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [publishedCount, sourceCount] = await Promise.all([
    prisma.claim.count({
      where: { finalVerdict: { not: null }, publishedAt: { not: null } },
    }),
    prisma.sourceProfile.count(),
  ]);

  const steps = [
    {
      step: "01",
      title: "Submit Information",
      description:
        "Citizens share an election-related claim, news link, statement, or image for factual verification.",
    },
    {
      step: "02",
      title: "AI-Assisted Analysis",
      description:
        "The verification pipeline extracts factual claims and gathers relevant official ECI and PIB records.",
    },
    {
      step: "03",
      title: "Human Verification",
      description:
        "Accredited reviewers examine primary evidence, evaluate context, and publish the final decision.",
    },
  ];

  return (
    <div className="flex-1 w-full text-[#F1F0E8] flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
      <div className="max-w-3xl xl:max-w-[780px] 2xl:max-w-[880px] w-full mx-auto space-y-12 sm:space-y-16">
        {/* Hero Section */}
        <section className="max-w-3xl mx-auto text-center space-y-5">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#F1F0E8]/85">
            Civic Election Fact-Checking &amp; Verification
          </p>

          <h1 className="text-4xl sm:text-5xl font-serif font-bold tracking-tight text-[#F1F0E8] leading-[1.15] transition-colors duration-200 hover:text-white">
            Know the Facts. Make Informed Decisions.
          </h1>

          <p className="text-base sm:text-lg text-[#F1F0E8]/90 leading-relaxed max-w-2xl mx-auto">
            SatyaVote AI helps citizens examine election-related claims through structured evidence collection, source grounding, and accredited human verification.
          </p>

          <p className="text-sm sm:text-base font-medium text-[#F1F0E8] italic">
            &ldquo;Before you believe it, take a moment to verify it.&rdquo;
          </p>

          <div className="pt-4 flex items-center justify-center">
            <Link
              href="/claims"
              className="inline-flex items-center justify-center px-8 py-3.5 rounded-lg bg-[#252A24] hover:bg-[#1C211C] text-[#F1F0E8] border border-[#454D3E] font-semibold text-base transition-all duration-200 shadow-sm hover:-translate-y-0.5"
            >
              Explore Public Claims
            </Link>
          </div>
        </section>

        {/* Unified 3-Step Verification Process Strip */}
        <section
          aria-label="How SatyaVote AI verifies claims"
          className="bg-[#252A24] border border-[#454D3E] rounded-lg overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[#454D3E] flex flex-wrap items-center justify-between gap-2 bg-[#22271F]">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B9BBAF]">
              How Verification Works
            </h2>
            <span className="text-xs text-[#A3D995] font-medium">
              {publishedCount} published fact-checks &middot; {sourceCount} verified sources
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#454D3E]">
            {steps.map((item) => (
              <div
                key={item.step}
                className="p-6 sm:p-7 space-y-2.5 transition-colors duration-200 hover:bg-[#2A3029]"
              >
                <span className="text-[11px] font-mono font-semibold text-[#A3D995] uppercase tracking-wider block">
                  Step {item.step}
                </span>
                <h3 className="text-base sm:text-lg font-semibold text-[#F1F0E8] tracking-tight">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#B9BBAF] leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
