"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye, X } from "lucide-react";
import { AdminDataTable } from "./AdminDataTable";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { AdminPagination } from "./AdminPagination";

function resolveEntityHref(entity, entityId) {
  if (!entityId) return null;
  if (entity === "User") return `/admin/users/${entityId}`;
  if (entity === "Submission") return `/admin/submissions/${entityId}`;
  if (entity === "PipelineJob") return `/admin/monitoring`;
  return null;
}

export function AuditLogTable({
  logs = [],
  total = 0,
  page = 1,
  totalPages = 1,
  loading = false,
  loadingPhase,
  error = null,
  onPageChange,
  onRetry,
}) {
  const [selectedLog, setSelectedLog] = useState(null);

  const columns = [
    {
      key: "event",
      label: "Event",
      render: (row) => (
        <div className="space-y-0.5">
          <span className="font-mono text-xs font-semibold text-[#A3D995] block">{row.event}</span>
          <span className="font-mono text-[10px] text-[#B9BBAF]">#{row.id.slice(0, 10)}</span>
        </div>
      ),
    },
    {
      key: "actor",
      label: "Actor",
      render: (row) => (
        <div className="space-y-0.5">
          <AdminStatusBadge value={row.actorType} />
          {row.actor ? (
            <Link
              href={`/admin/users/${row.actor.id}`}
              className="block text-xs text-[#F1F0E8] hover:text-[#A3D995] hover:underline"
            >
              {row.actor.email}
            </Link>
          ) : row.actorId ? (
            <span className="block text-[11px] font-mono text-[#B9BBAF]">
              #{row.actorId.slice(0, 10)}
            </span>
          ) : (
            <span className="block text-[11px] text-[#B9BBAF]">System</span>
          )}
        </div>
      ),
    },
    {
      key: "entity",
      label: "Target Entity",
      render: (row) => {
        const href = resolveEntityHref(row.entity, row.entityId);
        return (
          <div className="font-mono text-xs">
            <span className="text-[#F1F0E8]">{row.entity}</span>
            {href ? (
              <Link href={href} className="block text-[#A3D995] hover:underline">
                #{row.entityId.slice(0, 12)}
              </Link>
            ) : (
              <span className="block text-[#B9BBAF]">#{row.entityId?.slice(0, 12)}</span>
            )}
          </div>
        );
      },
    },
    {
      key: "createdAt",
      label: "Timestamp",
      render: (row) => (
        <span className="font-mono text-xs text-[#B9BBAF] whitespace-nowrap">
          {new Date(row.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: "inspect",
      label: "Metadata",
      render: (row) => (
        <button
          type="button"
          onClick={() => setSelectedLog(row)}
          className="px-2.5 py-1 rounded-md bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-1 cursor-pointer"
        >
          <Eye className="w-3 h-3 text-[#A3D995]" />
          <span>Inspect</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <AdminDataTable
        columns={columns}
        rows={logs}
        loading={loading}
        loadingPhase={loadingPhase}
        error={error}
        emptyMessage="No audit log entries match the selected filters."
        onRetry={onRetry}
      />

      <AdminPagination
        page={page}
        totalPages={totalPages}
        total={total}
        disabled={loading}
        onPageChange={onPageChange}
      />

      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl p-6 space-y-4 text-[#F1F0E8]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="audit-detail-title" className="text-base font-semibold font-mono text-[#A3D995]">
                  {selectedLog.event}
                </h3>
                <p className="text-xs text-[#B9BBAF]">
                  Audit ID #{selectedLog.id} &middot; {new Date(selectedLog.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Close audit detail"
                className="text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
                <span className="text-[#B9BBAF] block">Actor</span>
                <span className="font-mono text-[#F1F0E8]">
                  {selectedLog.actorType} {selectedLog.actor?.email || selectedLog.actorId || ""}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
                <span className="text-[#B9BBAF] block">Entity</span>
                <span className="font-mono text-[#F1F0E8]">
                  {selectedLog.entity} #{selectedLog.entityId}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase text-[#B9BBAF]">
                Sanitized Metadata (Read-Only)
              </span>
              <pre className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs font-mono text-[#F1F0E8] overflow-x-auto max-h-64">
                {JSON.stringify(selectedLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
