import { getSubmissionResultById } from "@/lib/submissions/service";
import { ResultClient } from "./result-client";

export const dynamic = "force-dynamic";

export default async function SubmissionResultPage({ params }) {
  const { id } = await params;
  const submission = await getSubmissionResultById(id);

  return (
    <ResultClient
      id={id}
      initialData={submission}
      initialError={submission ? null : "Submission not found. Please verify the ID."}
    />
  );
}
