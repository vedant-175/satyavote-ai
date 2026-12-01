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

export function StateChart({ data = [] }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = useMemo(
    () =>
      (data || [])
        .filter((item) => item.count > 0)
        .slice(0, 8)
        .map((item) => ({
          name: item.jurisdiction,
          count: item.count,
        })),
    [data]
  );

  if (!mounted) {
    return <div className="h-56 w-full" aria-hidden="true" />;
  }

  if (chartData.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-xs sm:text-sm text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg px-4 text-center">
        No jurisdiction data is available yet.
      </div>
    );
  }

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] px-3 py-2 rounded-md text-xs space-y-0.5">
          <p className="font-semibold text-[#F1F0E8]">{d.name}</p>
          <p className="text-[#B9BBAF]">
            Published claims: <span className="text-[#A3D995] font-mono font-semibold">{d.count}</span>
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 8, right: 20, left: 16, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" horizontal={false} />
          <XAxis type="number" stroke="#B9BBAF" fontSize={11} allowDecimals={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="name"
            stroke="#B9BBAF"
            fontSize={12}
            tickLine={false}
            width={90}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "#2E352D", opacity: 0.4 }} />
          <Bar dataKey="count" fill="#788766" radius={[0, 4, 4, 0]} maxBarSize={32} animationDuration={350} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
