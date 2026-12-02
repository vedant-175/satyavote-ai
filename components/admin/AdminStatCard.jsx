import Link from "next/link";

export function AdminStatCard({
  label,
  value,
  subtext,
  accent = "default",
  href,
}) {
  const valueColor =
    accent === "green"
      ? "text-[#A3D995]"
      : accent === "amber"
      ? "text-[#F0B873]"
      : accent === "red"
      ? "text-[#F08C8C]"
      : "text-[#F1F0E8]";

  const content = (
    <div className="p-4 sm:p-5 rounded-xl bg-[#252A24] border border-[#454D3E] hover:border-[#788766] transition-colors space-y-1.5 h-full">
      <span className="text-[11px] font-mono uppercase tracking-wider text-[#B9BBAF] block">
        {label}
      </span>
      <div className={`text-2xl sm:text-3xl font-bold font-mono ${valueColor}`}>
        {value ?? 0}
      </div>
      {subtext && <p className="text-xs text-[#B9BBAF] leading-snug">{subtext}</p>}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full">
        {content}
      </Link>
    );
  }
  return content;
}
