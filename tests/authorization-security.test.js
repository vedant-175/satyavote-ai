import { NextRequest } from "next/server";
import { prisma } from "../lib/db/prisma";
import { GET as getSubmissionByIdRoute } from "../app/api/submissions/[id]/route";
import { GET as listSubmissionsRoute, POST as createSubmissionRoute } from "../app/api/submissions/route";
import { POST as runPipelineRoute } from "../app/api/pipeline/run/route";
import { GET as reviewerQueueRoute } from "../app/api/reviewer/queue/route";
import { GET as adminAuditRoute } from "../app/api/admin/audit-logs/route";
import { getAuthorizedSubmissionDetail, getAuthorizedSubmissionImage, getAuthorizedSubmissionsList, } from "../lib/submissions/service";
import { authorizeAndExecutePipelineRun } from "../lib/pipeline/trigger-service";
import { resolveAuthSecret, isMockModeAllowed } from "../lib/security/env";
async function runAuthorizationSecurityTests() {
    console.log("========================================================");
    console.log("🔐 PHASE M TEST SUITE 1: AUTHORIZATION & API SECURITY");
    console.log("========================================================\n");
    let passed = 0;
    let failed = 0;
    function assert(cond, label) {
        if (cond) {
            console.log(`  ✅ PASS: ${label}`);
            passed++;
        }
        else {
            console.error(`  ❌ FAIL: ${label}`);
            failed++;
        }
    }
    // Provision isolated test users
    const ts = Date.now();
    const citizenA = await prisma.user.create({
        data: { name: "Citizen A", email: `citA.${ts}@test.local`, passwordHash: "h", role: "SUBMITTER" },
    });
    const citizenB = await prisma.user.create({
        data: { name: "Citizen B", email: `citB.${ts}@test.local`, passwordHash: "h", role: "SUBMITTER" },
    });
    const reviewer = await prisma.user.create({
        data: { name: "Reviewer Test", email: `rev.${ts}@test.local`, passwordHash: "h", role: "REVIEWER" },
    });
    const admin = await prisma.user.create({
        data: { name: "Admin Test", email: `adm.${ts}@test.local`, passwordHash: "h", role: "ADMIN" },
    });
    const privateSubA = await prisma.submission.create({
        data: {
            type: "TEXT",
            rawText: "Private uncertified citizen A rumor text.",
            language: "en",
            status: "RECEIVED",
            submitterId: citizenA.id,
            isDemo: true,
        },
    });
    const aiSuggestedSubA = await prisma.submission.create({
        data: {
            type: "TEXT",
            rawText: "Submitted text awaiting reviewer queue inspection.",
            language: "en",
            status: "AI_SUGGESTED",
            submitterId: citizenA.id,
            isDemo: true,
        },
    });
    const publishedSubA = await prisma.submission.create({
        data: {
            type: "TEXT",
            rawText: "Published public fact check content.",
            language: "en",
            status: "PUBLISHED",
            submitterId: citizenA.id,
            isDemo: true,
            claims: {
                create: {
                    text: "Published claim for public catalog verification.",
                    aiVerdict: "CONTRADICTED",
                    aiConfidence: 0.9,
                    finalVerdict: "CONTRADICTED",
                    finalNote: "Verified public debunk.",
                    reviewedById: reviewer.id,
                    publishedAt: new Date(),
                    isDemo: true,
                },
            },
        },
    });
    try {
        // 1. Live Next.js Route Handler anonymous fail-closed tests
        const reqBase = new NextRequest("http://localhost:3000/api/submissions");
        const anonList = await listSubmissionsRoute(reqBase);
        assert(anonList.status === 401, "Anonymous GET /api/submissions rejected with 401");
        const anonCreate = await createSubmissionRoute(new NextRequest("http://localhost:3000/api/submissions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: "TEXT", rawText: "Attempt without login" }),
        }));
        assert(anonCreate.status === 401, "Anonymous POST /api/submissions rejected with 401");
        const anonPrivDetail = await getSubmissionByIdRoute(reqBase, {
            params: Promise.resolve({ id: privateSubA.id }),
        });
        const anonMissingDetail = await getSubmissionByIdRoute(reqBase, {
            params: Promise.resolve({ id: "nonexistent-sub-id-999" }),
        });
        assert(anonPrivDetail.status === 401, "Anonymous user blocked from private submission (401)");
        assert(anonPrivDetail.status === anonMissingDetail.status, "Anonymous response does not leak whether a private record exists vs nonexistent");
        const anonPubDetail = await getSubmissionByIdRoute(reqBase, {
            params: Promise.resolve({ id: publishedSubA.id }),
        });
        const anonPubJson = await anonPubDetail.json();
        assert(anonPubDetail.status === 200, "Anonymous user can view explicitly PUBLISHED submission");
        assert(anonPubJson.data.submitterId === undefined && anonPubJson.data.rawText === undefined, "Public submission projection strips submitterId, rawText, and internal runs");
        const anonPipeline = await runPipelineRoute(new NextRequest("http://localhost:3000/api/pipeline/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ submissionId: privateSubA.id, force: true }),
        }));
        assert(anonPipeline.status === 401, "Anonymous POST /api/pipeline/run rejected with 401");
        const anonReviewer = await reviewerQueueRoute(new NextRequest("http://localhost:3000/api/reviewer/queue"));
        assert(anonReviewer.status === 401, "Anonymous GET /api/reviewer/queue rejected with 401");
        const anonAdmin = await adminAuditRoute(new NextRequest("http://localhost:3000/api/admin/audit-logs"));
        assert(anonAdmin.status === 401, "Anonymous GET /api/admin/audit-logs rejected with 401");
        // 2. Citizen-to-citizen isolation & existence non-leakage
        const ownView = await getAuthorizedSubmissionDetail({ id: privateSubA.id, user: citizenA });
        assert(ownView.status === 200 && ownView.data.id === privateSubA.id, "Citizen A retrieves own private submission");
        const otherView = await getAuthorizedSubmissionDetail({ id: privateSubA.id, user: citizenB });
        const missingView = await getAuthorizedSubmissionDetail({ id: "nonexistent-cuid-1234", user: citizenB });
        assert(otherView.status === 404, "Citizen B blocked from Citizen A private submission");
        assert(otherView.status === missingView.status && otherView.error?.message === missingView.error?.message, "Citizen cross-access does not leak private record existence");
        const imgCrossAccess = await getAuthorizedSubmissionImage({ id: privateSubA.id, user: citizenB });
        assert(imgCrossAccess.status === 404, "Citizen B cannot access Citizen A private image object");
        const citBList = await getAuthorizedSubmissionsList({ user: citizenB, page: 1, limit: 20 });
        assert(citBList.submissions.every((s) => s.id !== privateSubA.id), "Citizen B submission list strictly excludes Citizen A records");
        // 3. Reviewer & Admin boundaries
        const revRawDraft = await getAuthorizedSubmissionDetail({ id: privateSubA.id, user: reviewer });
        assert(revRawDraft.status === 403, "Reviewer blocked from raw RECEIVED draft outside review workflow");
        const revWorkflow = await getAuthorizedSubmissionDetail({ id: aiSuggestedSubA.id, user: reviewer });
        assert(revWorkflow.status === 200, "Reviewer can inspect AI_SUGGESTED workflow record");
        const adminView = await getAuthorizedSubmissionDetail({ id: privateSubA.id, user: admin });
        assert(adminView.status === 200, "Admin has authorized access to submission record");
        // 4. Pipeline retry & force-lock authorization
        const otherRetry = await authorizeAndExecutePipelineRun({
            user: citizenB,
            body: { submissionId: privateSubA.id, force: false },
        });
        assert(otherRetry.status === 404, "Citizen B cannot retry Citizen A submission");
        const citForceRetry = await authorizeAndExecutePipelineRun({
            user: citizenA,
            body: { submissionId: privateSubA.id, force: true },
        });
        assert(citForceRetry.status === 403, "Citizen cannot bypass processing lock with force=true");
        const citAiSuggestedRetry = await authorizeAndExecutePipelineRun({
            user: citizenA,
            body: { submissionId: aiSuggestedSubA.id, force: false },
        });
        assert(citAiSuggestedRetry.status === 403, "Citizen cannot retry already processed AI_SUGGESTED submission");
        const revForcePublished = await authorizeAndExecutePipelineRun({
            user: reviewer,
            body: { submissionId: publishedSubA.id, force: true },
        });
        assert(revForcePublished.status === 403, "Reviewer cannot force pipeline rerun to alter PUBLISHED verdict");
        // 5. Production secret & mock-mode guards
        const origNodeEnv = process.env.NODE_ENV;
        const origAuthSecret = process.env.AUTH_SECRET;
        const origUseMocks = process.env.USE_MOCKS;
        process.env.NODE_ENV = "production";
        delete process.env.AUTH_SECRET;
        let secretFailedClosed = false;
        try {
            resolveAuthSecret();
        }
        catch {
            secretFailedClosed = true;
        }
        assert(secretFailedClosed, "Production throws fail-closed error when AUTH_SECRET is missing");
        process.env.USE_MOCKS = "true";
        let prodMocksRejected = false;
        try {
            isMockModeAllowed();
        }
        catch {
            prodMocksRejected = true;
        }
        assert(prodMocksRejected, "Production rejects USE_MOCKS=true fail-closed");
        process.env.NODE_ENV = origNodeEnv;
        process.env.AUTH_SECRET = origAuthSecret;
        process.env.USE_MOCKS = origUseMocks;
    }
    finally {
        await prisma.auditLog.deleteMany({ where: { actorId: { in: [citizenA.id, citizenB.id, reviewer.id, admin.id] } } });
        await prisma.submission.deleteMany({ where: { id: { in: [privateSubA.id, aiSuggestedSubA.id, publishedSubA.id] } } });
        await prisma.user.deleteMany({ where: { id: { in: [citizenA.id, citizenB.id, reviewer.id, admin.id] } } });
        await prisma.$disconnect();
    }
    console.log(`\nSUMMARY: ${passed} Passed, ${failed} Failed`);
    if (failed > 0)
        process.exit(1);
}
runAuthorizationSecurityTests().catch((err) => {
    console.error("Authorization tests failed:", err);
    process.exit(1);
});
