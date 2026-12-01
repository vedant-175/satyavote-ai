"use client";

import React, { useState, useEffect, useMemo } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";

export function VerdictChart({ data = [] }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = useMemo(
    () =>
      (data || [])
        .filter((item) => item.count > 0)
        .map((item) => ({
          name: `${item.label} (${item.count})`,
          label: item.label,
          value: item.count,
          color: item.color,
        })),
    [data]
  );

  if (!mounted) {
    return <div className="h-68 w-full" aria-hidden="true" />;
  }

  if (chartData.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs sm:text-sm text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg px-4 text-center">
        No published verdict data is available yet.
      </div>
    );
  }

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] px-3 py-2 rounded-md text-xs space-y-0.5">
          <p className="font-semibold text-[#F1F0E8]">{d.label}</p>
          <p className="text-[#B9BBAF]">
            Claims: <span className="text-[#F1F0E8] font-mono font-semibold">{d.value}</span>
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="45%"
            innerRadius={52}
            outerRadius={82}
            paddingAngle={3}
            dataKey="value"
            animationDuration={350}
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} stroke="#252A24" strokeWidth={2} />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
          <Legend
            verticalAlign="bottom"
            height={40}
            formatter={(value) => <span className="text-xs text-[#F1F0E8]">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
