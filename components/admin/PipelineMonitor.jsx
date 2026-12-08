"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { RotateCw, Eye, X } from "lucide-react";
import { AdminStatCard } from "./AdminStatCard";
import { AdminDataTable } from "./AdminDataTable";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { AdminFilter } from "./AdminFilter";
import { AdminPagination } from "./AdminPagination";
import { AdminConfirmDialog } from "./AdminConfirmDialog";
import { useTimedLoading, useKeyedTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function PipelineMonitor({ initialOverview, initialJobs }) {
  const [overview, setOverview] = useState(initialOverview);
  const [jobsData, setJobsData] = useState(initialJobs);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const jobsLoader = useTimedLoading({ allowSupersede: true });
  const inspectLoader = useKeyedTimedLoading();
  const retryLoader = useTimedLoading();
  const reqSeqRef = useRef(0);
  const [error, setError] = useState(null);

  const [selectedJob, setSelectedJob] = useState(null);
  const [retryTarget, setRetryTarget] = useState(null);
  const [retryError, setRetryError] = useState(null);
  const [banner, setBanner] = useState(null);

  const counts = overview?.counts || {};

  const loadJobs = async (nextStatus = statusFilter, nextPage = 1) => {
    const seq = ++reqSeqRef.current;
    setError(null);
    try {
      const outcome = await jobsLoader.run(async () => {
        const params = new URLSearchParams({
          status: nextStatus,
          page: String(nextPage),
          limit: "20",
        });
        const [jobsRes, ovRes] = await Promise.all([
          fetch(`/api/admin/monitoring/jobs?${params.toString()}`),
          fetch("/api/admin/monitoring"),
        ]);
        if (!jobsRes.ok) throw new Error("Failed to fetch pipeline jobs.");
        const jobsJson = await jobsRes.json();
        const ovJson = ovRes.ok ? await ovRes.json() : null;
        return { jobsJson, ovJson };
      });
      if (!outcome || seq !== reqSeqRef.current) return;
      setJobsData(outcome.jobsJson.data);
      if (outcome.ovJson) {
        setOverview(outcome.ovJson.data);
      }
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load monitoring data.");
      }
    }
  };

  const inspectJob = async (jobId) => {
    if (inspectLoader.isPending(jobId)) return;
    setError(null);
    try {
      const outcome = await inspectLoader.run(jobId, async () => {
        const res = await fetch(`/api/admin/monitoring/jobs/${jobId}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Unable to load job details." };
        }
        return { data: json.data };
      });
      if (!outcome) return;
      if (outcome.error) {
        setError(outcome.error);
        return;
      }
      setSelectedJob(outcome.data);
    } catch {
      setError("Network error while loading job details.");
    }
  };

  const handleConfirmRetry = async () => {
    if (!retryTarget || retryLoader.isPending) return;
    setRetryError(null);
    try {
      const outcome = await retryLoader.run(async () => {
        const res = await fetch(`/api/admin/monitoring/jobs/${retryTarget.id}/retry`, {
          method: "POST",
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Unable to retry job." };
        }
        return { ok: true };
      });

      if (!outcome) return;
      if (outcome.error) {
        setRetryError(outcome.error);
        return;
      }

      setBanner(`Job #${retryTarget.id.slice(0, 10)} re-queued cleanly and audited.`);
      setRetryTarget(null);
      await loadJobs(statusFilter, jobsData?.page || 1);
    } catch {
      setRetryError("Network error while retrying job.");
    }
  };

  const columns = [
    {
      key: "id",
      label: "Job / Submission",
      render: (row) => (
        <div className="space-y-0.5 font-mono text-xs">
          <span className="text-[#F1F0E8] block">Job #{row.id.slice(0, 10)}</span>
          <Link
            href={`/admin/submissions/${row.submissionId}`}
            className="text-[#A3D995] hover:underline block"
          >
            Sub #{row.submissionId.slice(0, 10)}
          </Link>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <AdminStatusBadge value={row.status} />,
    },
    {
      key: "attempts",
      label: "Attempts",
      render: (row) => (
        <span className="font-mono text-xs text-[#F1F0E8]">
          {row.attemptCount} / {row.maxAttempts}
        </span>
      ),
    },
    {
      key: "lastError",
      label: "Last Error Summary",
      render: (row) => (
        <span className="text-xs text-[#B9BBAF] max-w-xs block truncate">
          {row.lastError || "—"}
        </span>
      ),
    },
    {
      key: "updatedAt",
      label: "Updated",
      render: (row) => (
        <span className="font-mono text-xs text-[#B9BBAF] whitespace-nowrap">
          {new Date(row.updatedAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex items-center gap-2">
          <LoadingButton
            type="button"
            phase={inspectLoader.getPhase(row.id)}
            loadingText="Loading..."
            stillProcessingText="Still loading..."
            spinnerClassName="w-3 h-3 text-[#A3D995]"
            contentClassName="inline-flex items-center justify-center gap-1"
            onClick={() => inspectJob(row.id)}
            className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Eye className="w-3 h-3 text-[#A3D995]" />
            <span>Details</span>
          </LoadingButton>
          {["FAILED", "DEAD_LETTER"].includes(row.status) && (
            <button
              type="button"
              onClick={() => {
                setRetryError(null);
                setRetryTarget(row);
              }}
              className="px-2.5 py-1 rounded bg-[#332515] hover:bg-[#47331D] border border-[#5E4425] text-xs text-[#F0B873] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {banner && (
        <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995]">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminStatCard label="Pending Jobs" value={counts.pending ?? 0} />
        <AdminStatCard label="Running Jobs" value={counts.running ?? 0} accent="amber" />
        <AdminStatCard label="Completed Jobs" value={counts.completed ?? 0} accent="green" />
        <AdminStatCard label="Failed / Dead-Letter" value={(counts.failed ?? 0) + (counts.deadLetter ?? 0)} accent="red" subtext={`Failed: ${counts.failed ?? 0} • Dead-letter: ${counts.deadLetter ?? 0}`} />
        <AdminStatCard label="Total Retries" value={counts.totalRetries ?? 0} />
        <AdminStatCard
          label="Avg Step Duration"
          value={counts.avgDurationMs !== null ? `${counts.avgDurationMs} ms` : "N/A"}
        />
        <AdminStatCard label="Evidence Failures" value={counts.evidenceFailures ?? 0} accent="red" />
      </div>

      {/* Jobs Filter & Table */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#252A24] border border-[#454D3E]">
          <AdminFilter
            id="job-status-filter"
            label="Job Status:"
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
              loadJobs(val, 1);
            }}
            options={[
              { value: "ALL", label: "All Statuses" },
              { value: "PENDING", label: "PENDING" },
              { value: "RUNNING", label: "RUNNING" },
              { value: "COMPLETED", label: "COMPLETED" },
              { value: "FAILED", label: "FAILED" },
              { value: "DEAD_LETTER", label: "DEAD_LETTER" },
            ]}
          />
          <LoadingButton
            type="button"
            phase={jobsLoader.phase}
            loadingText="Refreshing..."
            stillProcessingText="Still refreshing..."
            spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            onClick={() => loadJobs(statusFilter, jobsData?.page || 1)}
            className="px-3 py-1.5 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#A3D995]" />
            <span>Refresh Queue</span>
          </LoadingButton>
        </div>

        <AdminDataTable
          columns={columns}
          rows={jobsData?.jobs || []}
          loading={jobsLoader.isPending}
          loadingPhase={jobsLoader.phase}
          error={error}
          emptyMessage="No pipeline jobs match the selected filter."
          onRetry={() => loadJobs(statusFilter, jobsData?.page || 1)}
        />

        <AdminPagination
          page={jobsData?.page || 1}
          totalPages={jobsData?.totalPages || 1}
          total={jobsData?.total || 0}
          disabled={jobsLoader.isPending}
          onPageChange={(p) => loadJobs(statusFilter, p)}
        />
      </div>

      {/* Recent Stage Runs */}
      <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2">
          Recent Pipeline Stage Runs &amp; Evidence Failures
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <span className="font-mono text-[11px] uppercase text-[#B9BBAF] block">
              Recent Pipeline Runs
            </span>
            {(overview?.recentRuns || []).slice(0, 8).map((r) => (
              <div
                key={r.id}
                className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[#F1F0E8] block truncate">
                    {r.step} (#{r.attempt}) &middot; Sub #{r.submissionId.slice(0, 8)}
                  </span>
                  {r.durationMs !== null && (
                    <span className="text-[11px] font-mono text-[#B9BBAF]">
                      {r.durationMs} ms
                    </span>
                  )}
                </div>
                <AdminStatusBadge value={r.status} />
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <span className="font-mono text-[11px] uppercase text-[#B9BBAF] block">
              Recent Evidence Retrieval Failures
            </span>
            {(overview?.evidenceFailures || []).length === 0 ? (
              <p className="text-xs text-[#B9BBAF]">No recent evidence retrieval failures.</p>
            ) : (
              (overview?.evidenceFailures || []).slice(0, 8).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-[#F1F0E8] block truncate">{ev.sourceName}</span>
                    <span className="text-[11px] font-mono text-[#B9BBAF]">
                      HTTP {ev.httpStatus || "N/A"} &middot; Claim #{ev.claimId.slice(0, 8)}
                    </span>
                  </div>
                  <AdminStatusBadge value={ev.retrievalStatus} />
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Job Details Modal */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl p-6 space-y-4 text-[#F1F0E8]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold font-mono">Job #{selectedJob.id}</h3>
                <p className="text-xs text-[#B9BBAF]">
                  Submission #{selectedJob.submissionId} &middot; Provider: {selectedJob.provider}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                aria-label="Close job detail"
                className="text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <AdminStatusBadge value={selectedJob.status} />
              <span className="text-xs font-mono text-[#B9BBAF]">
                Attempts: {selectedJob.attemptCount} / {selectedJob.maxAttempts}
              </span>
            </div>

            {selectedJob.lastError && (
              <div className="p-3 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
                <strong>Last Error:</strong> {selectedJob.lastError}
              </div>
            )}

            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase text-[#B9BBAF]">Stage Runs</span>
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-xs">
                {(selectedJob.submission?.pipelineRuns || []).map((run) => (
                  <div
                    key={run.id}
                    className="p-2.5 rounded bg-[#1C211C] border border-[#454D3E] flex items-center justify-between"
                  >
                    <span className="font-mono">
                      {run.step} (Attempt #{run.attempt})
                    </span>
                    <AdminStatusBadge value={run.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(retryTarget)}
        title="Retry Pipeline Job"
        description={`Re-queue failed job #${retryTarget?.id?.slice(0, 10)} for submission #${retryTarget?.submissionId?.slice(0, 10)}? This action will be recorded in AuditLog.`}
        confirmLabel="Queue Job Retry"
        loadingText="Retrying..."
        stillProcessingText="Still retrying..."
        loading={retryLoader.isPending}
        loadingPhase={retryLoader.phase}
        error={retryError}
        onConfirm={handleConfirmRetry}
        onClose={() => setRetryTarget(null)}
      />
    </div>
  );
}
