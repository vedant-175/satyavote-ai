"use client";

import React, { useState, useEffect } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { useLanguage } from "@/lib/i18n/context";

export function StateChart({ data = [] }) {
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

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-[#B9BBAF] border border-dashed border-[#454D3E] rounded-lg">
        No state distribution data available.
      </div>
    );
  }

  const chartData = data.slice(0, 8).map((item) => ({
    name: t.states[item.state] || item.state,
    count: item.count,
  }));

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] p-2.5 rounded-lg shadow-md text-xs space-y-1">
          <p className="font-bold text-[#F1F0E8]">{d.name}</p>
          <p className="text-[#B9BBAF]">
            Claims Ingested: <span className="text-[#A3D995] font-mono font-semibold">{d.count}</span>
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
          layout="vertical"
          margin={{ top: 10, right: 20, left: 25, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" horizontal={false} />
          <XAxis type="number" stroke="#B9BBAF" fontSize={11} allowDecimals={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="name"
            stroke="#B9BBAF"
            fontSize={11}
            tickLine={false}
            width={75}
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="count" fill="#788766" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
