import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { prisma } from "../lib/db/prisma";
import {
  passwordStrengthSchema,
  hashPasswordResetToken,
  requestPasswordReset,
  inspectResetToken,
  resetPasswordWithToken,
  changeUserPassword,
  updateUserProfile,
} from "../lib/security/password";
import { POST as forgotPostRoute } from "../app/api/auth/forgot-password/route";
import { GET as resetGetRoute, POST as resetPostRoute } from "../app/api/auth/reset-password/route";
import { GET as profileGetRoute, PATCH as profilePatchRoute } from "../app/api/profile/route";
import { POST as changePasswordPostRoute } from "../app/api/profile/change-password/route";

async function runAuthProfilePasswordTests() {
  console.log("========================================================");
  console.log("🔐 RUNNING AUTH, FORGOT PASSWORD & PROFILE SETTINGS SUITE");
  console.log("========================================================\n");

  let passed = 0;
  let failed = 0;
  function assert(cond, label) {
    if (cond) {
      console.log(`  ✅ PASS: ${label}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${label}`);
      failed++;
    }
  }

  const ts = Date.now();
  const initialPass = "InitialPass1";
  const initialHash = await bcrypt.hash(initialPass, 10);

  const subUser = await prisma.user.create({
    data: {
      name: "Submitter Auth Test",
      email: `sub.auth.${ts}@test.local`,
      passwordHash: initialHash,
      role: "SUBMITTER",
    },
  });

  const revUser = await prisma.user.create({
    data: {
      name: "Reviewer Auth Test",
      email: `rev.auth.${ts}@test.local`,
      passwordHash: initialHash,
      role: "REVIEWER",
    },
  });

  const adminUser = await prisma.user.create({
    data: {
      name: "Admin Auth Test",
      email: `adm.auth.${ts}@test.local`,
      passwordHash: initialHash,
      role: "ADMIN",
      status: "ACTIVE",
    },
  });

  const suspendedUser = await prisma.user.create({
    data: {
      name: "Suspended Auth Test",
      email: `susp.auth.${ts}@test.local`,
      passwordHash: initialHash,
      role: "SUBMITTER",
      status: "SUSPENDED",
    },
  });

  try {
    console.log("--- 1. Password Policy & Route Auth Guard Checks ---");
    assert(passwordStrengthSchema.safeParse("short1").success === false, "Short password (<8 chars) rejected");
    assert(passwordStrengthSchema.safeParse("OnlyLetters").success === false, "Password without number rejected");
    assert(passwordStrengthSchema.safeParse("12345678").success === false, "Password without letter rejected");
    assert(passwordStrengthSchema.safeParse("StrongPass9").success === true, "Valid strong password accepted");

    const unauthProfileRes = await profileGetRoute();
    assert(unauthProfileRes.status === 401, "Unauthenticated GET /api/profile returns 401");

    const unauthPatchRes = await profilePatchRoute(
      new NextRequest("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Hacker" }),
      })
    );
    assert(unauthPatchRes.status === 401, "Unauthenticated PATCH /api/profile returns 401");

    const unauthChangeRes = await changePasswordPostRoute(
      new NextRequest("http://localhost/api/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "x", newPassword: "NewPassword1" }),
      })
    );
    assert(unauthChangeRes.status === 401, "Unauthenticated POST /api/profile/change-password returns 401");

    console.log("\n--- 2. Forgot Password Account Validation & Single-Use Token Lifecycle ---");
    const unknownForgotRes = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": `203.0.113.${(ts % 200) + 1}`,
        },
        body: JSON.stringify({ email: `nobody.${ts}@test.local` }),
      })
    );
    const unknownForgotJson = await unknownForgotRes.json();
    assert(
      unknownForgotRes.status === 404 && unknownForgotJson.error?.code === "ACCOUNT_NOT_FOUND",
      "Unknown email rejected with 404 ACCOUNT_NOT_FOUND validation"
    );
    assert(!unknownForgotJson.data?.devPreviewResetUrl, "Unknown email never generates reset preview URL");

    const req1 = await requestPasswordReset({
      email: subUser.email,
      baseUrl: "http://localhost:3000",
      clientIp: "127.0.0.1",
    });
    assert(req1.accepted === true && req1.emailFound === true, "Password reset issued for registered submitter");
    assert(Boolean(req1.devPreviewResetUrl), "Non-production mode generates inspectable reset URL");

    const rawToken1 = new URL(req1.devPreviewResetUrl).searchParams.get("token");
    assert(Boolean(rawToken1 && rawToken1.length >= 20), "Reset URL contains opaque raw token");

    const dbTok1 = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashPasswordResetToken(rawToken1) },
    });
    assert(Boolean(dbTok1) && dbTok1.tokenHash !== rawToken1, "Database stores SHA-256 hash rather than raw token");

    const verifyGet = await resetGetRoute(
      new NextRequest(`http://localhost/api/auth/reset-password?token=${encodeURIComponent(rawToken1)}`)
    );
    const verifyGetJson = await verifyGet.json();
    assert(verifyGet.status === 200 && verifyGetJson.data?.valid === true, "GET /api/auth/reset-password validates active token");

    // Requesting a second reset supersedes/invalidates the first unused token
    const req2 = await requestPasswordReset({
      email: subUser.email,
      baseUrl: "http://localhost:3000",
      clientIp: "127.0.0.1",
    });
    const rawToken2 = new URL(req2.devPreviewResetUrl).searchParams.get("token");
    const checkOldAfterNew = await inspectResetToken(rawToken1);
    assert(checkOldAfterNew.valid === false, "Superseding reset request invalidates prior unused token");

    // Consuming token #2 resets password & increments tokenVersion
    const resetConfirmRes = await resetPostRoute(
      new NextRequest("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: rawToken2,
          newPassword: "ResetPass22",
          confirmPassword: "ResetPass22",
        }),
      })
    );
    assert(resetConfirmRes.status === 200, "POST /api/auth/reset-password updates password cleanly");

    const refreshedSub = await prisma.user.findUnique({ where: { id: subUser.id } });
    assert(await bcrypt.compare("ResetPass22", refreshedSub.passwordHash), "Updated password hash matches new password");
    assert(refreshedSub.tokenVersion === 2, "Resetting password increments tokenVersion (revoking old JWTs)");

    // Replaying token #2 fails
    const replayRes = await resetPasswordWithToken({
      token: rawToken2,
      newPassword: "ResetPass33",
      clientIp: "127.0.0.1",
    });
    assert(replayRes.status === 400, "Reusing consumed reset token is blocked");

    // Expired token is rejected
    const expiredRaw = `expired_test_token_${ts}_abcdef123456`;
    await prisma.passwordResetToken.create({
      data: {
        userId: subUser.id,
        tokenHash: hashPasswordResetToken(expiredRaw),
        expiresAt: new Date(Date.now() - 60 * 1000),
      },
    });
    const expiredOutcome = await resetPasswordWithToken({
      token: expiredRaw,
      newPassword: "ResetPass44",
      clientIp: "127.0.0.1",
    });
    assert(expiredOutcome.status === 400, "Expired reset token is rejected");

    console.log("\n--- 3. Profile Settings & Authenticated Password Change (Submitter & Reviewer) ---");
    const updatedSubProfile = await updateUserProfile({
      userId: subUser.id,
      name: "Submitter Updated Name",
      clientIp: "127.0.0.1",
    });
    assert(updatedSubProfile.name === "Submitter Updated Name", "Submitter display name updated");

    const updatedRevProfile = await updateUserProfile({
      userId: revUser.id,
      name: "Reviewer Updated Name",
      clientIp: "127.0.0.1",
    });
    assert(updatedRevProfile.name === "Reviewer Updated Name", "Reviewer display name updated");

    const wrongCurrent = await changeUserPassword({
      userId: subUser.id,
      currentPassword: "WrongPassword9",
      newPassword: "NextPassword99",
    });
    assert(wrongCurrent.status === 400, "Wrong currentPassword rejected with 400");

    const samePassword = await changeUserPassword({
      userId: subUser.id,
      currentPassword: "ResetPass22",
      newPassword: "ResetPass22",
    });
    assert(samePassword.status === 400, "Reusing current password disallowed with 400");

    const subChangeOk = await changeUserPassword({
      userId: subUser.id,
      currentPassword: "ResetPass22",
      newPassword: "SubmitterNew88",
    });
    assert(subChangeOk.status === 200 && subChangeOk.data.tokenVersion === 3, "Submitter changePassword succeeds and increments tokenVersion");

    const revChangeOk = await changeUserPassword({
      userId: revUser.id,
      currentPassword: initialPass,
      newPassword: "ReviewerNew77",
    });
    assert(revChangeOk.status === 200 && revChangeOk.data.tokenVersion === 2, "Reviewer changePassword succeeds and increments tokenVersion");

    const revInDb = await prisma.user.findUnique({ where: { id: revUser.id } });
    assert(await bcrypt.compare("ReviewerNew77", revInDb.passwordHash), "Reviewer new password hash verified in database");

    console.log("\n--- 4. RBAC-Enforced Forgot Password Validation (ADMIN / REVIEWER / SUBMITTER) ---");
    const subOnAdminReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.21" },
        body: JSON.stringify({ email: subUser.email, expectedRole: "ADMIN" }),
      })
    );
    const subOnAdminJson = await subOnAdminReset.json();
    assert(
      subOnAdminReset.status === 403 && subOnAdminJson.error?.code === "ROLE_MISMATCH",
      "SUBMITTER email rejected with 403 ROLE_MISMATCH on ADMIN password reset"
    );

    const revOnAdminReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.22" },
        body: JSON.stringify({ email: revUser.email, expectedRole: "ADMIN" }),
      })
    );
    assert(revOnAdminReset.status === 403, "REVIEWER email rejected with 403 ROLE_MISMATCH on ADMIN password reset");

    const adminOnRevReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.23" },
        body: JSON.stringify({ email: adminUser.email, expectedRole: "REVIEWER" }),
      })
    );
    assert(adminOnRevReset.status === 403, "ADMIN email rejected with 403 ROLE_MISMATCH on REVIEWER password reset");

    const adminOnSubReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.24" },
        body: JSON.stringify({ email: adminUser.email, expectedRole: "SUBMITTER" }),
      })
    );
    assert(adminOnSubReset.status === 403, "ADMIN email rejected with 403 ROLE_MISMATCH on SUBMITTER password reset");

    const suspendedReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.25" },
        body: JSON.stringify({ email: suspendedUser.email, expectedRole: "SUBMITTER" }),
      })
    );
    const suspendedJson = await suspendedReset.json();
    assert(
      suspendedReset.status === 403 && suspendedJson.error?.code === "ACCOUNT_SUSPENDED",
      "SUSPENDED account blocked from resetting password with 403 ACCOUNT_SUSPENDED"
    );

    const validAdminReset = await forgotPostRoute(
      new NextRequest("http://localhost/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.26" },
        body: JSON.stringify({ email: adminUser.email, expectedRole: "ADMIN" }),
      })
    );
    const validAdminJson = await validAdminReset.json();
    assert(
      validAdminReset.status === 200 && Boolean(validAdminJson.data?.devPreviewResetUrl),
      "Matching ADMIN email passes RBAC check and issues password reset link"
    );

    const adminToken = new URL(validAdminJson.data.devPreviewResetUrl).searchParams.get("token");
    const adminResetFinish = await resetPasswordWithToken({
      token: adminToken,
      newPassword: "AdminUpdated99",
      clientIp: "127.0.0.1",
    });
    assert(
      adminResetFinish.status === 200 && adminResetFinish.data?.role === "ADMIN",
      "ADMIN reset token updates password cleanly and returns role=ADMIN"
    );
  } finally {
    const cleanupIds = [subUser.id, revUser.id, adminUser.id, suspendedUser.id];
    await prisma.rateLimitBucket.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "pw-reset:ip:203.0.113." } },
          { key: { startsWith: "pw-reset:email:" } },
        ],
      },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { userId: { in: cleanupIds } },
    });
    await prisma.auditLog.deleteMany({
      where: { entity: "User", entityId: { in: cleanupIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: cleanupIds } } });
    await prisma.$disconnect();
  }

  console.log(`\n========================================================`);
  console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

runAuthProfilePasswordTests().catch((err) => {
  console.error("Test suite error:", err);
  process.exit(1);
});
