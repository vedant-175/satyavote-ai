"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Cell,
} from "recharts";
import { VerdictChart } from "@/components/analytics/verdict-chart";
import { TopicChart } from "@/components/analytics/topic-chart";
import { StateChart } from "@/components/analytics/state-chart";

const STATUS_BAR_COLORS = {
  RECEIVED: "#B9BBAF",
  PROCESSING: "#93C5FD",
  AI_SUGGESTED: "#F0B873",
  IN_REVIEW: "#E5A963",
  ESCALATED: "#F59E0B",
  PUBLISHED: "#86BF78",
  REJECTED: "#E57878",
  FAILED: "#DC2626",
};

export function AdminCharts({ charts }) {
  const timeline = charts?.submissionActivityOverTime || [];
  const statusDist = charts?.submissionStatusDistribution || [];
  const reviewerActivity = charts?.reviewerActivity || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Submission Activity Over Time */}
        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Submission Activity (Last 14 Days)
            </h2>
            <p className="text-xs text-[#B9BBAF]">Daily non-demo submission volume from PostgreSQL</p>
          </div>
          {timeline.every((d) => d.count === 0) ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg bg-[#1C211C]">
              No submissions recorded in the last 14 days.
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 420, height: 230 }}>
                <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" vertical={false} />
                  <XAxis dataKey="label" stroke="#B9BBAF" tick={{ fontSize: 11, fill: "#B9BBAF" }} />
                  <YAxis allowDecimals={false} stroke="#B9BBAF" tick={{ fontSize: 11, fill: "#B9BBAF" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1C211C",
                      borderColor: "#454D3E",
                      color: "#F1F0E8",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Submissions"
                    stroke="#86BF78"
                    fill="#375231"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Submission Status Distribution */}
        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Submission Status Distribution
            </h2>
            <p className="text-xs text-[#B9BBAF]">Live workflow stage counts across all submissions</p>
          </div>
          {statusDist.every((d) => d.count === 0) ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg bg-[#1C211C]">
              No non-demo submissions found.
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 420, height: 230 }}>
                <BarChart data={statusDist} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" vertical={false} />
                  <XAxis
                    dataKey="status"
                    stroke="#B9BBAF"
                    tick={{ fontSize: 10, fill: "#B9BBAF" }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={45}
                  />
                  <YAxis allowDecimals={false} stroke="#B9BBAF" tick={{ fontSize: 11, fill: "#B9BBAF" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1C211C",
                      borderColor: "#454D3E",
                      color: "#F1F0E8",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" name="Count" radius={[4, 4, 0, 0]}>
                    {statusDist.map((entry) => (
                      <Cell key={entry.status} fill={STATUS_BAR_COLORS[entry.status] || "#86BF78"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 3. Reused Existing Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Claim Verdict Distribution
            </h2>
            <p className="text-xs text-[#B9BBAF]">Published reviewer-adjudicated verdicts</p>
          </div>
          <VerdictChart data={charts?.verdictDistribution || []} />
        </div>

        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Claims by Topic
            </h2>
            <p className="text-xs text-[#B9BBAF]">Topic representation across published fact-checks</p>
          </div>
          <TopicChart data={charts?.claimsByCategory || []} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Claims by State / Jurisdiction
            </h2>
            <p className="text-xs text-[#B9BBAF]">Geographic spread of published claims</p>
          </div>
          <StateChart data={charts?.claimsByState || []} />
        </div>

        {/* 4. Reviewer Activity */}
        <div className="p-5 sm:p-6 rounded-xl bg-[#252A24] border border-[#454D3E] space-y-4">
          <div className="border-b border-[#454D3E] pb-3">
            <h2 className="text-sm sm:text-base font-semibold text-[#F1F0E8]">
              Reviewer Workload Activity
            </h2>
            <p className="text-xs text-[#B9BBAF]">
              Action counts by active reviewer (activity volume only, not quality scoring)
            </p>
          </div>
          {reviewerActivity.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg bg-[#1C211C]">
              No active reviewer activity recorded yet.
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 420, height: 230 }}>
                <BarChart data={reviewerActivity} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" vertical={false} />
                  <XAxis dataKey="name" stroke="#B9BBAF" tick={{ fontSize: 11, fill: "#B9BBAF" }} />
                  <YAxis allowDecimals={false} stroke="#B9BBAF" tick={{ fontSize: 11, fill: "#B9BBAF" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1C211C",
                      borderColor: "#454D3E",
                      color: "#F1F0E8",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="approved" stackId="a" name="Approved" fill="#86BF78" />
                  <Bar dataKey="overridden" stackId="a" name="Overridden" fill="#F0B873" />
                  <Bar dataKey="escalated" stackId="a" name="Escalated" fill="#E57878" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
