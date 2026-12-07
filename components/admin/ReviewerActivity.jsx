"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { AdminStatCard } from "./AdminStatCard";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { UserEditDialog } from "./UserEditDialog";

export function ReviewerActivity({ detail: initialDetail, currentAdminId }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initialDetail);
  const [editOpen, setEditOpen] = useState(false);
  const [banner, setBanner] = useState(null);
  const reviewer = detail?.reviewer;
  const stats = detail?.stats;

  if (!reviewer) {
    return (
      <div className="p-6 rounded-xl bg-[#252A24] border border-[#454D3E] text-xs text-[#B9BBAF]">
        Reviewer account not found.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/reviewers"
          className="inline-flex items-center gap-1.5 text-xs text-[#F1F0E8]/90 hover:text-[#F1F0E8] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Reviewers</span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-xs font-semibold text-[#A3D995] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Details</span>
          </button>
          <AdminStatusBadge value={reviewer.role} />
          <AdminStatusBadge value={reviewer.status} />
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-lg bg-[#1E2E1C] border border-[#375231] text-xs text-[#A3D995]">
          {banner}
        </div>
      )}

      <section className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-2">
        <h1 className="text-xl font-serif font-bold text-[#F1F0E8]">
          {reviewer.name || "Reviewer"}
        </h1>
        <p className="text-xs font-mono text-[#B9BBAF]">
          {reviewer.email} &middot; Registered {new Date(reviewer.createdAt).toLocaleDateString()}
        </p>
        <p className="text-[11px] text-[#B9BBAF] pt-1">
          Operational workload metrics reflect recorded reviewer action volume only and do not evaluate verdict quality or accuracy.
        </p>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <AdminStatCard label="Total Reviews" value={stats?.totalReviews ?? 0} />
        <AdminStatCard label="Approved Claims" value={stats?.approvedCount ?? 0} accent="green" />
        <AdminStatCard label="Overridden Claims" value={stats?.overriddenCount ?? 0} accent="amber" />
        <AdminStatCard label="Escalated Claims" value={stats?.escalatedCount ?? 0} accent="red" />
        <AdminStatCard
          label="Avg Review Turnaround"
          value={stats?.avgReviewTimeMinutes !== null ? `${stats.avgReviewTimeMinutes}m` : "N/A"}
          subtext="Published claims by this reviewer"
        />
        <AdminStatCard
          label="Pending Platform Workload"
          value={stats?.pendingWorkload ?? 0}
          subtext="AI_SUGGESTED / IN_REVIEW / ESCALATED"
        />
      </div>

      {/* Activity By Date */}
      <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2">
          Review Activity by Date
        </h2>
        {(!detail.activityByDate || detail.activityByDate.length === 0) ? (
          <p className="text-xs text-[#B9BBAF]">No review dates recorded.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {detail.activityByDate.map((d) => (
              <div
                key={d.date}
                className="px-3 py-1.5 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs font-mono"
              >
                <span className="text-[#B9BBAF]">{d.date}:</span>{" "}
                <strong className="text-[#A3D995]">{d.count}</strong>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Review Actions History */}
      <section className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8] border-b border-[#454D3E] pb-2">
          Adjudication History ({detail.actions?.length || 0})
        </h2>
        {(!detail.actions || detail.actions.length === 0) ? (
          <p className="text-xs text-[#B9BBAF]">No adjudication actions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#454D3E] text-[#B9BBAF] font-mono uppercase text-[11px]">
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2 pr-4">Claim</th>
                  <th className="py-2 pr-4">Verdict Transition</th>
                  <th className="py-2 pr-4">Note</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#454D3E]/60">
                {detail.actions.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-4">
                      <AdminStatusBadge value={a.action} />
                    </td>
                    <td className="py-2.5 pr-4 max-w-sm">
                      {a.claim?.submissionId ? (
                        <Link
                          href={`/admin/submissions/${a.claim.submissionId}`}
                          className="text-[#A3D995] hover:underline line-clamp-2"
                        >
                          {a.claim.text}
                        </Link>
                      ) : (
                        <span className="text-[#F1F0E8]">{a.claimId}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#B9BBAF] whitespace-nowrap">
                      {a.fromVerdict || "NONE"} &rarr; {a.toVerdict || "NONE"}
                    </td>
                    <td className="py-2.5 pr-4 text-[#B9BBAF] max-w-xs truncate">{a.note || "—"}</td>
                    <td className="py-2.5 font-mono text-[#B9BBAF] whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UserEditDialog
        open={editOpen}
        targetUser={reviewer}
        currentAdminId={currentAdminId}
        onClose={() => setEditOpen(false)}
        onSuccess={(updated) => {
          setDetail((prev) => ({
            ...prev,
            reviewer: {
              ...prev.reviewer,
              name: updated.name,
              email: updated.email,
              role: updated.role,
              status: updated.status,
            },
          }));
          setBanner(`Updated details for ${updated.name || updated.email}.`);
          setEditOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
