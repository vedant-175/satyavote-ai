import { prisma } from "../lib/db/prisma";
import { hasRole } from "../lib/security/rbac";
import { POST as registerUser } from "../app/api/auth/register/route";
import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
async function runTests() {
    console.log("==================================================");
    console.log("🧪 RUNNING PHASE 0 TEST SUITE: DB & RBAC SECURITY");
    console.log("==================================================\n");
    let passed = 0;
    let failed = 0;
    function assert(condition, testName) {
        if (condition) {
            console.log(`  ✅ PASS: ${testName}`);
            passed++;
        }
        else {
            console.error(`  ❌ FAIL: ${testName}`);
            failed++;
        }
    }
    // TEST 1: Database Connectivity and Models
    console.log("--- 1. Database & Schema Verification ---");
    const users = await prisma.user.findMany({ orderBy: { role: "asc" } });
    assert(users.length >= 3, `Found ${users.length} seeded users (expected at least 3)`);
    const submitter =
        users.find((u) => u.email === "submitter@electionverify.org") ||
        users.find((u) => u.role === Role.SUBMITTER);
    const reviewer =
        users.find((u) => u.email === "reviewer@electionverify.org") ||
        users.find((u) => u.role === Role.REVIEWER);
    const admin =
        users.find((u) => u.email === "admin@electionverify.org") ||
        users.find((u) => u.role === Role.ADMIN);
    assert(!!submitter, "SUBMITTER user exists in database");
    assert(!!reviewer, "REVIEWER user exists in database");
    assert(!!admin, "ADMIN user exists in database");
    const sources = await prisma.sourceProfile.findMany();
    assert(sources.length >= 7, `Authoritative sources seeded (${sources.length} sources)`);
    const claims = await prisma.claim.findMany({ include: { evidence: true } });
    assert(claims.length >= 1, `Atomic claims seeded (${claims.length} claims)`);
    assert(claims[0]?.evidence?.length >= 2, `Claim #${claims[0]?.id?.slice(0, 8)} has ${claims[0]?.evidence?.length} grounded evidence items`);
    const audits = await prisma.auditLog.findMany();
    assert(audits.length >= 1, `System audit logs seeded (${audits.length} logs)`);
    // TEST 2: Password Security & Credentials Verification
    console.log("\n--- 2. Credentials & Password Hashing ---");
    if (submitter) {
        const valid = await bcrypt.compare("Submitter@123", submitter.passwordHash);
        const invalid = await bcrypt.compare("WrongPassword", submitter.passwordHash);
        assert(valid, "Submitter password matches hashed salt");
        assert(!invalid, "Invalid password correctly rejected");
    }
    if (reviewer) {
        const valid = await bcrypt.compare("Reviewer@123", reviewer.passwordHash);
        assert(valid, "Reviewer password matches hashed salt");
    }
    if (admin) {
        const valid = await bcrypt.compare("Admin@123", admin.passwordHash);
        assert(valid, "Admin password matches hashed salt");
    }
    // TEST 3: RBAC Role Logic & Permission Hierarchy
    console.log("\n--- 3. Role-Based Access Control (RBAC) Logic ---");
    // Admin routes: ONLY ADMIN
    assert(hasRole(Role.ADMIN, [Role.ADMIN]), "ADMIN can access /admin route");
    assert(!hasRole(Role.REVIEWER, [Role.ADMIN]), "REVIEWER cannot access /admin route");
    assert(!hasRole(Role.SUBMITTER, [Role.ADMIN]), "SUBMITTER cannot access /admin route");
    assert(!hasRole(undefined, [Role.ADMIN]), "Guest/Anonymous cannot access /admin route");
    // Reviewer routes: REVIEWER and ADMIN
    assert(hasRole(Role.REVIEWER, [Role.REVIEWER, Role.ADMIN]), "REVIEWER can access /reviewer queue");
    assert(hasRole(Role.ADMIN, [Role.REVIEWER, Role.ADMIN]), "ADMIN can access /reviewer queue");
    assert(!hasRole(Role.SUBMITTER, [Role.REVIEWER, Role.ADMIN]), "SUBMITTER cannot access /reviewer queue");
    assert(!hasRole(null, [Role.REVIEWER, Role.ADMIN]), "Guest/Anonymous cannot access /reviewer queue");
    // Submitter routes: Any authenticated user
    assert(hasRole(Role.SUBMITTER, [Role.SUBMITTER, Role.REVIEWER, Role.ADMIN]), "SUBMITTER can access user submission areas");
    assert(hasRole(Role.REVIEWER, [Role.SUBMITTER, Role.REVIEWER, Role.ADMIN]), "REVIEWER can access user submission areas");
    assert(hasRole(Role.ADMIN, [Role.SUBMITTER, Role.REVIEWER, Role.ADMIN]), "ADMIN can access user submission areas");
    console.log("\n--- 4. Citizen Registration & Privilege Escalation Prevention ---");
    const testRegEmail = `citizen_${Date.now()}@example.com`;
    const reqEscalation = new NextRequest("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.42" },
        body: JSON.stringify({
            name: "Test Citizen",
            email: testRegEmail,
            password: "Password123",
            role: "ADMIN", // Attempted privilege escalation
        }),
    });
    const regRes = await registerUser(reqEscalation);
    const regJson = await regRes.json();
    assert(regRes.status === 201, "Valid citizen registration returns 201 Created");
    assert(regJson?.data?.user?.role === "SUBMITTER", "Server forces role=SUBMITTER even if role=ADMIN is supplied");
    assert(regJson?.data?.user?.passwordHash === undefined, "Registration response never leaks passwordHash");
    const dupRes = await registerUser(new NextRequest("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.43" },
        body: JSON.stringify({ name: "Test Citizen", email: testRegEmail, password: "Password123" }),
    }));
    assert(dupRes.status === 409, "Duplicate email registration rejected with 409 Conflict");
    // Cleanup temporary registered test user & audit log
    if (regJson?.data?.user?.id) {
        await prisma.auditLog.deleteMany({ where: { entity: "User", entityId: regJson.data.user.id } });
        await prisma.user.delete({ where: { id: regJson.data.user.id } });
    }
    console.log("\n==================================================");
    console.log(`SUMMARY: ${passed} Passed, ${failed} Failed`);
    console.log("==================================================");
    await prisma.$disconnect();
    if (failed > 0) {
        process.exit(1);
    }
}
runTests().catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
});
