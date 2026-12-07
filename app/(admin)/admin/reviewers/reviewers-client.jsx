"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye, Pencil } from "lucide-react";
import { AdminStatCard } from "@/components/admin/AdminStatCard";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { AdminFilter } from "@/components/admin/AdminFilter";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { UserEditDialog } from "@/components/admin/UserEditDialog";

const STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "ACTIVE", label: "ACTIVE" },
  { value: "SUSPENDED", label: "SUSPENDED" },
];

export function ReviewersClient({ initialData, currentAdminId }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);
  const [editTarget, setEditTarget] = useState(null);

  const fetchReviewers = async (overrides = {}) => {
    const nextSearch = overrides.search !== undefined ? overrides.search : search;
    const nextStatus = overrides.status !== undefined ? overrides.status : status;
    const nextPage = overrides.page !== undefined ? overrides.page : 1;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        status: nextStatus,
        page: String(nextPage),
        limit: "20",
      });
      if (nextSearch.trim()) params.set("search", nextSearch.trim());

      const res = await fetch(`/api/admin/reviewers?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to fetch reviewers.");
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch reviewers.");
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      key: "reviewer",
      label: "Reviewer",
      render: (row) => (
        <div>
          <Link
            href={`/admin/reviewers/${row.id}`}
            className="text-xs sm:text-sm font-medium text-[#F1F0E8] hover:text-[#A3D995] hover:underline block"
          >
            {row.name || "Unnamed Reviewer"}
          </Link>
          <span className="text-[11px] font-mono text-[#B9BBAF]">{row.email}</span>
        </div>
      ),
    },
    {
      key: "status",
      label: "Account Status",
      render: (row) => <AdminStatusBadge value={row.status} />,
    },
    {
      key: "totalReviews",
      label: "Total Actions",
      render: (row) => <span className="font-mono text-xs text-[#F1F0E8]">{row.totalReviews}</span>,
    },
    {
      key: "breakdown",
      label: "Approve / Override / Escalate",
      render: (row) => (
        <span className="font-mono text-xs text-[#B9BBAF]">
          <span className="text-[#A3D995]">{row.approvedCount}</span> /{" "}
          <span className="text-[#F0B873]">{row.overriddenCount}</span> /{" "}
          <span className="text-[#F08C8C]">{row.escalatedCount}</span>
        </span>
      ),
    },
    {
      key: "lastActivityAt",
      label: "Last Review Activity",
      render: (row) => (
        <span className="text-xs font-mono text-[#B9BBAF]">
          {row.lastActivityAt ? new Date(row.lastActivityAt).toLocaleString() : "No actions yet"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/reviewers/${row.id}`}
            className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Details</span>
          </Link>
          <button
            type="button"
            onClick={() => setEditTarget({ ...row, role: "REVIEWER" })}
            className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#A3D995] inline-flex items-center gap-1 cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <AdminStatCard
          label="Total Accredited Reviewers"
          value={data?.total ?? 0}
          subtext="Accounts currently assigned REVIEWER role"
        />
        <AdminStatCard
          label="Pending Queue Workload"
          value={data?.pendingWorkload ?? 0}
          accent={(data?.pendingWorkload ?? 0) > 0 ? "amber" : "green"}
          subtext="Claims in AI_SUGGESTED / IN_REVIEW / ESCALATED states"
        />
      </div>

      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-wrap items-center gap-3">
        <AdminSearch
          value={search}
          onChange={(val) => {
            setSearch(val);
            if (!val) fetchReviewers({ search: "", page: 1 });
          }}
          onSubmit={() => fetchReviewers({ page: 1 })}
          placeholder="Search reviewer name or email..."
          ariaLabel="Search reviewers"
        />

        <AdminFilter
          id="reviewer-status-filter"
          label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(val) => {
            setStatus(val);
            fetchReviewers({ status: val, page: 1 });
          }}
        />

        <button
          type="button"
          onClick={() => fetchReviewers({ page: 1 })}
          className="px-3.5 py-2 rounded-lg bg-[#788766] hover:bg-[#899A75] text-xs font-medium text-[#151814] cursor-pointer transition-colors"
        >
          Search
        </button>
      </div>

      <AdminDataTable
        columns={columns}
        rows={data?.reviewers || []}
        loading={loading}
        error={error}
        emptyMessage="No reviewer accounts match the current filters."
        onRetry={() => fetchReviewers({ page: data?.page || 1 })}
      />

      <AdminPagination
        page={data?.page || 1}
        totalPages={data?.totalPages || 1}
        total={data?.total || 0}
        disabled={loading}
        onPageChange={(nextPage) => fetchReviewers({ page: nextPage })}
      />

      <UserEditDialog
        open={Boolean(editTarget)}
        targetUser={editTarget}
        currentAdminId={currentAdminId}
        onClose={() => setEditTarget(null)}
        onSuccess={async (updated) => {
          setBanner(`Updated details for ${updated.name || updated.email} (${updated.email}).`);
          setEditTarget(null);
          await fetchReviewers({ page: data?.page || 1 });
        }}
      />
    </div>
  );
}
