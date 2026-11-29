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
  Legend,
} from "recharts";
import { useLanguage } from "@/lib/i18n/context";

export function TopicChart({ data = [] }) {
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
        No topic distribution data available yet.
      </div>
    );
  }

  const chartData = data.map((item) => ({
    rawTopic: item.topic,
    name: t.topics[item.topic] || item.topic,
    shortName: (t.topics[item.topic] || item.topic).slice(0, 16) + "...",
    total: item.count,
    Supported: item.supported,
    Contradicted: item.contradicted,
    Misleading: item.misleading,
    Unverified: item.unverified,
  }));

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-[#1C211C] border border-[#454D3E] p-3 rounded-lg shadow-md text-xs space-y-1.5 max-w-xs">
          <p className="font-bold text-[#F1F0E8] border-b border-[#454D3E] pb-1">{d.name}</p>
          <div className="space-y-0.5">
            <p className="text-[#A3D995]">Supported: {d.Supported}</p>
            <p className="text-[#F08C8C]">Contradicted: {d.Contradicted}</p>
            <p className="text-[#F0B873]">Misleading: {d.Misleading}</p>
            <p className="text-[#B9BBAF]">Unverified: {d.Unverified}</p>
            <p className="text-[#F1F0E8] font-semibold pt-1 border-t border-[#454D3E]">
              Total Claims: {d.total}
            </p>
          </div>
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
          margin={{ top: 10, right: 10, left: -20, bottom: 25 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#454D3E" vertical={false} />
          <XAxis
            dataKey="shortName"
            stroke="#B9BBAF"
            fontSize={10}
            tickLine={false}
            interval={0}
            angle={-15}
            textAnchor="end"
          />
          <YAxis stroke="#B9BBAF" fontSize={11} allowDecimals={false} tickLine={false} />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            verticalAlign="top"
            height={30}
            formatter={(val) => <span className="text-xs text-[#F1F0E8]">{val}</span>}
          />
          <Bar dataKey="Contradicted" stackId="a" fill="#F08C8C" />
          <Bar dataKey="Misleading" stackId="a" fill="#F0B873" />
          <Bar dataKey="Supported" stackId="a" fill="#A3D995" />
          <Bar dataKey="Unverified" stackId="a" fill="#888E80" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
