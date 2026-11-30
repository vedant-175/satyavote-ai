"use client";

import React, { useState, useEffect } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { useLanguage } from "@/lib/i18n/context";

export function VerdictChart({ data = [] }) {
  const [mounted, setMounted] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-[#B9BBAF]">
        Loading chart...
      </div>
    );
  }

  const chartData = data.map((item) => ({
    name: t.verdicts[item.verdict]?.label || item.verdict,
    rawVerdict: item.verdict,
    value: item.count,
    percentage: item.percentage,
    color: item.color,
  }));

  const total = chartData.reduce((acc, curr) => acc + curr.value, 0);

  if (total === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg">
        No published claims to analyze yet.
      </div>
    );
  }

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] p-2.5 rounded-lg shadow-md text-xs space-y-1">
          <p className="font-bold text-[#F1F0E8]">{d.name}</p>
          <p className="text-[#B9BBAF]">
            Count: <span className="text-[#F1F0E8] font-mono font-semibold">{d.value}</span> ({d.percentage}%)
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
            cy="50%"
            innerRadius={55}
            outerRadius={85}
            paddingAngle={4}
            dataKey="value"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} stroke="#252A24" strokeWidth={2} />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
          <Legend
            verticalAlign="bottom"
            height={36}
            formatter={(value) => <span className="text-xs text-[#F1F0E8]">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
