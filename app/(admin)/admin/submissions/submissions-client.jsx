"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { AdminFilter } from "@/components/admin/AdminFilter";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

const STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "RECEIVED", label: "RECEIVED" },
  { value: "PROCESSING", label: "PROCESSING" },
  { value: "AI_SUGGESTED", label: "AI_SUGGESTED" },
  { value: "IN_REVIEW", label: "IN_REVIEW" },
  { value: "ESCALATED", label: "ESCALATED" },
  { value: "PUBLISHED", label: "PUBLISHED" },
  { value: "REJECTED", label: "REJECTED" },
  { value: "FAILED", label: "FAILED" },
];

const TYPE_OPTIONS = [
  { value: "ALL", label: "All Types" },
  { value: "TEXT", label: "TEXT" },
  { value: "LINK", label: "LINK" },
  { value: "IMAGE", label: "IMAGE" },
];

export function SubmissionsClient({ initialData, initialStatus = "ALL", initialType = "ALL" }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [type, setType] = useState(initialType);
  const [topic, setTopic] = useState("");
  const tableLoader = useTimedLoading({ allowSupersede: true });
  const reqSeqRef = useRef(0);
  const [error, setError] = useState(null);

  const fetchSubmissions = async (overrides = {}) => {
    const seq = ++reqSeqRef.current;
    const nextSearch = overrides.search !== undefined ? overrides.search : search;
    const nextStatus = overrides.status !== undefined ? overrides.status : status;
    const nextType = overrides.type !== undefined ? overrides.type : type;
    const nextTopic = overrides.topic !== undefined ? overrides.topic : topic;
    const nextPage = overrides.page !== undefined ? overrides.page : 1;

    setError(null);
    try {
      const outcome = await tableLoader.run(async () => {
        const params = new URLSearchParams({
          status: nextStatus,
          type: nextType,
          page: String(nextPage),
          limit: "20",
        });
        if (nextSearch.trim()) params.set("search", nextSearch.trim());
        if (nextTopic.trim()) params.set("topic", nextTopic.trim());

        const res = await fetch(`/api/admin/submissions?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to fetch submissions.");
        return json;
      });
      if (!outcome || seq !== reqSeqRef.current) return;
      setData(outcome.data);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setError(err instanceof Error ? err.message : "Failed to fetch submissions.");
      }
    }
  };

  const columns = [
    {
      key: "id",
      label: "Submission",
      render: (row) => (
        <div className="space-y-0.5 max-w-xs">
          <Link
            href={`/admin/submissions/${row.id}`}
            className="font-mono text-xs text-[#A3D995] hover:underline block"
          >
            #{row.id.slice(0, 12)}
          </Link>
          <p className="text-xs text-[#B9BBAF] truncate" title={row.preview}>
            {row.preview || "No text preview"}
          </p>
        </div>
      ),
    },
    {
      key: "type",
      label: "Type",
      render: (row) => <AdminStatusBadge value={row.type} />,
    },
    {
      key: "submitter",
      label: "Submitter",
      render: (row) =>
        row.submitter ? (
          <Link
            href={`/admin/users/${row.submitter.id}`}
            className="text-xs text-[#F1F0E8] hover:text-[#A3D995] hover:underline"
          >
            {row.submitter.email}
          </Link>
        ) : (
          <span className="text-xs text-[#B9BBAF]">Anonymous / Public</span>
        ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => (
        <div className="flex flex-col gap-1">
          <AdminStatusBadge value={row.status} />
          {row.latestJobStatus && (
            <span className="text-[10px] font-mono text-[#B9BBAF]">
              Job: {row.latestJobStatus}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "claimCount",
      label: "Claims / Topic",
      render: (row) => (
        <div className="space-y-0.5">
          <span className="font-mono text-xs text-[#F1F0E8] block">{row.claimCount} claim(s)</span>
          {row.primaryTopic && (
            <span className="text-[11px] text-[#B9BBAF] block">{row.primaryTopic}</span>
          )}
        </div>
      ),
    },
    {
      key: "createdAt",
      label: "Submitted",
      render: (row) => (
        <span className="text-xs font-mono text-[#B9BBAF]">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <Link
          href={`/admin/submissions/${row.id}`}
          className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] inline-flex items-center gap-1"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Inspect</span>
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] flex flex-wrap items-center gap-3">
        <AdminSearch
          value={search}
          onChange={(val) => {
            setSearch(val);
            if (!val) fetchSubmissions({ search: "", page: 1 });
          }}
          onSubmit={() => fetchSubmissions({ page: 1 })}
          placeholder="Search ID, content, URL, or submitter email..."
          ariaLabel="Search submissions"
        />

        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              fetchSubmissions({ page: 1 });
            }
          }}
          placeholder="Topic filter..."
          aria-label="Filter by election topic"
          className="w-40 px-2.5 py-2 text-xs rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/60 focus:outline-none focus:border-[#788766]"
        />

        <AdminFilter
          id="submission-status-filter"
          label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(val) => {
            setStatus(val);
            fetchSubmissions({ status: val, page: 1 });
          }}
        />

        <AdminFilter
          id="submission-type-filter"
          label="Type"
          value={type}
          options={TYPE_OPTIONS}
          onChange={(val) => {
            setType(val);
            fetchSubmissions({ type: val, page: 1 });
          }}
        />

        <LoadingButton
          type="button"
          phase={tableLoader.phase}
          loadingText="Applying..."
          stillProcessingText="Still loading..."
          spinnerClassName="w-3.5 h-3.5"
          contentClassName="inline-flex items-center justify-center gap-1.5"
          onClick={() => fetchSubmissions({ page: 1 })}
          className="px-3.5 py-2 rounded-lg bg-[#788766] hover:bg-[#899A75] text-xs font-medium text-[#151814] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <span>Apply</span>
        </LoadingButton>
      </div>

      <AdminDataTable
        columns={columns}
        rows={data?.submissions || []}
        loading={tableLoader.isPending}
        loadingPhase={tableLoader.phase}
        error={error}
        emptyMessage="No submissions match the current filters."
        onRetry={() => fetchSubmissions({ page: data?.page || 1 })}
      />

      <AdminPagination
        page={data?.page || 1}
        totalPages={data?.totalPages || 1}
        total={data?.total || 0}
        disabled={tableLoader.isPending}
        onPageChange={(nextPage) => fetchSubmissions({ page: nextPage })}
      />
    </div>
  );
}
