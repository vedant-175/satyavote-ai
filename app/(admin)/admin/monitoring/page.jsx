import { requireAdmin } from "@/lib/security/rbac";
import { getAdminMonitoringOverview, listAdminMonitoringJobs } from "@/lib/admin/service";
import { PipelineMonitor } from "@/components/admin/PipelineMonitor";

export const dynamic = "force-dynamic";

export default async function AdminMonitoringPage() {
  const [, overview, jobsData] = await Promise.all([
    requireAdmin(),
    getAdminMonitoringOverview(),
    listAdminMonitoringJobs({ status: "ALL", page: 1, limit: 20 }),
  ]);

  return (
    <div className="space-y-6">
      <header className="border-b border-[#454D3E] pb-4 space-y-1">
        <h1 className="text-2xl font-serif font-bold text-[#F1F0E8]">
          AI Pipeline & Integration Monitoring
        </h1>
        <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
          Track queued, running, failed, and dead-letter verification jobs, stage traces, evidence retrieval failures, and safe administrative retries.
        </p>
      </header>

      <PipelineMonitor
        initialOverview={JSON.parse(JSON.stringify(overview))}
        initialJobs={JSON.parse(JSON.stringify(jobsData))}
      />
    </div>
  );
}
