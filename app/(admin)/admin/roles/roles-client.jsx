"use client";

import { useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { AdminStatCard } from "@/components/admin/AdminStatCard";
import { AdminDataTable } from "@/components/admin/AdminDataTable";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { RoleChangeDialog } from "@/components/admin/RoleChangeDialog";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";

export function RolesClient({ initialSummary, initialHistory, currentAdminId }) {
  const [summary, setSummary] = useState(initialSummary);
  const [historyData, setHistoryData] = useState(initialHistory);
  const historyLoader = useTimedLoading({ allowSupersede: true });
  const [roleTarget, setRoleTarget] = useState(null);
  const [banner, setBanner] = useState(null);

  const counts = summary?.counts || {
    SUBMITTER: { active: 0, suspended: 0, total: 0 },
    REVIEWER: { active: 0, suspended: 0, total: 0 },
    ADMIN: { active: 0, suspended: 0, total: 0 },
  };

  const refreshRoles = async (histPage = historyData?.page || 1) => {
    const outcome = await historyLoader.run(async () => {
      const [sumRes, histRes] = await Promise.all([
        fetch("/api/admin/roles"),
        fetch(`/api/admin/roles/history?page=${histPage}&limit=15`),
      ]);
      const sumJson = sumRes.ok ? await sumRes.json() : null;
      const histJson = histRes.ok ? await histRes.json() : null;
      return { sumJson, histJson };
    });
    if (!outcome) return;
    if (outcome.sumJson) setSummary(outcome.sumJson.data);
    if (outcome.histJson) setHistoryData(outcome.histJson.data);
  };

  const privilegedCols = [
    {
      key: "email",
      label: "Account",
      render: (row) => (
        <div>
          <Link
            href={`/admin/users/${row.id}`}
            className="font-semibold text-[#F1F0E8] hover:text-[#A3D995] hover:underline block"
          >
            {row.name || "Unnamed User"}
          </Link>
          <span className="font-mono text-xs text-[#B9BBAF]">{row.email}</span>
        </div>
      ),
    },
    {
      key: "role",
      label: "Current Role",
      render: (row) => <AdminStatusBadge value={row.role} />,
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <AdminStatusBadge value={row.status} />,
    },
    {
      key: "actions",
      label: "Manage",
      render: (row) =>
        row.id === currentAdminId ? (
          <span className="text-xs font-mono text-[#B9BBAF]">Current Admin (Self-Locked)</span>
        ) : (
          <button
            type="button"
            onClick={() => setRoleTarget(row)}
            className="px-3 py-1 rounded bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F0B873] inline-flex items-center gap-1 cursor-pointer"
          >
            <Shield className="w-3 h-3" />
            <span>Modify Role</span>
          </button>
        ),
    },
  ];

  const historyCols = [
    {
      key: "event",
      label: "Event",
      render: (row) => <AdminStatusBadge value={row.event} />,
    },
    {
      key: "target",
      label: "Target Account",
      render: (row) => (
        <span className="font-mono text-xs text-[#F1F0E8]">
          {row.metadata?.targetEmail || row.entityId}
        </span>
      ),
    },
    {
      key: "transition",
      label: "Role Change",
      render: (row) => (
        <span className="font-mono text-xs text-[#A3D995]">
          {row.metadata?.oldRole || row.metadata?.previousRole || "?"} &rarr;{" "}
          {row.metadata?.newRole || "ADMIN"}
        </span>
      ),
    },
    {
      key: "reason",
      label: "Reason / Mechanism",
      render: (row) => (
        <span className="text-xs text-[#B9BBAF]">
          {row.metadata?.reason || row.metadata?.mechanism || "—"}
        </span>
      ),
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
  ];

  return (
    <div className="space-y-7">
      {banner && (
        <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995]">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AdminStatCard
          label="Submitters"
          value={counts.SUBMITTER.total}
          subtext={`${counts.SUBMITTER.active} active • ${counts.SUBMITTER.suspended} suspended`}
          href="/admin/users?role=SUBMITTER"
        />
        <AdminStatCard
          label="Reviewers"
          value={counts.REVIEWER.total}
          subtext={`${counts.REVIEWER.active} active • ${counts.REVIEWER.suspended} suspended`}
          accent="green"
          href="/admin/users?role=REVIEWER"
        />
        <AdminStatCard
          label="Administrators"
          value={counts.ADMIN.total}
          subtext={`${counts.ADMIN.active} active • Last active ADMIN protected`}
          accent="amber"
          href="/admin/users?role=ADMIN"
        />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
            Privileged Assignments (ADMIN &amp; REVIEWER)
          </h2>
          <Link href="/admin/users" className="text-xs text-[#A3D995] hover:underline">
            Promote a Submitter from Users Directory &rarr;
          </Link>
        </div>

        <AdminDataTable
          columns={privilegedCols}
          rows={summary?.privilegedUsers || []}
          emptyMessage="No privileged role assignments found."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
          Role Change &amp; Provisioning Audit History
        </h2>
        <AdminDataTable
          columns={historyCols}
          rows={historyData?.history || []}
          loading={historyLoader.isPending}
          loadingPhase={historyLoader.phase}
          emptyMessage="No role changes recorded yet."
        />
        <AdminPagination
          page={historyData?.page || 1}
          totalPages={historyData?.totalPages || 1}
          total={historyData?.total || 0}
          disabled={historyLoader.isPending}
          onPageChange={(p) => refreshRoles(p)}
        />
      </section>

      <RoleChangeDialog
        open={Boolean(roleTarget)}
        targetUser={roleTarget}
        currentAdminId={currentAdminId}
        onClose={() => setRoleTarget(null)}
        onSuccess={async (updated) => {
          setBanner(`Role updated: ${updated.email} is now ${updated.role}.`);
          setRoleTarget(null);
          await refreshRoles(1);
        }}
      />
    </div>
  );
}
