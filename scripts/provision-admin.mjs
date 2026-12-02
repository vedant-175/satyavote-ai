#!/usr/bin/env node
/**
 * One-time CLI tool to promote an existing ACTIVE account to ADMIN.
 * Never runs automatically on server startup and never accepts or prints credentials.
 *
 * Usage:
 *   node scripts/provision-admin.mjs --email admin@example.com --confirm
 *   ADMIN_PROVISION_EMAIL=admin@example.com CONFIRM_ADMIN_PROVISION=true npm run admin:provision
 */

import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function loadLocalEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

function parseArgs(argv) {
  let email = process.env.ADMIN_PROVISION_EMAIL || "";
  let confirmed = process.env.CONFIRM_ADMIN_PROVISION === "true";

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--email" && argv[i + 1]) {
      email = argv[i + 1];
      i++;
    } else if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
    } else if (arg === "--confirm") {
      confirmed = true;
    }
  }
  return { email: email.trim().toLowerCase(), confirmed };
}

async function main() {
  loadLocalEnv();
  const { email, confirmed } = parseArgs(process.argv.slice(2));

  if (!email) {
    console.error("ERROR: Missing email. Provide --email <existing-account-email> or ADMIN_PROVISION_EMAIL.");
    process.exit(1);
  }

  if (!confirmed) {
    console.error(
      "REFUSED: Explicit confirmation required. Re-run with --confirm or CONFIRM_ADMIN_PROVISION=true."
    );
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const { provisionInitialAdminByEmail } = await import("../lib/admin/provisioning.js");
    const outcome = await provisionInitialAdminByEmail({
      email,
      prismaClient: prisma,
      mechanism: "CLI_PROVISION",
    });

    if (outcome.alreadyAdmin) {
      console.log(`Account '${outcome.user.email}' (${outcome.user.id}) is already an ADMIN.`);
    } else {
      console.log(
        `Promoted account '${outcome.user.email}' (${outcome.user.id}) to ADMIN and recorded AuditLog event ADMIN_PROVISIONED.`
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[AdminProvision] Failed:", err?.message || err);
  process.exit(1);
});
