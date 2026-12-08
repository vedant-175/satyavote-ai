"use client";

import { useState, useEffect } from "react";
import { ShieldAlert, X } from "lucide-react";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

const AVAILABLE_ROLES = [
  { value: "SUBMITTER", label: "SUBMITTER — Citizen claim submission & dashboard" },
  { value: "REVIEWER", label: "REVIEWER — Fact-check queue & verdict adjudication" },
  { value: "ADMIN", label: "ADMIN — Full system & user administration" },
];

export function RoleChangeDialog({
  open,
  targetUser,
  currentAdminId,
  onClose,
  onSuccess,
}) {
  const [newRole, setNewRole] = useState(targetUser?.role || "SUBMITTER");
  const [reason, setReason] = useState("");
  const submitLoader = useTimedLoading();
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open && targetUser) {
      setNewRole(targetUser.role);
      setReason("");
      setError(null);
    }
  }, [open, targetUser]);

  if (!open || !targetUser) return null;

  const isSelf = currentAdminId === targetUser.id;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLoader.isPending || isSelf) return;

    if (newRole === targetUser.role) {
      setError("Please select a different role.");
      return;
    }

    if (reason.trim().length < 3) {
      setError("Please provide an audit reason (at least 3 characters).");
      return;
    }

    setError(null);

    try {
      const outcome = await submitLoader.run(async () => {
        const res = await fetch(`/api/admin/users/${targetUser.id}/role`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: newRole, reason: reason.trim() }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to update role." };
        }
        return { data: json.data };
      });

      if (!outcome) return;
      if (outcome.error) {
        setError(outcome.error);
        return;
      }

      await onSuccess(outcome.data);
    } catch {
      setError("Network error while updating role.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-change-title"
    >
      <div className="w-full max-w-md rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl p-6 space-y-4 text-[#F1F0E8]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#332515] border border-[#5E4425] text-[#F0B873] flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 id="role-change-title" className="text-base font-semibold">
                Confirm Role Assignment
              </h3>
              <p className="text-xs text-[#B9BBAF]">{targetUser.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitLoader.isPending}
            aria-label="Close dialog"
            className="text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between p-3 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs">
          <span className="text-[#B9BBAF]">Current Role:</span>
          <AdminStatusBadge value={targetUser.role} />
        </div>

        {isSelf ? (
          <div className="p-3 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
            Self-privilege protection: administrators cannot alter their own role.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="target-role-select" className="block text-xs font-medium mb-1.5">
                New Role
              </label>
              <select
                id="target-role-select"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
              >
                {AVAILABLE_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="role-change-reason" className="block text-xs font-medium mb-1.5">
                Audit Justification
              </label>
              <textarea
                id="role-change-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                required
                minLength={3}
                maxLength={300}
                placeholder="Reason for promotion, demotion, or privilege revocation..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
              />
            </div>

            <p className="text-[11px] text-[#B9BBAF] leading-relaxed">
              Changing this role immediately increments the user&apos;s session version (forcing re-login) and logs an immutable AuditLog event.
            </p>

            {error && (
              <div className="p-2.5 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitLoader.isPending}
                className="px-3.5 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs font-medium text-[#F1F0E8] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <LoadingButton
                type="submit"
                phase={submitLoader.phase}
                loadingText="Updating..."
                stillProcessingText="Still updating..."
                spinnerClassName="w-3.5 h-3.5"
                contentClassName="inline-flex items-center justify-center gap-1.5"
                className="px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>Confirm Role Change</span>
              </LoadingButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
