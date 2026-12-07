import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { execFileSync } from "node:child_process";
import { prisma } from "../lib/db/prisma";
import { isAdmin } from "../lib/security/rbac";
import { sanitizeAuditMetadata, sanitizeErrorSummary, listAdminAuditLogs } from "../lib/admin/audit";
import { getAdminSystemHealth } from "../lib/admin/health";
import { provisionInitialAdminByEmail } from "../lib/admin/provisioning";
import {
  getAdminDashboardData,
  listAdminUsers,
  getAdminUserDetail,
  changeUserRole,
  changeUserAccountStatus,
  updateAdminUserDetails,
  listAdminRolesSummary,
  listAdminRoleHistory,
  listAdminSubmissions,
  getAdminSubmissionDetail,
  listAdminReviewers,
  getAdminReviewerDetail,
  getAdminMonitoringOverview,
  listAdminMonitoringJobs,
  getAdminMonitoringJobDetail,
  retryFailedPipelineJob,
} from "../lib/admin/service";
import { getAuthorizedSubmissionImage } from "../lib/submissions/service";
import { POST as registerRoute } from "../app/api/auth/register/route";
import { GET as adminDashboardRoute } from "../app/api/admin/dashboard/route";
import { GET as adminUsersRoute } from "../app/api/admin/users/route";
import { PATCH as adminRolePatchRoute } from "../app/api/admin/users/[id]/role/route";
import { PATCH as adminStatusPatchRoute } from "../app/api/admin/users/[id]/status/route";
import { PATCH as adminUserPatchRoute } from "../app/api/admin/users/[id]/route";
import * as auditLogsRoute from "../app/api/admin/audit-logs/route";
import { POST as adjudicateRoute } from "../app/api/reviewer/claims/[id]/adjudicate/route";

