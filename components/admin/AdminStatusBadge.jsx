"use client";

const STATUS_STYLES = {
  // Roles
  ADMIN: "bg-[#2C2416] text-[#F0B873] border-[#664D26]",
  REVIEWER: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  SUBMITTER: "bg-[#1C211C] text-[#D8D6C8] border-[#454D3E]",

  // Account Status
  ACTIVE: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  SUSPENDED: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",

  // Submission / Job / Verdict Statuses
  PUBLISHED: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  COMPLETED: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  SUPPORTED: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  APPROVE: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  HEALTHY: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",
  CONNECTED: "bg-[#1E2E1C] text-[#A3D995] border-[#375231]",

  AI_SUGGESTED: "bg-[#332515] text-[#F0B873] border-[#5E4425]",
  IN_REVIEW: "bg-[#332515] text-[#F0B873] border-[#5E4425]",
  ESCALATED: "bg-[#3A2416] text-[#F59E0B] border-[#784A1E]",
  MISLEADING: "bg-[#332515] text-[#F0B873] border-[#5E4425]",
  OVERRIDE: "bg-[#332515] text-[#F0B873] border-[#5E4425]",
  ESCALATE: "bg-[#3A2416] text-[#F59E0B] border-[#784A1E]",
  PROCESSING: "bg-[#1E2833] text-[#93C5FD] border-[#354B63]",
  RUNNING: "bg-[#1E2833] text-[#93C5FD] border-[#354B63]",
  CONFIGURED_UNPROBED: "bg-[#1E2833] text-[#93C5FD] border-[#354B63]",
  MOCK_MODE: "bg-[#2C2416] text-[#F0B873] border-[#664D26]",

  RECEIVED: "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]",
  PENDING: "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]",
  UNVERIFIED: "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]",

  FAILED: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  DEAD_LETTER: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  REJECTED: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  CONTRADICTED: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  MISSING_CREDENTIALS: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  AUTH_ERROR: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  DEGRADED: "bg-[#332515] text-[#F0B873] border-[#5E4425]",
  UNREACHABLE: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
  TIMEOUT: "bg-[#331C1C] text-[#F08C8C] border-[#5E2B2B]",
};

export function AdminStatusBadge({ value, className = "" }) {
  const key = String(value || "UNKNOWN").toUpperCase();
  const style =
    STATUS_STYLES[key] || "bg-[#1C211C] text-[#B9BBAF] border-[#454D3E]";

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono uppercase tracking-wide border ${style} ${className}`}
    >
      {String(value || "UNKNOWN")}
    </span>
  );
}
