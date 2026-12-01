"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";

function formatShortCategory(label) {
  if (!label) return "General";
  if (label === "EVM & Voting Technology") return "EVM & Tech";
  if (label === "Voter Identification & Rolls") return "Voter ID & Rolls";
  if (label === "Polling Station Guidelines") return "Polling Rules";
  if (label === "General Election Information") return "General Info";
  return label.length > 18 ? label.slice(0, 16) + "…" : label;
}

export function TopicChart({ data = [] }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = useMemo(
    () =>
      (data || [])
        .filter((item) => item.count > 0)
        .map((item) => ({
          fullName: item.category,
          shortName: formatShortCategory(item.category),
          count: item.count,
        })),
    [data]
  );

  if (!mounted) {
    return <div className="h-68 w-full" aria-hidden="true" />;
  }

  if (chartData.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs sm:text-sm text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg px-4 text-center">
        No category data is available yet.
      </div>
    );
  }

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] px-3 py-2 rounded-md text-xs space-y-0.5 max-w-xs">
          <p className="font-semibold text-[#F1F0E8]">{d.fullName}</p>
          <p className="text-[#B9BBAF]">
            Published claims: <span className="text-[#A3D995] font-mono font-semibold">{d.count}</span>
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 12, right: 12, left: -18, bottom: 20 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" vertical={false} />
          <XAxis
            dataKey="shortName"
            stroke="#B9BBAF"
            fontSize={11}
            tickLine={false}
            interval={0}
          />
          <YAxis stroke="#B9BBAF" fontSize={11} allowDecimals={false} tickLine={false} />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "#2E352D", opacity: 0.4 }} />
          <Bar dataKey="count" fill="#788766" radius={[4, 4, 0, 0]} maxBarSize={56} animationDuration={350} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
