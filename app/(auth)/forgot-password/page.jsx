"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Mail, Loader2, CheckCircle2, ExternalLink } from "lucide-react";

const ROLE_LABELS = {
  SUBMITTER: "Citizen Submitter",
  REVIEWER: "Reviewer",
  ADMIN: "Administrator",
};

function toRelativeResetHref(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const rawRole = searchParams.get("role");
  const initialRole = ["SUBMITTER", "REVIEWER", "ADMIN"].includes(rawRole)
    ? rawRole
    : "SUBMITTER";

  const [selectedRole, setSelectedRole] = useState(initialRole);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          expectedRole: selectedRole,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error?.message || "Unable to request password reset.");
        setLoading(false);
        return;
      }

      setResult(json.data);
      setLoading(false);
    } catch {
      setError("Network error while requesting password reset.");
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 w-full bg-[#747D62] text-[#F1F0E8] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
            RBAC Account Recovery
          </p>
          <h1 className="text-3xl font-serif font-bold tracking-tight text-[#F1F0E8]">
            Reset Your Password
          </h1>
          <p className="text-xs sm:text-sm text-[#F1F0E8]/90 leading-relaxed">
            Select your account role and enter the exact registered email matching those credentials. Password reset links are issued only when both email and role match an active account.
          </p>
        </div>

        {/* RBAC Selector */}
        <div className="flex rounded-lg bg-[#22271F] p-1 border border-[#454D3E]">
          {["SUBMITTER", "REVIEWER", "ADMIN"].map((roleKey) => (
            <button
              key={roleKey}
              type="button"
              onClick={() => {
                setSelectedRole(roleKey);
                setError(null);
                setResult(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                selectedRole === roleKey
                  ? "bg-[#252A24] text-[#F1F0E8] border border-[#454D3E] shadow-sm"
                  : "text-[#B9BBAF] hover:text-[#F1F0E8]"
              }`}
            >
              {ROLE_LABELS[roleKey]}
            </button>
          ))}
        </div>

        <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 space-y-5 shadow-md">
          {error && (
            <div className="p-3 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs text-center font-medium">
              {error}
            </div>
          )}

          {result ? (
            <div className="space-y-4 text-center">
              <div className="w-11 h-11 rounded-full bg-[#1E2E1C] border border-[#375231] text-[#A3D995] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[#F1F0E8]">
                  {result.devPreviewResetUrl
                    ? "Password Reset Link Ready"
                    : result.emailConfigured === false
                    ? "Email Delivery Not Configured"
                    : "Check Reset Instructions"}
                </h2>
                <p className="text-xs text-[#B9BBAF] leading-relaxed">
                  {result.devPreviewResetUrl
                    ? "Use the single-use link below to choose a new password (valid for 30 minutes)."
                    : result.emailConfigured === false
                    ? "Automated email delivery (RESEND_API_KEY or SMTP) is not configured on this server, so no reset email could be sent. If you are already signed in, update your password directly from Profile Settings (/settings), or configure an email provider in your environment settings."
                    : result.message}
                </p>
              </div>

              {result.devPreviewResetUrl && (
                <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#375231] text-left space-y-2">
                  <span className="text-[10px] font-mono uppercase text-[#A3D995] font-semibold block">
                    Local Reset Link Preview
                  </span>
                  <Link
                    href={toRelativeResetHref(result.devPreviewResetUrl)}
                    className="text-xs text-[#A3D995] hover:underline break-all inline-flex items-center gap-1"
                  >
                    <span>Open Password Reset Page</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </Link>
                </div>
              )}

              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                  className="text-xs text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
                >
                  Request another reset link
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                  {ROLE_LABELS[selectedRole]} Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#B9BBAF] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder={
                      selectedRole === "ADMIN"
                        ? "admin@example.com"
                        : selectedRole === "REVIEWER"
                        ? "reviewer@example.com"
                        : "name@example.com"
                    }
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Account Email...</span>
                  </>
                ) : (
                  <span>Send Reset Instructions</span>
                )}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-[#454D3E] text-center">
            <Link
              href={`/login?role=${selectedRole}`}
              className="inline-flex items-center gap-1.5 text-xs text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to {ROLE_LABELS[selectedRole]} Sign In</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 w-full bg-[#747D62] text-[#F1F0E8] flex items-center justify-center py-12 px-4">
          <div className="text-xs font-mono text-[#F1F0E8]/80">Loading recovery form...</div>
        </div>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}
