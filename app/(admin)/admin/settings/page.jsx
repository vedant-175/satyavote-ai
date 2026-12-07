import { requireAdmin } from "@/lib/security/rbac";
import { getAdminSystemHealth } from "@/lib/admin/health";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const [, initialHealth] = await Promise.all([requireAdmin(), getAdminSystemHealth()]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">
          System Settings & Integration Health
        </h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Verify runtime configuration presence and connectivity health for PostgreSQL, Supabase Storage, and external verification providers without exposing secrets.
        </p>
      </header>

      <SettingsClient initialHealth={JSON.parse(JSON.stringify(initialHealth))} />
    </div>
  );
}
