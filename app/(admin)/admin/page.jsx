import Link from "next/link";
import { requireAdmin } from "@/lib/security/rbac";
import { getAdminDashboardData } from "@/lib/admin/service";
import { AdminStatCard } from "@/components/admin/AdminStatCard";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { AdminCharts } from "@/components/admin/AdminCharts";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const [, data] = await Promise.all([requireAdmin(), getAdminDashboardData()]);
  const m = data.metrics;
  const recent = data.recentActivity;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#454D3E] pb-5">
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
            Platform Operations &amp; Oversight
          </p>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#F1F0E8]">
            Admin Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-[#F1F0E8]/90">
            Live database metrics excluding demo records. Human reviewers retain sole claim adjudication authority.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/admin/users"
            className="px-3 py-2 rounded-lg bg-[#252A24] hover:bg-[#2D332C] border border-[#454D3E] text-[#F1F0E8]"
          >
            Manage Users
          </Link>
          <Link
            href="/admin/monitoring"
            className="px-3 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] font-semibold"
          >
            Pipeline Monitor
          </Link>
        </div>
      </header>

      {/* 12 Real Database Metrics */}
      <section aria-label="Administrative metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminStatCard
          label="Total Registered Users"
          value={m.totalUsers}
          subtext={`${m.activeUsers} active • ${m.suspendedUsers} suspended`}
          href="/admin/users"
        />
        <AdminStatCard
          label="Total Submitters"
          value={m.totalSubmitters}
          subtext="Citizen submitter accounts"
          href="/admin/users?role=SUBMITTER"
        />
        <AdminStatCard
          label="Total Reviewers"
          value={m.totalReviewers}
          subtext={`${m.activeReviewers} active reviewer account(s)`}
          accent="green"
          href="/admin/reviewers"
        />
        <AdminStatCard
          label="Total Administrators"
          value={m.totalAdmins}
          subtext="Privileged portal administrators"
          accent="amber"
          href="/admin/roles"
        />

        <AdminStatCard
          label="Total Submissions"
          value={m.totalSubmissions}
          subtext="Non-demo public & private submissions"
          href="/admin/submissions"
        />
        <AdminStatCard
          label="Total Extracted Claims"
          value={m.totalClaims}
          subtext="Atomic claims extracted"
          href="/admin/submissions"
        />
        <AdminStatCard
          label="Pending Reviews"
          value={m.pendingReviews}
          subtext="Awaiting reviewer adjudication"
          accent="amber"
          href="/admin/submissions?status=AI_SUGGESTED"
        />
        <AdminStatCard
          label="Published Claims"
          value={m.publishedClaims}
          subtext="Reviewer-approved public reports"
          accent="green"
          href="/admin/submissions?status=PUBLISHED"
        />

        <AdminStatCard
          label="Rejected Submissions"
          value={m.rejectedSubmissions}
          subtext="Off-topic or intake-rejected"
          accent="red"
          href="/admin/submissions?status=REJECTED"
        />
        <AdminStatCard
          label="Pipeline Failures"
          value={m.pipelineFailures}
          subtext="Submissions in FAILED state"
          accent="red"
          href="/admin/monitoring"
        />
        <AdminStatCard
          label="Evidence Failures"
          value={m.evidenceRetrievalFailures}
          subtext="FETCH_FAILED / DISCOVERED_UNRETRIEVED"
          accent="red"
          href="/admin/monitoring"
        />
        <AdminStatCard
          label="Active Reviewers"
          value={m.activeReviewers}
          subtext="Non-suspended REVIEWER accounts"
          accent="green"
          href="/admin/reviewers"
        />
      </section>

      {/* Visualizations */}
      <AdminCharts charts={data.charts} />

      {/* Recent Activity Feeds */}
      <section aria-label="Recent platform activity" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Submissions */}
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
              Recent Submissions
            </h2>
            <Link href="/admin/submissions" className="text-xs text-[#A3D995] hover:underline">
              View All
            </Link>
          </div>
          {recent.submissions.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No recent submissions recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {recent.submissions.map((s) => (
                <li
                  key={s.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Link
                      href={`/admin/submissions/${s.id}`}
                      className="text-[#F1F0E8] hover:text-[#A3D995] font-medium block truncate"
                    >
                      {s.preview}
                    </Link>
                    <span className="font-mono text-[11px] text-[#B9BBAF]">
                      {s.type} &middot; {s.claimCount} claim(s) &middot;{" "}
                      {new Date(s.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <AdminStatusBadge value={s.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Review Actions */}
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
              Recent Review Actions
            </h2>
            <Link href="/admin/reviewers" className="text-xs text-[#A3D995] hover:underline">
              Reviewers
            </Link>
          </div>
          {recent.reviewActions.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No recent review actions recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {recent.reviewActions.map((ra) => (
                <li
                  key={ra.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-[#F1F0E8] truncate">{ra.claimPreview}</p>
                    <span className="font-mono text-[11px] text-[#B9BBAF]">
                      {ra.reviewer?.name || ra.reviewer?.email} &middot;{" "}
                      {new Date(ra.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <AdminStatusBadge value={ra.action} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Role Changes & Admin Events */}
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
              Recent Role &amp; Admin Events
            </h2>
            <Link href="/admin/audit-logs" className="text-xs text-[#A3D995] hover:underline">
              Audit Logs
            </Link>
          </div>
          {recent.adminEvents.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No recent administrative events recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {recent.adminEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[#A3D995] block">{ev.event}</span>
                    <span className="font-mono text-[11px] text-[#B9BBAF]">
                      {ev.entity} #{ev.entityId?.slice(0, 10)} &middot;{" "}
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <AdminStatusBadge value={ev.entity} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Pipeline Failures */}
        <div className="p-5 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-3">
          <div className="flex items-center justify-between border-b border-[#454D3E] pb-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
              Recent Pipeline Failures
            </h2>
            <Link href="/admin/monitoring" className="text-xs text-[#A3D995] hover:underline">
              Monitoring
            </Link>
          </div>
          {recent.pipelineFailures.length === 0 ? (
            <p className="text-xs text-[#B9BBAF] py-4">No recent failed or dead-letter jobs.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {recent.pipelineFailures.map((job) => (
                <li
                  key={job.id}
                  className="p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Link
                      href={`/admin/submissions/${job.submissionId}`}
                      className="font-mono text-[#F1F0E8] hover:text-[#A3D995] block"
                    >
                      Job #{job.id.slice(0, 10)} &middot; Sub #{job.submissionId.slice(0, 10)}
                    </Link>
                    <p className="text-[11px] text-[#F08C8C] truncate">
                      {job.lastError || "Pipeline error recorded."}
                    </p>
                  </div>
                  <AdminStatusBadge value={job.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
