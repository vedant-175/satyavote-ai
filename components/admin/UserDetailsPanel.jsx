"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { User, Shield, Ban, CheckCircle2, ArrowLeft, Pencil } from "lucide-react";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { AdminConfirmDialog } from "./AdminConfirmDialog";
import { RoleChangeDialog } from "./RoleChangeDialog";
import { UserEditDialog } from "./UserEditDialog";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";

export function UserDetailsPanel({ initialDetail, currentAdminId }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const statusLoader = useTimedLoading();
  const [statusError, setStatusError] = useState(null);
  const [banner, setBanner] = useState(null);

  const user = detail?.user;
  if (!user) {
    return (
      <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF]">
        User account not found.
      </div>
    );
  }

  const isSelf = currentAdminId === user.id;
  const targetStatus = user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";

  const handleStatusConfirm = async (reason) => {
    if (statusLoader.isPending) return;
    setStatusError(null);
    try {
      const outcome = await statusLoader.run(async () => {
        const res = await fetch(`/api/admin/users/${user.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus, reason }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to update account status." };
        }
        return { data: json.data };
      });

      if (!outcome) return;
      if (outcome.error) {
        setStatusError(outcome.error);
        return;
      }

      setDetail((prev) => ({
        ...prev,
        user: {
          ...prev.user,
          status: outcome.data.status,
          updatedAt: outcome.data.updatedAt,
        },
      }));
      setBanner(`Account status updated to ${outcome.data.status}.`);
      setStatusDialogOpen(false);
      router.refresh();
    } catch {
      setStatusError("Network error updating account status.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs text-[#F1F0E8]/90 hover:text-[#F1F0E8] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Users</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditDialogOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-xs font-semibold text-[#A3D995] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Details</span>
          </button>
          {!isSelf && (
            <>
              <button
                type="button"
                onClick={() => setRoleDialogOpen(true)}
                className="px-3.5 py-2 rounded-lg bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-xs font-semibold text-[#F1F0E8] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-[#F0B873]" />
                <span>Change Role</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusError(null);
                  setStatusDialogOpen(true);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                  user.status === "ACTIVE"
                    ? "bg-[#331C1C] hover:bg-[#472525] border-[#5E2B2B] text-[#F08C8C]"
                    : "bg-[#1E2E1C] hover:bg-[#294026] border-[#375231] text-[#A3D995]"
                }`}
              >
                {user.status === "ACTIVE" ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{user.status === "ACTIVE" ? "Suspend Account" : "Reactivate Account"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995]">
          {banner}
        </div>
      )}

      {/* Profile Header Card */}
      <section className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#454D3E] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#1C211C] border border-[#454D3E] flex items-center justify-center">
              <User className="w-5 h-5 text-[#A3D995]" />
            </div>
            <div>
              <h1 className="text-xl font-serif font-bold text-[#F1F0E8]">
                {user.name || "Unnamed User"}
              </h1>
              <p className="text-xs font-mono text-[#B9BBAF]">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AdminStatusBadge value={user.role} />
            <AdminStatusBadge value={user.status} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[#B9BBAF] block">User ID</span>
            <span className="font-mono text-[#F1F0E8] break-all">{user.id}</span>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[#B9BBAF] block">Registered</span>
            <span className="font-mono text-[#F1F0E8]">
              {new Date(user.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[#B9BBAF] block">Submissions</span>
            <span className="font-mono text-base font-bold text-[#F1F0E8]">
              {user.submissionCount ?? 0}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E]">
            <span className="text-[#B9BBAF] block">Review Actions</span>
            <span className="font-mono text-base font-bold text-[#A3D995]">
              {user.reviewActionCount ?? 0}
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Submission History */}
        <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2.5">
            Submission History
          </h2>
          {detail.submissions?.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No submissions recorded for this account.</p>
          ) : (
            <ul className="space-y-2.5">
              {detail.submissions.map((s) => (
                <li
                  key={s.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <Link
                      href={`/admin/submissions/${s.id}`}
                      className="font-mono text-[#A3D995] hover:underline block"
                    >
                      #{s.id.slice(0, 10)} &middot; {s.type}
                    </Link>
                    <p className="text-[#F1F0E8] truncate">
                      {s.rawText || s.url || "Image Upload"}
                    </p>
                    <span className="text-[11px] text-[#B9BBAF]">
                      {s.claimCount} claim(s) &middot; {new Date(s.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <AdminStatusBadge value={s.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Review History */}
        <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2.5">
            Review Activity
          </h2>
          {detail.reviewActions?.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No reviewer adjudications recorded for this user.</p>
          ) : (
            <ul className="space-y-2.5">
              {detail.reviewActions.map((ra) => (
                <li
                  key={ra.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <AdminStatusBadge value={ra.action} />
                    <span className="text-[11px] font-mono text-[#B9BBAF]">
                      {new Date(ra.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[#F1F0E8] line-clamp-2">{ra.claim?.text || ra.claimId}</p>
                  {ra.note && <p className="text-[#B9BBAF] italic">&ldquo;{ra.note}&rdquo;</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Audit Activity */}
      <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2.5">
          Recent Related Audit Events
        </h2>
        {detail.auditLogs?.length === 0 ? (
          <p className="text-xs text-[#B9BBAF] py-4">No audit events recorded for this account.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#454D3E] text-[#B9BBAF] font-mono uppercase text-[11px]">
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#454D3E]/60">
                {detail.auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-4 font-mono text-[#A3D995]">{l.event}</td>
                    <td className="py-2 pr-4 font-mono text-[#B9BBAF]">
                      {l.entity} #{l.entityId?.slice(0, 10)}
                    </td>
                    <td className="py-2 pr-4 font-mono text-[#B9BBAF] whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 font-mono text-[11px] text-[#B9BBAF] break-all">
                      {l.metadata ? JSON.stringify(l.metadata).slice(0, 140) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UserEditDialog
        open={editDialogOpen}
        targetUser={user}
        currentAdminId={currentAdminId}
        onClose={() => setEditDialogOpen(false)}
        onSuccess={(updated) => {
          setDetail((prev) => ({
            ...prev,
            user: {
              ...prev.user,
              name: updated.name,
              email: updated.email,
              role: updated.role,
              status: updated.status,
              updatedAt: updated.updatedAt,
            },
          }));
          setBanner(`Updated account details for ${updated.name || updated.email}.`);
          setEditDialogOpen(false);
          router.refresh();
        }}
      />

      <RoleChangeDialog
        open={roleDialogOpen}
        targetUser={user}
        currentAdminId={currentAdminId}
        onClose={() => setRoleDialogOpen(false)}
        onSuccess={(updated) => {
          setDetail((prev) => ({
            ...prev,
            user: { ...prev.user, role: updated.role, updatedAt: updated.updatedAt },
          }));
          setBanner(`Role updated to ${updated.role}. Previous user sessions were invalidated.`);
          setRoleDialogOpen(false);
          router.refresh();
        }}
      />

      <AdminConfirmDialog
        open={statusDialogOpen}
        title={user.status === "ACTIVE" ? "Suspend User Account" : "Reactivate User Account"}
        description={
          user.status === "ACTIVE"
            ? `Suspending ${user.email} immediately invalidates active sessions and prevents authentication.`
            : `Reactivating ${user.email} restores authentication access under role ${user.role}.`
        }
        confirmLabel={user.status === "ACTIVE" ? "Suspend Account" : "Reactivate Account"}
        loadingText={user.status === "ACTIVE" ? "Suspending..." : "Reactivating..."}
        stillProcessingText="Still updating..."
        danger={user.status === "ACTIVE"}
        requireReason
        loading={statusLoader.isPending}
        loadingPhase={statusLoader.phase}
        error={statusError}
        onConfirm={handleStatusConfirm}
        onClose={() => setStatusDialogOpen(false)}
      />
    </div>
  );
}
