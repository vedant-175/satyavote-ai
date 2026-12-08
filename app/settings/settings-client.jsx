"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  User,
} from "lucide-react";
import { useTimedLoading } from "@/lib/hooks/use-timed-loading";
import { LoadingButton } from "@/components/ui/LoadingIndicator";

export function SettingsClient({ initialProfile }) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);

  // Profile Display Name state (independent loader)
  const [name, setName] = useState(initialProfile?.name || "");
  const profileLoader = useTimedLoading();
  const [profileMsg, setProfileMsg] = useState(null);
  const [profileError, setProfileError] = useState(null);

  // Password Change state (independent loader)
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const passwordLoader = useTimedLoading();
  const [passwordMsg, setPasswordMsg] = useState(null);
  const [passwordError, setPasswordError] = useState(null);

  const backHref =
    profile?.role === "ADMIN"
      ? "/admin"
      : profile?.role === "REVIEWER"
      ? "/reviewer"
      : "/dashboard";
  const backLabel =
    profile?.role === "ADMIN"
      ? "Back to Admin Portal"
      : profile?.role === "REVIEWER"
      ? "Back to Reviewer Queue"
      : "Back to Submitter Dashboard";

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (profileLoader.isPending) return;
    setProfileMsg(null);
    setProfileError(null);

    try {
      const outcome = await profileLoader.run(async () => {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Failed to update display name." };
        }
        return { data: json.data };
      });

      if (!outcome) return;
      if (outcome.error) {
        setProfileError(outcome.error);
        return;
      }

      setProfile(outcome.data);
      setName(outcome.data.name || "");
      setProfileMsg("Display name updated.");
      router.refresh();
    } catch {
      setProfileError("Network error while saving profile.");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordLoader.isPending) return;
    setPasswordMsg(null);
    setPasswordError(null);

    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    try {
      const outcome = await passwordLoader.run(async () => {
        const res = await fetch("/api/profile/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmNewPassword,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json?.error?.message || "Unable to change password." };
        }

        // Refresh active browser JWT so incremented tokenVersion revokes only older sessions
        const reauth = await signIn("credentials", {
          redirect: false,
          email: profile.email,
          password: newPassword,
        });

        return { ok: true, reauthError: Boolean(reauth?.error) };
      });

      if (!outcome) return;
      if (outcome.error) {
        setPasswordError(outcome.error);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");

      if (outcome.reauthError) {
        setPasswordMsg(
          "Password updated and prior sessions signed out. Please sign in again with your new password."
        );
        router.push("/login");
        return;
      }

      setPasswordMsg(
        "Password changed successfully. Other active browser sessions have been signed out."
      );
      router.refresh();
    } catch {
      setPasswordError("Network error while updating password.");
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 w-full space-y-7 text-[#F1F0E8]">
      <header className="space-y-2 pb-6 border-b border-[#454D3E]">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B9BBAF] hover:text-[#F1F0E8] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#F1F0E8]/80">
              Account &amp; Security
            </p>
            <h1 className="text-3xl font-serif font-bold tracking-tight text-[#F1F0E8]">
              Profile Settings
            </h1>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase px-3 py-1 rounded-md bg-[#252A24] border border-[#454D3E] text-[#A3D995]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{profile?.role}</span>
          </span>
        </div>
      </header>

      {/* Account Details & Display Name */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 space-y-5 shadow-xs">
        <div className="flex items-center gap-2 border-b border-[#454D3E] pb-3">
          <User className="w-4 h-4 text-[#A3D995]" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
            Account Details
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="text-[#B9BBAF] block">Email Address</span>
            <span className="font-mono text-[#F1F0E8] font-medium break-all">
              {profile?.email}
            </span>
          </div>
          <div className="p-3.5 rounded-lg bg-[#1C211C] border border-[#454D3E] space-y-1">
            <span className="text-[#B9BBAF] block">Account Role &amp; Member Since</span>
            <span className="font-mono text-[#F1F0E8] font-medium">
              {profile?.role} &middot;{" "}
              {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : "Active"}
            </span>
          </div>
        </div>

        {profileError && (
          <div className="p-3 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs font-medium">
            {profileError}
          </div>
        )}
        {profileMsg && (
          <div className="p-3 rounded-md bg-[#1E2E1C] border border-[#375231] text-[#A3D995] text-xs font-medium flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{profileMsg}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={80}
              className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] focus:border-[#788766] focus:outline-none transition-colors"
            />
          </div>

          <LoadingButton
            type="submit"
            phase={profileLoader.phase}
            loadingText="Saving..."
            stillProcessingText="Still saving..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            className="px-4 py-2 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>Save Profile</span>
          </LoadingButton>
        </form>
      </section>

      {/* Change Password Security Card */}
      <section className="bg-[#252A24] border border-[#454D3E] rounded-xl p-6 space-y-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-[#454D3E] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#A3D995]" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#F1F0E8]">
              Change Password
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords(!showPasswords)}
            className="text-xs text-[#B9BBAF] hover:text-[#F1F0E8] inline-flex items-center gap-1 cursor-pointer"
          >
            {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPasswords ? "Hide" : "Show"}</span>
          </button>
        </div>

        <p className="text-xs text-[#B9BBAF] leading-relaxed">
          Passwords must be 8–72 characters long and include at least one letter and one number. Updating your password invalidates older sessions on other devices.
        </p>

        {passwordError && (
          <div className="p-3 rounded-md bg-[#331C1C] border border-[#5E2B2B] text-[#F08C8C] text-xs font-medium">
            {passwordError}
          </div>
        )}
        {passwordMsg && (
          <div className="p-3 rounded-md bg-[#1E2E1C] border border-[#375231] text-[#A3D995] text-xs font-medium flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{passwordMsg}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label htmlFor="current-password" className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
              Current Password
            </label>
            <input
              id="current-password"
              type={showPasswords ? "text" : "password"}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              placeholder="Enter current password"
              className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-password" className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                New Password
              </label>
              <input
                id="new-password"
                type={showPasswords ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                placeholder="8+ chars, letter & number"
                className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label htmlFor="confirm-new-password" className="block text-xs font-medium text-[#F1F0E8] mb-1.5">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type={showPasswords ? "text" : "password"}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
                minLength={8}
                placeholder="Repeat new password"
                className="w-full px-3.5 py-2 text-sm rounded-md bg-[#1C211C] border border-[#454D3E] text-[#F1F0E8] placeholder:text-[#B9BBAF]/50 focus:border-[#788766] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <LoadingButton
            type="submit"
            phase={passwordLoader.phase}
            loadingText="Updating..."
            stillProcessingText="Still updating..."
            spinnerClassName="w-3.5 h-3.5"
            contentClassName="inline-flex items-center justify-center gap-1.5"
            className="px-4 py-2.5 rounded-md bg-[#788766] hover:bg-[#899776] text-[#F1F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Update Password</span>
          </LoadingButton>
        </form>
      </section>
    </div>
  );
}
