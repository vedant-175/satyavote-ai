import { prisma } from "@/lib/db/prisma";

/**
 * Fetches full submission verification status, atomic claims, evidence, and pipeline runs.
 */
export async function getSubmissionResultById(id) {
  if (!id || typeof id !== "string") return null;

  return await prisma.submission.findUnique({
    where: { id },
    include: {
      claims: {
        include: {
          evidence: {
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      pipelineRuns: {
        orderBy: { startedAt: "asc" },
      },
    },
  });
}
