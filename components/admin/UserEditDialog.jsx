"use client";

import { useState, useEffect } from "react";
import { UserCog, X } from "lucide-react";
import { AdminStatusBadge } from "./AdminStatusBadge";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

const ROLE_OPTIONS = [
  { value: "SUBMITTER", label: "SUBMITTER — Citizen claim submission & dashboard" },
  { value: "REVIEWER", label: "REVIEWER — Fact-check queue & verdict adjudication" },
  { value: "ADMIN", label: "ADMIN — Full system & user administration" },
];

const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "ACTIVE — Account can sign in normally" },
  { value: "SUSPENDED", label: "SUSPENDED — Access blocked and sessions revoked" },
];

export function UserEditDialog({
  open,
  targetUser,
  currentAdminId,
  onClose,
  onSuccess,
}) {
  const [name, setName] = useState(targetUser?.name || "");
  const [email, setEmail] = useState(targetUser?.email || "");
  const [role, setRole] = useState(targetUser?.role || "SUBMITTER");
  const [status, setStatus] = useState(targetUser?.status || "ACTIVE");
  const [reason, setReason] = useState("");
  const submitLoader = useTimedLoading();
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open && targetUser) {
      setName(targetUser.name || "");
      setEmail(targetUser.email || "");
      setRole(targetUser.role || "SUBMITTER");
      setStatus(targetUser.status || "ACTIVE");
      setReason("");
      setError(null);
    }
  }, [open, targetUser]);

  if (!open || !targetUser) return null;

  const isSelf = currentAdminId === targetUser.id;
  const trimmedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const baseRole = targetUser.role || "SUBMITTER";
  const baseStatus = targetUser.status || "ACTIVE";
  const roleOrStatusChanged = role !== baseRole || status !== baseStatus;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLoader.isPending) return;

    if (trimmedName.length < 2) {
      setError("Display name must be at least 2 characters.");
      return;
    }

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    const nameChanged = trimmedName !== (targetUser.name || "");
    const emailChanged = normalizedEmail !== String(targetUser.email || "").toLowerCase();
    const roleChanged = !isSelf && role !== baseRole;
    const statusChanged = !isSelf && status !== baseStatus;

    if (!nameChanged && !emailChanged && !roleChanged && !statusChanged) {
      setError("Make at least one change before saving.");
      return;
    }

    if ((roleChanged || statusChanged) && reason.trim().length < 3) {
      setError("Please enter an audit reason (at least 3 characters) when modifying role or status.");
      return;
    }

    setError(null);

    try {
      const outcome = await submitLoader.run(async () => {
        const payload = {
          name: trimmedName,
          email: normalizedEmail,
          ...(isSelf ? {} : { role, status }),
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        };

        const res = await fetch(`/api/admin/users/${targetUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to update user details." };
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
      setError("Network error while updating user details.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-edit-title"
    >
      <div className="w-full max-w-md rounded-xl bg-[#252A24] border border-[#454D3E] shadow-xl p-6 space-y-4 text-[#F1F0E8] max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#1E2E1C] border border-[#375231] text-[#A3D995] flex items-center justify-center">
              <UserCog className="w-4 h-4" />
            </div>
            <div>
              <h3 id="user-edit-title" className="text-base font-semibold">
                Edit User Details
              </h3>
              <p className="text-xs text-[#B9BBAF] font-mono">{targetUser.email}</p>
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
          <span className="text-[#B9BBAF]">Account Privileges:</span>
          <div className="flex items-center gap-2">
            <AdminStatusBadge value={baseRole} />
            <AdminStatusBadge value={baseStatus} />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="edit-user-name" className="block text-xs font-medium mb-1.5">
              Display Name
            </label>
            <input
              id="edit-user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={80}
              placeholder="Enter full name"
              className="w-full px-3 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-sm text-[#F1F0E8] focus:outline-none focus:border-[#788766]"
            />
          </div>

          <div>
            <label htmlFor="edit-user-email" className="block text-xs font-medium mb-1.5">
              Email Address
            </label>
            <input
              id="edit-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={120}
              placeholder="name@example.com"
              className="w-full px-3 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-sm text-[#F1F0E8] font-mono focus:outline-none focus:border-[#788766]"
            />
            {normalizedEmail !== String(targetUser.email || "").toLowerCase() && (
              <p className="text-[11px] text-[#F0B873] mt-1">
                Changing email invalidates existing sessions for this user.
              </p>
            )}
          </div>

          {!isSelf && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-user-role" className="block text-xs font-medium mb-1.5">
                  Role
                </label>
                <select
                  id="edit-user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-user-status" className="block text-xs font-medium mb-1.5">
                  Status
                </label>
                <select
                  id="edit-user-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F1F0E8] focus:outline-none focus:border-[#788766] cursor-pointer"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="edit-user-reason" className="block text-xs font-medium mb-1.5">
              Audit Note {roleOrStatusChanged && !isSelf ? "(Required for role/status change)" : "(Optional)"}
            </label>
            <textarea
              id="edit-user-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Corrected spelling of name or updated official email..."
              className="w-full px-3 py-2 rounded-lg bg-[#1C211C] border border-[#454D3E] text-xs text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:outline-none focus:border-[#788766]"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-[#331C1C] border border-[#5E2B2B] text-xs text-[#F08C8C]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitLoader.isPending}
              className="px-4 py-2 rounded-lg bg-[#1C211C] hover:bg-[#2D332C] border border-[#454D3E] text-xs text-[#F1F0E8] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              phase={submitLoader.phase}
              loadingText="Saving..."
              stillProcessingText="Still saving..."
              spinnerClassName="w-3.5 h-3.5"
              contentClassName="inline-flex items-center justify-center gap-1.5"
              className="px-4 py-2 rounded-lg bg-[#788766] hover:bg-[#899776] text-xs font-semibold text-[#F1F0E8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span>Save Changes</span>
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
}
