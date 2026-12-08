"use client";

import { useState, useCallback, useRef } from "react";
import Link from "next/link";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { AdminFilter } from "@/components/admin/AdminFilter";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { RoleChangeDialog } from "@/components/admin/RoleChangeDialog";
import { UserEditDialog } from "@/components/admin/UserEditDialog";
import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function UsersClient({ initialData, currentAdminId, initialRole = "ALL" }) {
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState(initialRole);
  const [status, setStatus] = useState("ALL");
  const [sort, setSort] = useState("createdAt");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const tableLoader = useTimedLoading({ allowSupersede: true });
  const runTableRef = tableLoader.run;
  const reqSeqRef = useRef(0);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [editTarget, setEditTarget] = useState(null);
  const [roleTarget, setRoleTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const statusLoader = useTimedLoading();
  const [statusError, setStatusError] = useState(null);

  const fetchUsers = useCallback(
    async (overrides = {}) => {
      const seq = ++reqSeqRef.current;
      const q = {
        search: overrides.search ?? search,
        role: overrides.role ?? role,
        status: overrides.status ?? status,
        sort: overrides.sort ?? sort,
        dateFrom: overrides.dateFrom ?? dateFrom,
        dateTo: overrides.dateTo ?? dateTo,
        page: overrides.page ?? 1,
      };
      setError(null);
      try {
        const outcome = await runTableRef(async () => {
          const params = new URLSearchParams({
            role: q.role,
            status: q.status,
            sort: q.sort,
            order: q.sort === "name" || q.sort === "email" ? "asc" : "desc",
            page: String(q.page),
            limit: "20",
          });
          if (q.search.trim()) params.set("search", q.search.trim());
          if (q.dateFrom) params.set("dateFrom", q.dateFrom);
          if (q.dateTo) params.set("dateTo", q.dateTo);

          const res = await fetch(`/api/admin/users?${params.toString()}`);
          if (!res.ok) throw new Error("Failed to load user directory.");
          return res.json();
        });
        if (!outcome || seq !== reqSeqRef.current) return;
        setData(outcome.data);
      } catch (err) {
        if (seq === reqSeqRef.current) {
          setError(err instanceof Error ? err.message : "Failed to fetch users.");
        }
      }
    },
    [search, role, status, sort, dateFrom, dateTo, runTableRef]
  );

  const handleStatusConfirm = async (reason) => {
    if (!statusTarget || statusLoader.isPending) return;
    const nextStatus = statusTarget.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setStatusError(null);
    try {
      const outcome = await statusLoader.run(async () => {
        const res = await fetch(`/api/admin/users/${statusTarget.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus, reason }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Unable to update status." };
        }
        return { ok: true };
      });
      if (!outcome) return;
      if (outcome.error) {
        setStatusError(outcome.error);
        return;
      }
      setBanner(`Updated ${statusTarget.email} status to ${nextStatus}.`);
      setStatusTarget(null);
      await fetchUsers({ page: data?.page || 1 });
    } catch {
      setStatusError("Network error updating user status.");
    }
  };

  const columns = [
    {
      key: "name",
      label: "User",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/admin/users/${row.id}`}
            className="font-semibold text-[#F1F0E8] hover:text-[#A3D995] hover:underline block"
          >
            {row.name || "Unnamed User"}
          </Link>
          <span className="font-mono text-xs text-[#B9BBAF] block">{row.email}</span>
        </div>
      ),
    },
    {
      key: "role",
      label: "Role",
      render: (row) => <AdminStatusBadge value={row.role} />,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <AdminStatusBadge value={row.status} />,
    },
    {
      key: "activity",
      label: "Submissions / Reviews",
      render: (row) => (
        <span className="font-mono text-xs text-[#B9BBAF]">
          {row.submissionCount} sub &middot; {row.reviewActionCount} rev
        </span>
      ),
    },
    {
      key: "createdAt",
      label: "Registered",
      render: (row) => (
        <div className="font-mono text-xs text-[#B9BBAF] whitespace-nowrap">
          <span>{new Date(row.createdAt).toLocaleDateString()}</span>
          <span className="block text-[10px] text-[#B9BBAF]/70">
            Updated {new Date(row.updatedAt).toLocaleDateString()}
          </span>
        </div>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => {
        const isSelf = row.id === currentAdminId;
        return (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href={`/admin/users/${row.id}`}
              className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#F1F0E8]"
            >
              View
            </Link>
            <button
              type="button"
              onClick={() => setEditTarget(row)}
              className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#A3D995] cursor-pointer"
            >
              Edit
            </button>
            {!isSelf && (
              <>
                <button
                  type="button"
                  onClick={() => setRoleTarget(row)}
                  className="px-2.5 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-[#F0B873] cursor-pointer"
                >
                  Role
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusError(null);
                    setStatusTarget(row);
                  }}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    row.status === "ACTIVE"
                      ? "bg-[#331C1C] border-[#5E2B2B] text-[#F08C8C]"
                      : "bg-[#1E2E1C] border-[#375231] text-[#A3D995]"
                  }`}
                >
                  {row.status === "ACTIVE" ? "Suspend" : "Activate"}
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      {banner && (
        <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995]">
          {banner}
        </div>
      )}

      {/* Search, Filters & Date Range */}
      <div className="p-4 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <AdminSearch
            value={search}
            onChange={setSearch}
            onSubmit={() => fetchUsers({ page: 1 })}
            placeholder="Search users by name, email, or ID..."
          />
          <LoadingButton
            type="button"
            phase={tableLoader.phase}
            loadingText="Searching..."
            stillProcessingText="Still searching..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            onClick={() => fetchUsers({ page: 1 })}
            className="px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>Search</span>
          </LoadingButton>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <AdminFilter
            id="user-role-filter"
            label="Role:"
            value={role}
            onChange={(val) => {
              setRole(val);
              fetchUsers({ role: val, page: 1 });
            }}
            options={[
              { value: "ALL", label: "All Roles" },
              { value: "SUBMITTER", label: "SUBMITTER" },
              { value: "REVIEWER", label: "REVIEWER" },
              { value: "ADMIN", label: "ADMIN" },
            ]}
          />
          <AdminFilter
            id="user-status-filter"
            label="Status:"
            value={status}
            onChange={(val) => {
              setStatus(val);
              fetchUsers({ status: val, page: 1 });
            }}
            options={[
              { value: "ALL", label: "All Statuses" },
              { value: "ACTIVE", label: "ACTIVE" },
              { value: "SUSPENDED", label: "SUSPENDED" },
            ]}
          />
          <AdminFilter
            id="user-sort-select"
            label="Sort:"
            value={sort}
            onChange={(val) => {
              setSort(val);
              fetchUsers({ sort: val, page: 1 });
            }}
            options={[
              { value: "createdAt", label: "Newest Registered" },
              { value: "updatedAt", label: "Recently Updated" },
              { value: "name", label: "Name (A–Z)" },
              { value: "email", label: "Email (A–Z)" },
              { value: "role", label: "Role" },
            ]}
          />
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="date-from" className="text-[#B9BBAF]">
              From:
            </label>
            <input
              id="date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                fetchUsers({ dateFrom: e.target.value, page: 1 });
              }}
              className="px-2 py-1.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs"
            />
            <label htmlFor="date-to" className="text-[#B9BBAF]">
              To:
            </label>
            <input
              id="date-to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                fetchUsers({ dateTo: e.target.value, page: 1 });
              }}
              className="px-2 py-1.5 rounded bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] text-xs"
            />
          </div>
        </div>
      </div>

      <AdminDataTable
        columns={columns}
        rows={data?.users || []}
        loading={tableLoader.isPending}
        loadingPhase={tableLoader.phase}
        error={error}
        emptyMessage="No user accounts match the current filters."
        onRetry={() => fetchUsers({ page: data?.page || 1 })}
      />

      <AdminPagination
        page={data?.page || 1}
        totalPages={data?.totalPages || 1}
        total={data?.total || 0}
        disabled={tableLoader.isPending}
        onPageChange={(p) => fetchUsers({ page: p })}
      />

      <UserEditDialog
        open={Boolean(editTarget)}
        targetUser={editTarget}
        currentAdminId={currentAdminId}
        onClose={() => setEditTarget(null)}
        onSuccess={async (updated) => {
          setBanner(`Updated details for ${updated.name || updated.email} (${updated.email}).`);
          setEditTarget(null);
          await fetchUsers({ page: data?.page || 1 });
        }}
      />

      <RoleChangeDialog
        open={Boolean(roleTarget)}
        targetUser={roleTarget}
        currentAdminId={currentAdminId}
        onClose={() => setRoleTarget(null)}
        onSuccess={async (updated) => {
          setBanner(`Changed ${updated.email} role to ${updated.role}.`);
          setRoleTarget(null);
          await fetchUsers({ page: data?.page || 1 });
        }}
      />

      <AdminConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.status === "ACTIVE" ? "Suspend User Account" : "Reactivate User Account"}
        description={
          statusTarget?.status === "ACTIVE"
            ? `Suspending ${statusTarget?.email} immediately revokes active sessions and prevents login.`
            : `Reactivating ${statusTarget?.email} allows login under role ${statusTarget?.role}.`
        }
        confirmLabel={statusTarget?.status === "ACTIVE" ? "Suspend Account" : "Reactivate Account"}
        loadingText={statusTarget?.status === "ACTIVE" ? "Suspending..." : "Reactivating..."}
        stillProcessingText="Still updating..."
        danger={statusTarget?.status === "ACTIVE"}
        requireReason
        loading={statusLoader.isPending}
        loadingPhase={statusLoader.phase}
        error={statusError}
        onConfirm={handleStatusConfirm}
        onClose={() => setStatusTarget(null)}
      />
    </div>
  );
}
