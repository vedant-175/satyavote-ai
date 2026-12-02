"use client";

import { useState } from "react";
import Link from "next/link";
import { RefreshCw, ShieldCheck, KeyRound } from "lucide-react";
import { IntegrationHealthCard } from "@/components/admin/IntegrationHealthCard";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

export function SettingsClient({ initialHealth }) {
  const [health, setHealth] = useState(initialHealth);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refreshHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings/health");
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to refresh system health.");
      setHealth(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh system health.");
    } finally {
      setLoading(false);
    }
  };

  const platform = health?.platform || {};

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
          {error}
        </div>
      )}

      {/* Platform Configuration Summary */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F1F0E8]">
              Platform Runtime Configuration
            </h2>
            <p className="text-xs text-[#B9BBAF]">
              Configuration presence is surfaced from safe runtime flags; environment secrets are never read or transmitted to the browser.
            </p>
          </div>
          <button
            type="button"
            onClick={refreshHealth}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Probing..." : "Re-run Health Probes"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <p className="text-[#B9BBAF] text-[11px] font-mono uppercase">Platform</p>
            <p className="text-[#F1F0E8] font-semibold mt-1">{platform.name || "SatyaVote AI"}</p>
            <p className="text-[11px] font-mono text-[#B9BBAF]">v{platform.version || "0.1.0"}</p>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <p className="text-[#B9BBAF] text-[11px] font-mono uppercase">Environment</p>
            <p className="text-[#F1F0E8] font-semibold mt-1 font-mono">
              {platform.environment || "development"}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <p className="text-[#B9BBAF] text-[11px] font-mono uppercase">Pipeline Mock Mode</p>
            <div className="mt-1.5">
              <AdminStatusBadge value={platform.mockMode ? "MOCK_MODE" : "HEALTHY"} />
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <p className="text-[#B9BBAF] text-[11px] font-mono uppercase">SMTP / Email Reset</p>
            <div className="mt-1.5">
              <AdminStatusBadge value={platform.smtpConfigured ? "HEALTHY" : "UNCONFIGURED"} />
            </div>
          </div>
        </div>
      </section>

      {/* Core Infrastructure Health */}
      <section className="space-y-3">
        <h2 className="text-sm font-mono uppercase tracking-wider text-[#B9BBAF]">
          Core Data & Storage Infrastructure
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {health?.database && <IntegrationHealthCard integration={health.database} />}
          {health?.storage && <IntegrationHealthCard integration={health.storage} />}
        </div>
      </section>

      {/* External Verification Integrations */}
      <section className="space-y-3">
        <h2 className="text-sm font-mono uppercase tracking-wider text-[#B9BBAF]">
          External AI & Verification Integrations
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(health?.integrations || []).map((integration) => (
            <IntegrationHealthCard key={integration.name} integration={integration} />
          ))}
        </div>
      </section>

      {/* Governance & Account Security Links */}
      <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#A3D995] shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="text-[#F1F0E8] font-semibold">
              Security & Credential Handling Policy
            </p>
            <p className="text-[#B9BBAF] max-w-2xl">
              API keys and database credentials are managed exclusively via server environment configuration and cannot be viewed or edited from the browser. Initial administrator provisioning is performed via the server CLI (<code className="font-mono text-[#A3D995]">npm run admin:provision -- --email &lt;email&gt; --confirm</code>).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings"
            className="px-3.5 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-2"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>My Account Settings</span>
          </Link>
          <Link
            href="/forgot-password?role=ADMIN"
            className="px-3.5 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F0B873] inline-flex items-center gap-2"
          >
            <span>Forgot / Email Reset Password</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