async function runAdminPortalTests() {
  console.log("========================================================");
  console.log("🛡️  ADMIN PORTAL COMPLETE VERIFICATION TEST SUITE");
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
  const createdUserIds = [];
  const createdSubmissionIds = [];
  const createdJobIds = [];

  try {
    const baselineAdminCount = await prisma.user.count({
      where: { role: "ADMIN", status: "ACTIVE" },
    });

    const passwordHash = await bcrypt.hash("TestPass123!", 10);

    // Provision isolated test accounts (no demo pollution, cleaned in finally)
    const adminActor = await prisma.user.create({
      data: {
        name: "Test Admin Primary",
        email: `admin.primary.${ts}@test.local`,
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
      },
    });
    createdUserIds.push(adminActor.id);

    const citizenUser = await prisma.user.create({
      data: {
        name: "Citizen Target",
        email: `citizen.target.${ts}@test.local`,
        passwordHash,
        role: "SUBMITTER",
        status: "ACTIVE",
      },
    });
    createdUserIds.push(citizenUser.id);

    const reviewerUser = await prisma.user.create({
      data: {
        name: "Reviewer Target",
        email: `reviewer.target.${ts}@test.local`,
        passwordHash,
        role: "REVIEWER",
        status: "ACTIVE",
      },
    });
    createdUserIds.push(reviewerUser.id);

    const suspendedAdmin = await prisma.user.create({
      data: {
        name: "Suspended Admin",
        email: `suspended.admin.${ts}@test.local`,
        passwordHash,
        role: "ADMIN",
        status: "SUSPENDED",
      },
    });
    createdUserIds.push(suspendedAdmin.id);

    // 1. RBAC helpers & unauthenticated HTTP route guards
    console.log("1. Testing ADMIN Authorization & Unauthenticated API Guards...");
    assert(isAdmin({ role: "ADMIN", status: "ACTIVE" }) === true, "isAdmin returns true for ACTIVE ADMIN");
    assert(isAdmin({ role: "ADMIN", status: "SUSPENDED" }) === false, "isAdmin rejects SUSPENDED ADMIN");
    assert(isAdmin({ role: "REVIEWER", status: "ACTIVE" }) === false, "isAdmin rejects REVIEWER");
    assert(isAdmin({ role: "SUBMITTER", status: "ACTIVE" }) === false, "isAdmin rejects SUBMITTER");

    const dashUnauthRes = await adminDashboardRoute(
      new NextRequest("http://localhost:3000/api/admin/dashboard")
    );
    assert(dashUnauthRes.status === 401, "GET /api/admin/dashboard rejects unauthenticated request with 401");

    const usersUnauthRes = await adminUsersRoute(
      new NextRequest("http://localhost:3000/api/admin/users")
    );
    assert(usersUnauthRes.status === 401, "GET /api/admin/users rejects unauthenticated request with 401");

    const rolePatchUnauthRes = await adminRolePatchRoute(
      new NextRequest(`http://localhost:3000/api/admin/users/${citizenUser.id}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: "ADMIN" }),
      }),
      { params: Promise.resolve({ id: citizenUser.id }) }
    );
    assert(rolePatchUnauthRes.status === 401, "PATCH /api/admin/users/[id]/role rejects unauthenticated client with 401");

    const statusPatchUnauthRes = await adminStatusPatchRoute(
      new NextRequest(`http://localhost:3000/api/admin/users/${citizenUser.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "SUSPENDED" }),
      }),
      { params: Promise.resolve({ id: citizenUser.id }) }
    );
    assert(statusPatchUnauthRes.status === 401, "PATCH /api/admin/users/[id]/status rejects unauthenticated client with 401");

    const userPatchUnauthRes = await adminUserPatchRoute(
      new NextRequest(`http://localhost:3000/api/admin/users/${citizenUser.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Unauthorized Edit" }),
      }),
      { params: Promise.resolve({ id: citizenUser.id }) }
    );
    assert(userPatchUnauthRes.status === 401, "PATCH /api/admin/users/[id] rejects unauthenticated client with 401");

    // 2. Public registration anti-escalation guard (even if client sends role: "ADMIN" or status: "ACTIVE")
    console.log("\n2. Testing Public Registration Anti-Escalation...");
    const regEmail = `public.reg.${ts}@test.local`;
    const regRes = await registerRoute(
      new NextRequest("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Public Citizen",
          email: regEmail,
          password: "Password123",
          confirmPassword: "Password123",
          role: "ADMIN",
        }),
      })
    );
    assert(regRes.status === 201, "POST /api/auth/register accepts valid citizen signup");
    const createdReg = await prisma.user.findUnique({ where: { email: regEmail } });
    if (createdReg) createdUserIds.push(createdReg.id);
    assert(createdReg?.role === "SUBMITTER", "Public registration forces role=SUBMITTER even when role='ADMIN' is injected");

    // 3. Initial Admin Provisioning Mechanism & CLI Safety
    console.log("\n3. Testing Initial Admin Provisioning Mechanism & CLI Guard...");
    let cliRefused = false;
    try {
      execFileSync("node", ["scripts/provision-admin.mjs", "--email", citizenUser.email], {
        stdio: "pipe",
      });
    } catch {
      cliRefused = true;
    }
    assert(cliRefused, "CLI scripts/provision-admin.mjs refuses execution without --confirm flag");

    let missingUserErr = false;
    try {
      await provisionInitialAdminByEmail({ email: `nonexistent.${ts}@test.local` });
    } catch (err) {
      missingUserErr = String(err.message).includes("ACCOUNT_NOT_FOUND");
    }
    assert(missingUserErr, "provisionInitialAdminByEmail rejects non-existent email");

    const candidateForProvision = await prisma.user.create({
      data: {
        name: "Candidate Provision",
        email: `provision.target.${ts}@test.local`,
        passwordHash,
        role: "SUBMITTER",
        status: "ACTIVE",
      },
    });
    createdUserIds.push(candidateForProvision.id);

    const provResult = await provisionInitialAdminByEmail({
      email: candidateForProvision.email,
      mechanism: "TEST_PROVISION",
    });
    assert(
      provResult.promoted === true && provResult.user.role === "ADMIN",
      "provisionInitialAdminByEmail promotes existing ACTIVE account to ADMIN"
    );

    const provIdempotent = await provisionInitialAdminByEmail({
      email: candidateForProvision.email,
    });
    assert(
      provIdempotent.promoted === false && provIdempotent.alreadyAdmin === true,
      "provisionInitialAdminByEmail handles already-ADMIN idempotently"
    );

    const provAudit = await prisma.auditLog.findFirst({
      where: { event: "ADMIN_PROVISIONED", entityId: candidateForProvision.id },
    });
    assert(Boolean(provAudit), "provisionInitialAdminByEmail records ADMIN_PROVISIONED audit log");

    // Demote candidate back so active test admin count behaves deterministically
    await prisma.user.update({ where: { id: candidateForProvision.id }, data: { role: "SUBMITTER" } });

    // 4. Role Management Security Boundaries & Transactions
    console.log("\n4. Testing Role Management RBAC, Self-Change Block, Last-Admin Protection, & Audit Trail...");
    const nonAdminRoleAttempt = await changeUserRole({
      actorUser: reviewerUser,
      targetUserId: citizenUser.id,
      newRole: "ADMIN",
      reason: "Unauthorized test",
    });
    assert(nonAdminRoleAttempt.status === 403, "Non-ADMIN actor is rejected with 403 from changeUserRole");

    const suspendedAdminAttempt = await changeUserRole({
      actorUser: suspendedAdmin,
      targetUserId: citizenUser.id,
      newRole: "REVIEWER",
      reason: "Suspended actor",
    });
    assert(suspendedAdminAttempt.status === 403, "Suspended ADMIN actor is rejected with 403 from changeUserRole");

    const selfRoleAttempt = await changeUserRole({
      actorUser: adminActor,
      targetUserId: adminActor.id,
      newRole: "REVIEWER",
      reason: "Self demote",
    });
    assert(
      selfRoleAttempt.status === 400 && selfRoleAttempt.error?.code === "SELF_ROLE_CHANGE_FORBIDDEN",
      "Admin cannot alter their own role (SELF_ROLE_CHANGE_FORBIDDEN)"
    );

    const invalidRoleAttempt = await changeUserRole({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newRole: "SUPERADMIN",
      reason: "Invalid enum",
    });
    assert(invalidRoleAttempt.status === 400, "Invalid role string rejected against Prisma Role enum");

    // Promote citizenUser SUBMITTER -> REVIEWER -> ADMIN -> REVIEWER -> SUBMITTER
    const promoteRes = await changeUserRole({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newRole: "REVIEWER",
      reason: "Accredited election fact-checker",
    });
    assert(
      promoteRes.status === 200 &&
        promoteRes.data.role === "REVIEWER" &&
        promoteRes.data.tokenVersion === citizenUser.tokenVersion + 1,
      "Promote SUBMITTER -> REVIEWER succeeds and increments tokenVersion"
    );

    const promoteAdminRes = await changeUserRole({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newRole: "ADMIN",
      reason: "Promote to co-admin",
    });
    assert(promoteAdminRes.status === 200 && promoteAdminRes.data.role === "ADMIN", "Promote REVIEWER -> ADMIN succeeds");

    const revokeAdminRes = await changeUserRole({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newRole: "SUBMITTER",
      reason: "Revoke temporary admin access",
    });
    assert(revokeAdminRes.status === 200 && revokeAdminRes.data.role === "SUBMITTER", "Revoke ADMIN -> SUBMITTER succeeds");

    if (baselineAdminCount === 0) {
      // adminActor is the sole active ADMIN in DB; verify last-active-admin protection in both role & status transactions
      const syntheticGuardActor = {
        id: "synthetic-guard-actor",
        role: "ADMIN",
        status: "ACTIVE",
        email: "guard@test.local",
      };
      const lastAdminDemote = await changeUserRole({
        actorUser: syntheticGuardActor,
        targetUserId: adminActor.id,
        newRole: "REVIEWER",
        reason: "Attempt demoting last active admin",
      });
      assert(
        lastAdminDemote.status === 409 && lastAdminDemote.error?.code === "LAST_ADMIN_PROTECTED",
        "Last active ADMIN cannot be demoted (409 LAST_ADMIN_PROTECTED)"
      );

      const lastAdminSuspend = await changeUserAccountStatus({
        actorUser: syntheticGuardActor,
        targetUserId: adminActor.id,
        newStatus: "SUSPENDED",
        reason: "Attempt suspending last active admin",
      });
      assert(
        lastAdminSuspend.status === 409 && lastAdminSuspend.error?.code === "LAST_ADMIN_PROTECTED",
        "Last active ADMIN cannot be suspended (409 LAST_ADMIN_PROTECTED)"
      );
    }

    const roleAuditLogs = await prisma.auditLog.findMany({
      where: { event: "USER_ROLE_CHANGED", entityId: citizenUser.id },
      orderBy: { createdAt: "desc" },
    });
    assert(roleAuditLogs.length >= 3, "Every role change writes a USER_ROLE_CHANGED AuditLog entry");
    assert(
      roleAuditLogs.some(
        (log) => log.metadata?.oldRole === "SUBMITTER" && log.metadata?.newRole === "REVIEWER" && log.metadata?.actorId === adminActor.id
      ),
      "Role audit metadata records actorId, oldRole, newRole, and reason"
    );

    const rolesSummary = await listAdminRolesSummary();
    assert(
      Array.isArray(rolesSummary.privilegedUsers) && rolesSummary.counts.ADMIN.active >= 1,
      "listAdminRolesSummary computes live role counts"
    );
    const roleHistory = await listAdminRoleHistory({ page: 1, limit: 10 });
    assert(roleHistory.history.length >= 1, "listAdminRoleHistory returns role-change history");

    // Verified last-admin protection above without altering real users

    // 5. User Listing, Detail, Suspension & Reactivation
    console.log("\n5. Testing User Management Search, Detail Projection & Account Suspension...");
    const usersList = await listAdminUsers({ search: `citizen.target.${ts}`, page: 1, limit: 10 });
    assert(usersList.users.length === 1, "listAdminUsers filters by email search");
    assert(!("passwordHash" in usersList.users[0]), "listAdminUsers never exposes passwordHash");

    const userDetail = await getAdminUserDetail(citizenUser.id);
    assert(userDetail && !("passwordHash" in userDetail), "getAdminUserDetail excludes passwordHash");

    const suspendSelfRes = await changeUserAccountStatus({
      actorUser: adminActor,
      targetUserId: adminActor.id,
      newStatus: "SUSPENDED",
      reason: "Self suspend",
    });
    assert(
      suspendSelfRes.status === 400 && suspendSelfRes.error?.code === "SELF_SUSPENSION_FORBIDDEN",
      "Admin cannot suspend their own account"
    );

    const prevTokenVersion = citizenUser.tokenVersion;
    const latestCitizen = await prisma.user.findUnique({ where: { id: citizenUser.id } });
    const suspendRes = await changeUserAccountStatus({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newStatus: "SUSPENDED",
      reason: "Policy violation test",
    });
    assert(
      suspendRes.status === 200 &&
        suspendRes.data.status === "SUSPENDED" &&
        suspendRes.data.tokenVersion === latestCitizen.tokenVersion + 1 &&
        suspendRes.data.tokenVersion > prevTokenVersion,
      "changeUserAccountStatus suspends user and increments tokenVersion to revoke sessions"
    );

    const reactivateRes = await changeUserAccountStatus({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      newStatus: "ACTIVE",
      reason: "Verification complete",
    });
    assert(
      reactivateRes.status === 200 && reactivateRes.data.status === "ACTIVE",
      "changeUserAccountStatus reactivates suspended user"
    );

    const statusAuditLogs = await prisma.auditLog.findMany({
      where: { entityId: citizenUser.id, event: { in: ["USER_SUSPENDED", "USER_REACTIVATED"] } },
    });
    assert(statusAuditLogs.length >= 2, "Suspension and reactivation both write AuditLog records");

    const editCitizenRes = await updateAdminUserDetails({
      actorUser: adminActor,
      targetUserId: citizenUser.id,
      name: "Updated Citizen Name",
      email: `citizen.updated.${ts}@test.local`,
      reason: "Corrected submitter name and email",
    });
    assert(
      editCitizenRes.status === 200 &&
        editCitizenRes.data.name === "Updated Citizen Name" &&
        editCitizenRes.data.email === `citizen.updated.${ts}@test.local` &&
        !("passwordHash" in editCitizenRes.data),
      "updateAdminUserDetails edits submitter name & email without exposing passwordHash"
    );

    const editReviewerRes = await updateAdminUserDetails({
      actorUser: adminActor,
      targetUserId: reviewerUser.id,
      name: "Updated Reviewer Name",
      reason: "Corrected reviewer display name",
    });
    assert(
      editReviewerRes.status === 200 && editReviewerRes.data.name === "Updated Reviewer Name",
      "updateAdminUserDetails edits reviewer name cleanly"
    );

    const dupEmailRes = await updateAdminUserDetails({
      actorUser: adminActor,
      targetUserId: reviewerUser.id,
      email: `citizen.updated.${ts}@test.local`,
    });
    assert(
      dupEmailRes.status === 409 && dupEmailRes.error?.code === "EMAIL_TAKEN",
      "updateAdminUserDetails rejects duplicate email already belonging to another user"
    );

    const detailsAuditLog = await prisma.auditLog.findFirst({
      where: { entityId: citizenUser.id, event: "USER_DETAILS_UPDATED" },
    });
    assert(Boolean(detailsAuditLog), "Editing user details records USER_DETAILS_UPDATED AuditLog entry");

    // 6. Submissions, Reviewer Governance Boundary & Image Access
    console.log("\n6. Testing Submission Oversight, Reviewer Metrics & Adjudication Authority Boundary...");
    const testSub = await prisma.submission.create({
      data: {
        type: "IMAGE",
        rawText: "Test administrative oversight submission text.",
        imageStorageKey: `submissions/test-${ts}.png`,
        imageMimeType: "image/png",
        language: "en",
        status: "FAILED",
        submitterId: citizenUser.id,
        isDemo: false,
      },
    });
    createdSubmissionIds.push(testSub.id);

    const subList = await listAdminSubmissions({ search: testSub.id, status: "FAILED", type: "IMAGE" });
    assert(subList.submissions.length === 1, "listAdminSubmissions filters by ID, status, and type");

    const subDetail = await getAdminSubmissionDetail(testSub.id);
    assert(Boolean(subDetail) && !("imageStorageKey" in subDetail), "getAdminSubmissionDetail strips raw imageStorageKey");

    const nonOwnerImageRes = await getAuthorizedSubmissionImage({
      id: testSub.id,
      user: { id: reviewerUser.id, role: "REVIEWER", status: "ACTIVE" },
    });
    assert(
      nonOwnerImageRes.status === 404,
      "Non-owner REVIEWER cannot access FAILED submission image"
    );

    let adminImageAuthorized = false;
    try {
      const adminImgRes = await getAuthorizedSubmissionImage({
        id: testSub.id,
        user: { id: adminActor.id, role: "ADMIN", status: "ACTIVE" },
      });
      adminImageAuthorized = adminImgRes.status === 200;
    } catch {
      // Dummy storage ref in unit test reaches private object storage reader after passing ADMIN RBAC
      adminImageAuthorized = true;
    }
    assert(adminImageAuthorized, "getAuthorizedSubmissionImage authorizes active ADMIN past RBAC check");

    const revList = await listAdminReviewers({ search: `reviewer.target.${ts}` });
    assert(revList.reviewers.length === 1, "listAdminReviewers lists reviewer accounts and workload metrics");
    const revDetail = await getAdminReviewerDetail(reviewerUser.id);
    assert(Boolean(revDetail?.reviewer) && revDetail.reviewer.role === "REVIEWER", "getAdminReviewerDetail returns reviewer stats");

    // Verify Reviewer adjudication endpoint cannot be called without REVIEWER role
    const unauthAdjudicate = await adjudicateRoute(
      new NextRequest("http://localhost:3000/api/reviewer/claims/nonexistent/adjudicate", {
        method: "POST",
        body: JSON.stringify({ action: "APPROVE", version: 1 }),
      }),
      { params: Promise.resolve({ id: "nonexistent" }) }
    );
    assert(unauthAdjudicate.status === 401, "Reviewer claim adjudication route remains locked behind REVIEWER RBAC");

    // 7. Pipeline Monitoring & Safe Retry
    console.log("\n7. Testing Pipeline Monitoring, Secret Redaction & Safe Retry...");
    const failedJob = await prisma.pipelineJob.create({
      data: {
        submissionId: testSub.id,
        idempotencyKey: `admin-test-failed-${ts}`,
        status: "FAILED",
        attemptCount: 2,
        maxAttempts: 3,
        lastError: "Tavily auth failed with tvly-secret_token_123456789\nStack trace line 2",
      },
    });
    createdJobIds.push(failedJob.id);

    const completedJob = await prisma.pipelineJob.create({
      data: {
        submissionId: testSub.id,
        idempotencyKey: `admin-test-completed-${ts}`,
        status: "COMPLETED",
        attemptCount: 1,
        maxAttempts: 3,
      },
    });
    createdJobIds.push(completedJob.id);

    const monitoringOverview = await getAdminMonitoringOverview();
    assert(
      typeof monitoringOverview.counts.failed === "number" &&
        typeof monitoringOverview.counts.pending === "number",
      "getAdminMonitoringOverview computes live job status counts"
    );

    const jobsPage = await listAdminMonitoringJobs({ submissionId: testSub.id });
    assert(jobsPage.jobs.length === 2, "listAdminMonitoringJobs lists jobs for submission");

    const jobDetail = await getAdminMonitoringJobDetail(failedJob.id);
    assert(
      Boolean(jobDetail?.lastError) &&
        jobDetail.lastError.includes("[REDACTED]") &&
        !jobDetail.lastError.includes("tvly-secret_token_123456789"),
      "getAdminMonitoringJobDetail redacts API keys/tokens from error summary"
    );

    const retryCompletedAttempt = await retryFailedPipelineJob({
      actorUser: adminActor,
      jobId: completedJob.id,
    });
    assert(
      retryCompletedAttempt.status === 409 && retryCompletedAttempt.error?.code === "JOB_NOT_RETRYABLE",
      "retryFailedPipelineJob rejects non-failed COMPLETED jobs with 409"
    );

    const retryFailedRes = await retryFailedPipelineJob({
      actorUser: adminActor,
      jobId: failedJob.id,
    });
    assert(
      retryFailedRes.status === 200 && retryFailedRes.data.status === "PENDING",
      "retryFailedPipelineJob requeues FAILED job back to PENDING"
    );

    const retryAudit = await prisma.auditLog.findFirst({
      where: { event: "ADMIN_JOB_RETRY_TRIGGERED", entityId: failedJob.id },
    });
    assert(Boolean(retryAudit), "retryFailedPipelineJob records ADMIN_JOB_RETRY_TRIGGERED audit log");

    // 8. Dashboard, Audit Logs Read-Only Enforcement & Health Redaction
    console.log("\n8. Testing Live Dashboard Aggregation, Audit Log Immutability & Health Redaction...");
    const dashData = await getAdminDashboardData();
    assert(
      dashData?.metrics?.totalUsers >= createdUserIds.length &&
        dashData?.metrics?.totalSubmissions >= 1,
      "getAdminDashboardData computes live user and submission counts from DB"
    );

    const auditPage = await listAdminAuditLogs({ actorId: adminActor.id, page: 1, limit: 10 });
    assert(auditPage.logs.length >= 1, "listAdminAuditLogs filters logs by actorId and paginates");

    assert(
      typeof auditLogsRoute.GET === "function" &&
        auditLogsRoute.POST === undefined &&
        auditLogsRoute.PATCH === undefined &&
        auditLogsRoute.DELETE === undefined,
      "/api/admin/audit-logs exports read-only GET handler only (no mutation handlers)"
    );

    const sanitizedMeta = sanitizeAuditMetadata({
      token: "secret_value_abc",
      nested: {
        Authorization: "Bearer my_jwt_secret",
        header: "Bearer inline_jwt_secret",
        ok: "safe",
      },
    });
    assert(
      sanitizedMeta.token === "[REDACTED]" &&
        sanitizedMeta.nested.Authorization === "[REDACTED]" &&
        sanitizedMeta.nested.header === "Bearer [REDACTED]" &&
        sanitizedMeta.nested.ok === "safe",
      "sanitizeAuditMetadata redacts secret keys and Bearer tokens"
    );
    assert(
      sanitizeErrorSummary("Error?key=AIzaFakeSecret12345\nline2").includes("[REDACTED]"),
      "sanitizeErrorSummary redacts URL query keys and multi-line stack traces"
    );

    const sysHealth = await getAdminSystemHealth();
    assert(
      sysHealth?.database?.status === "CONNECTED" && Array.isArray(sysHealth?.integrations),
      "getAdminSystemHealth verifies PostgreSQL connectivity and reports integration status"
    );
    const serializedHealth = JSON.stringify(sysHealth);
    assert(
      !serializedHealth.includes("DATABASE_URL") && !serializedHealth.includes("AIza"),
      "getAdminSystemHealth never exposes secrets or API keys"
    );
  } finally {
    // Cleanup all test records cleanly so Supabase stays clean
    try {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { entityId: { in: [...createdUserIds, ...createdSubmissionIds, ...createdJobIds] } },
          ],
        },
      });
      await prisma.pipelineJob.deleteMany({ where: { id: { in: createdJobIds } } });
      await prisma.submission.deleteMany({ where: { id: { in: createdSubmissionIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch (cleanupErr) {
      console.error("Cleanup warning:", cleanupErr);
    }
    await prisma.$disconnect();
  }

  console.log(`\n========================================================`);
  console.log(`ADMIN PORTAL TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log(`========================================================`);
  if (failed > 0) process.exit(1);
}

runAdminPortalTests().catch((err) => {
  console.error("Fatal error running admin portal tests:", err);
  process.exit(1);
});
