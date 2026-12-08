"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  AlertCircle,
} from "lucide-react";
import { useTimedLoading, useTimedPhase } from "@/lib/hooks/use-timed-loading";
import { LoadingButton, InlineLoadingStatus } from "@/components/ui/LoadingIndicator";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") || "";

  const [checkingToken, setCheckingToken] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [emailHint, setEmailHint] = useState(null);
  const [tokenError, setTokenError] = useState(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const submitLoader = useTimedLoading();
  const tokenCheckPhase = useTimedPhase(checkingToken);
  const [submitError, setSubmitError] = useState(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!token) {
        if (active) {
          setTokenValid(false);
          setTokenError("Missing password reset token.");
          setCheckingToken(false);
        }
        return;
      }

      try {
        const res = await fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`);
        const json = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok) {
          setTokenValid(false);
          setTokenError(json?.error?.message || "This reset link is invalid or expired.");
        } else {
          setTokenValid(true);
          setEmailHint(json?.data?.emailHint || null);
        }
      } catch {
        if (active) {
          setTokenValid(false);
          setTokenError("Unable to verify reset token right now.");
        }
      } finally {
        if (active) setCheckingToken(false);
      }
    }

    verify();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLoader.isPending) return;
    setSubmitError(null);

    if (newPassword !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }

    try {
      const outcome = await submitLoader.run(async () => {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            newPassword,
            confirmPassword,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to reset password." };
        }
        return { ok: true };
      });

      if (!outcome) return;
      if (outcome.error) {
        setSubmitError(outcome.error);
      } else {
        setCompleted(true);
      }
    } catch {
      setSubmitError("Network error while resetting password.");
    }
  };

  return (
    <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 space-y-5 shadow-md">
      {checkingToken ? (
        <div className="py-8 flex flex-col items-center justify-center text-xs text-[#B9BBAF]">
          <InlineLoadingStatus
            phase={tokenCheckPhase}
            loadingText="Verifying password reset link..."
            stillProcessingText="Still verifying reset link..."
          />
        </div>
      ) : completed ? (
        <div className="space-y-4 text-center py-2">
          <div className="w-11 h-11 rounded-full bg-[#1E2E1C] border border-[#375231] text-[#A3D995] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#F1F0E8]">Password Updated</h2>
            <p className="text-xs text-[#B9BBAF] leading-relaxed">
              Your password has been reset and previous sessions have been signed out. You can now sign in with your new credentials.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold transition-colors cursor-pointer"
          >
            Continue to Sign In
          </button>
        </div>
      ) : !tokenValid ? (
        <div className="space-y-4 text-center py-2">
          <div className="w-11 h-11 rounded-full bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#F1F0E8]">Reset Link Unavailable</h2>
            <p className="text-xs text-[#F08C8C] leading-relaxed">{tokenError}</p>
          </div>
          <Link
            href="/forgot-password"
            className="inline-flex w-full items-center justify-center py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold transition-colors"
          >
            Request a New Reset Link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {emailHint && (
            <div className="p-2.5 rounded-md bg-[#1C211C] border border-[#454D3E] text-xs text-[#B9BBAF] text-center">
              Resetting password for <strong className="text-[#F1F0E8] font-mono">{emailHint}</strong>
            </div>
          )}

          {submitError && (
            <div className="p-3 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs text-center font-medium">
              {submitError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
              New Password (8+ chars, letter &amp; number)
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                placeholder="Enter strong new password"
                className="w-full px-3.5 py-2 pr-10 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#B9BBAF] hover:text-[#F1F0E8] cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
              Confirm New Password
            </label>
            <input
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              placeholder="Re-enter new password"
              className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
            />
          </div>

          <LoadingButton
            type="submit"
            phase={submitLoader.phase}
            loadingText="Updating..."
            stillProcessingText="Still processing..."
            spinnerClassName="w-4 h-4"
            contentClassName="inline-flex items-center justify-center gap-2"
            className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <KeyRound className="w-4 h-4" />
            <span>Save New Password</span>
          </LoadingButton>
        </form>
      )}

      <div className="pt-3 border-t border-[#454D3E] text-center">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex-1 w-full text-[#F1F0E8] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
            Account Security
          </p>
          <h1 className="text-3xl font-serif font-bold tracking-tight text-[#F1F0E8]">
            Choose New Password
          </h1>
          <p className="text-xs sm:text-sm text-[#F1F0E8]/90 leading-relaxed">
            Set a new credential for your SatyaVote AI account.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-8 text-center text-xs text-[#B9BBAF]">
              Loading reset form...
            </div>
          }
        >
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}
