import { AdminStatusBadge } from "./AdminStatusBadge";

export function IntegrationHealthCard({ integration }) {
  return (
    <div className="p-4 sm:p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F1F0E8]">{integration.name}</h3>
          <p className="text-[11px] font-mono text-[#B9BBAF] mt-0.5">
            Config: {integration.configured ? "Present" : "Missing"} &middot; Connectivity:{" "}
            {integration.verified ? "Verified" : "Unverified"}
          </p>
        </div>
        <AdminStatusBadge value={integration.status} />
      </div>

      <p className="text-xs text-[#B9BBAF] leading-relaxed">{integration.detail}</p>

      {integration.latencyMs !== null && integration.latencyMs !== undefined && (
        <div className="pt-2 border-t border-[#454D3E] text-[11px] font-mono text-[#B9BBAF]">
          Probe Latency: <span className="text-[#F1F0E8]">{integration.latencyMs} ms</span>
        </div>
      )}
    </div>
  );
}
