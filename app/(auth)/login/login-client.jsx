"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

function getRoleDestination(role) {
  if (role === "ADMIN") return "/admin";
  if (role === "REVIEWER") return "/reviewer";
  return "/dashboard";
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";
  const roleParam = searchParams.get("role");
  const initialRole =
    roleParam === "ADMIN" || callbackUrl.startsWith("/admin")
      ? "ADMIN"
      : roleParam === "REVIEWER" || callbackUrl.startsWith("/reviewer")
      ? "REVIEWER"
      : "SUBMITTER";

  // Top level role selection: "SUBMITTER" vs "REVIEWER" vs "ADMIN"
  const [selectedRole, setSelectedRole] = useState(initialRole);

  // For submitter: "SIGNIN" vs "REGISTER"
  const [submitterMode, setSubmitterMode] = useState("SIGNIN");

  // Form states
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Status states
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const loginLoader = useTimedLoading();
  const demoLoader = useTimedLoading();
  const registerLoader = useTimedLoading();
  const isAnyAuthPending =
    loginLoader.isPending || demoLoader.isPending || registerLoader.isPending;

  // Handle Login submission
  const handleLogin = async (e, customEmail, customPassword, targetRole) => {
    if (e) e.preventDefault();
    if (isAnyAuthPending) return;
    setError(null);
    setSuccessMessage(null);

    const isDemo = Boolean(customEmail && customPassword);
    const activeLoader = isDemo ? demoLoader : loginLoader;
    const loginEmail = customEmail ?? email;
    const loginPassword = customPassword ?? password;

    try {
      const outcome = await activeLoader.run(async () => {
        const res = await signIn("credentials", {
          redirect: false,
          email: loginEmail,
          password: loginPassword,
          callbackUrl,
        });

        if (res?.error) {
          return { error: "Invalid email or password. Please verify credentials." };
        }

        let destination = "/dashboard";
        if (callbackUrl && callbackUrl !== "/" && callbackUrl !== "/login") {
          destination = callbackUrl;
        } else if (targetRole) {
          destination = getRoleDestination(targetRole);
        } else {
          try {
            const sessRes = await fetch("/api/auth/session");
            const sess = await sessRes.json();
            destination = getRoleDestination(sess?.user?.role);
          } catch {
            destination = "/dashboard";
          }
        }
        return { ok: true, destination };
      });

      if (!outcome) return;
      if (outcome.error) {
        setError(outcome.error);
      } else if (outcome.ok) {
        setSuccessMessage("Signed in! Redirecting...");
        router.push(outcome.destination);
        router.refresh();
      }
    } catch {
      setError("An unexpected authentication error occurred.");
    }
  };

  // Handle Submitter Registration
  const handleRegister = async (e) => {
    e.preventDefault();
    if (isAnyAuthPending) return;
    setError(null);
    setSuccessMessage(null);

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Password must include at least one letter and one number.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      const outcome = await registerLoader.run(async () => {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            email: normalizedEmail,
            password,
            confirmPassword,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          const errorMessage =
            typeof data?.error === "string"
              ? data.error
              : data?.error?.message || data?.message || "Registration failed. Please verify your details.";
          return { error: errorMessage };
        }

        const signInRes = await signIn("credentials", {
          redirect: false,
          email: normalizedEmail,
          password,
          callbackUrl,
        });

        if (!signInRes?.error) {
          const dest =
            callbackUrl && callbackUrl !== "/" && callbackUrl !== "/login"
              ? callbackUrl
              : getRoleDestination("SUBMITTER");
          return { ok: true, destination: dest };
        }
        return { autoSignInFailed: true };
      });

      if (!outcome) return;
      if (outcome.error) {
        setError(outcome.error);
      } else if (outcome.ok) {
        setSuccessMessage("Account created successfully! Redirecting...");
        router.push(outcome.destination);
        router.refresh();
      } else if (outcome.autoSignInFailed) {
        setError("Account created, but automatic sign-in failed. Please sign in manually.");
        setSubmitterMode("SIGNIN");
      }
    } catch {
      setError("Network error during registration. Please try again.");
    }
  };

  // Immediate 1-Click Demo Login (no artificial delay)
  const handleDemoLogin = (demoEmail, demoPassword, role) => {
    if (isAnyAuthPending) return;
    handleLogin(undefined, demoEmail, demoPassword, role);
  };

  return (
    <div className="flex-1 w-full text-[#F1F0E8] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-6">
        {/* Header Title */}
        <div className="text-center space-y-1.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
            Account Access
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-[#F1F0E8] transition-colors duration-200 hover:text-white">
            Sign in to SatyaVote AI
          </h1>
          <p className="text-xs sm:text-sm text-[#F1F0E8]/90 leading-relaxed">
            Choose your role to submit claims or examine election verification queues.
          </p>
        </div>

        {/* Role Selector Tabs: Submitter vs Reviewer vs Admin */}
        <div className="flex rounded-lg bg-[#22271F] p-1 border border-[#454D3E]">
          <button
            type="button"
            disabled={isAnyAuthPending}
            onClick={() => {
              setSelectedRole("SUBMITTER");
              setError(null);
              setSuccessMessage(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              selectedRole === "SUBMITTER"
                ? "bg-[#252A24] text-[#F1F0E8] border border-[#454D3E] shadow-sm"
                : "text-[#B9BBAF] hover:text-[#F1F0E8]"
            }`}
          >
            Citizen Submitter
          </button>
          <button
            type="button"
            disabled={isAnyAuthPending}
            onClick={() => {
              setSelectedRole("REVIEWER");
              setError(null);
              setSuccessMessage(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              selectedRole === "REVIEWER"
                ? "bg-[#252A24] text-[#F1F0E8] border border-[#454D3E] shadow-sm"
                : "text-[#B9BBAF] hover:text-[#F1F0E8]"
            }`}
          >
            Reviewer
          </button>
          <button
            type="button"
            disabled={isAnyAuthPending}
            onClick={() => {
              setSelectedRole("ADMIN");
              setError(null);
              setSuccessMessage(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              selectedRole === "ADMIN"
                ? "bg-[#252A24] text-[#F1F0E8] border border-[#454D3E] shadow-sm"
                : "text-[#B9BBAF] hover:text-[#F1F0E8]"
            }`}
          >
            Administrator
          </button>
        </div>

        {/* Feedback Messages */}
        {error && (
          <div
            role="alert"
            className="p-3 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs text-center font-medium"
          >
            {typeof error === "string" ? error : error?.message || "An authentication error occurred."}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            aria-live="polite"
            className="p-3 rounded-md bg-[#1E2E1C] border border-[#375231] text-[#A3D995] text-xs text-center font-medium"
          >
            {successMessage}
          </div>
        )}

        {/* SUBMITTER INTERFACE */}
        {selectedRole === "SUBMITTER" && (
          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 space-y-5 shadow-md">
            {/* Submitter sub-tabs: Sign In vs Create Account */}
            <div className="flex border-b border-[#454D3E] text-xs font-medium">
              <button
                type="button"
                disabled={isAnyAuthPending}
                onClick={() => {
                  setSubmitterMode("SIGNIN");
                  setError(null);
                }}
                className={`pb-2.5 px-3 border-b-2 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  submitterMode === "SIGNIN"
                    ? "border-[#788766] text-[#F1F0E8] font-semibold"
                    : "border-transparent text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                disabled={isAnyAuthPending}
                onClick={() => {
                  setSubmitterMode("REGISTER");
                  setError(null);
                }}
                className={`pb-2.5 px-3 border-b-2 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  submitterMode === "REGISTER"
                    ? "border-[#788766] text-[#F1F0E8] font-semibold"
                    : "border-transparent text-[#B9BBAF] hover:text-[#F1F0E8]"
                }`}
              >
                Create Account
              </button>
            </div>

            {/* Submitter Sign In Form */}
            {submitterMode === "SIGNIN" ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-[#F1F0E8]">
                      Password
                    </label>
                    <Link
                      href="/forgot-password?role=SUBMITTER"
                      className="text-[11px] text-[#A3D995] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      placeholder="••••••••••••"
                      className="w-full px-3.5 py-2 pr-10 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors cursor-pointer"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <LoadingButton
                  type="submit"
                  phase={loginLoader.phase}
                  loadingText="Signing in..."
                  stillProcessingText="Still signing in..."
                  spinnerClassName="w-4 h-4 text-[#F1F0E8]"
                  contentClassName="inline-flex items-center justify-center gap-2"
                  disabled={isAnyAuthPending}
                  className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>Sign In</span>
                </LoadingButton>

                {/* Submitter Demo Account Button */}
                <div className="pt-2 border-t border-[#454D3E] text-center">
                  <span className="text-[11px] text-[#B9BBAF] block mb-2">
                    Testing or evaluation?
                  </span>
                  <LoadingButton
                    type="button"
                    phase={demoLoader.phase}
                    loadingText="Signing in..."
                    stillProcessingText="Still signing in..."
                    spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
                    contentClassName="inline-flex items-center justify-center gap-1.5"
                    disabled={isAnyAuthPending}
                    onClick={() =>
                      handleDemoLogin(
                        "submitter@electionverify.org",
                        "Submitter@123",
                        "SUBMITTER"
                      )
                    }
                    className="w-full py-2 px-3 rounded-md bg-[#1C211C] hover:bg-[#2D332C] text-[#F1F0E8] border border-[#454D3E] text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <span>Use Demo Citizen Submitter Account</span>
                  </LoadingButton>
                </div>
              </form>
            ) : (
              /* Submitter Create Account Form */
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder="Enter your name"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    maxLength={72}
                    placeholder="Min 8 chars, include letters & numbers"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    maxLength={72}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                </div>

                <LoadingButton
                  type="submit"
                  phase={registerLoader.phase}
                  loadingText="Creating account..."
                  stillProcessingText="Still processing..."
                  spinnerClassName="w-4 h-4 text-[#F1F0E8]"
                  contentClassName="inline-flex items-center justify-center gap-2"
                  disabled={isAnyAuthPending}
                  className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>Create Account</span>
                </LoadingButton>
              </form>
            )}
          </div>
        )}

        {/* REVIEWER INTERFACE */}
        {selectedRole === "REVIEWER" && (
          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 space-y-4 shadow-md">
            <div className="rounded-md bg-[#1C211C] p-3 border border-[#454D3E] text-xs text-[#B9BBAF] leading-relaxed">
              <strong className="text-[#F1F0E8] block mb-0.5">Authorized Fact-Check Reviewers</strong>
              Reviewer accounts are issued to certified election examiners. Public registration is not permitted.
            </div>

            <form onSubmit={handleLogin} className="space-y-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                  Reviewer Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="reviewer@electionverify.org"
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#F1F0E8]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password?role=REVIEWER"
                    className="text-[11px] text-[#A3D995] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2 pr-10 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <LoadingButton
                type="submit"
                phase={loginLoader.phase}
                loadingText="Signing in..."
                stillProcessingText="Still signing in..."
                spinnerClassName="w-4 h-4 text-[#F1F0E8]"
                contentClassName="inline-flex items-center justify-center gap-2"
                disabled={isAnyAuthPending}
                className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>Sign In as Reviewer</span>
              </LoadingButton>

              {/* Reviewer Demo Account Button */}
              <div className="pt-2 border-t border-[#454D3E] text-center">
                <span className="text-[11px] text-[#B9BBAF] block mb-2">
                  Academic evaluation demo:
                </span>
                <LoadingButton
                  type="button"
                  phase={demoLoader.phase}
                  loadingText="Signing in..."
                  stillProcessingText="Still signing in..."
                  spinnerClassName="w-3.5 h-3.5 text-[#A3D995]"
                  contentClassName="inline-flex items-center justify-center gap-1.5"
                  disabled={isAnyAuthPending}
                  onClick={() =>
                    handleDemoLogin(
                      "reviewer@electionverify.org",
                      "Reviewer@123",
                      "REVIEWER"
                    )
                  }
                  className="w-full py-2 px-3 rounded-md bg-[#1C211C] hover:bg-[#2D332C] text-[#F1F0E8] border border-[#454D3E] text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>Use Demo Fact-Check Reviewer Account</span>
                </LoadingButton>
              </div>
            </form>
          </div>
        )}

        {/* ADMIN INTERFACE (Sign-In Only — No Public Account Creation) */}
        {selectedRole === "ADMIN" && (
          <div className="bg-[#252A24] border border-[#454D3E] rounded-lg p-5 sm:p-6 space-y-4 shadow-md">
            <div className="rounded-md bg-[#1C211C] p-3 border border-[#454D3E] text-xs text-[#B9BBAF] leading-relaxed">
              <strong className="text-[#F1F0E8] block mb-0.5">Authorized Platform Administrators</strong>
              Administrator accounts are provisioned via server governance only. Public registration is not permitted.
            </div>

            <form onSubmit={handleLogin} className="space-y-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                  Administrator Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="admin@example.com"
                  className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-[#F1F0E8]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password?role=ADMIN"
                    className="text-[11px] text-[#A3D995] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••••••"
                    className="w-full px-3.5 py-2 pr-10 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <LoadingButton
                type="submit"
                phase={loginLoader.phase}
                loadingText="Signing in..."
                stillProcessingText="Still signing in..."
                spinnerClassName="w-4 h-4 text-[#F1F0E8]"
                contentClassName="inline-flex items-center justify-center gap-2"
                disabled={isAnyAuthPending}
                className="w-full py-2.5 px-4 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>Sign In as Administrator</span>
              </LoadingButton>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
