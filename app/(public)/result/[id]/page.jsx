import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import {
  fetchSubmissionForAuthorizedDetail,
  getAuthorizedSubmissionDetail,
} from "@/lib/submissions/service";
import { ResultClient } from "./result-client";

export const dynamic = "force-dynamic";

export default async function SubmissionResultPage({ params }) {
  const { id } = await params;
  const [user, preloadedSubmission] = await Promise.all([
    getCurrentUser(),
    fetchSubmissionForAuthorizedDetail(id),
  ]);
  const result = await getAuthorizedSubmissionDetail({ id, user, preloadedSubmission });

  if (result.status === 401 && !user) {
    redirect(`/login?callbackUrl=/result/${id}`);
  }

  return (
    <ResultClient
      id={id}
      initialData={result.status === 200 ? JSON.parse(JSON.stringify(result.data)) : null}
      initialError={result.error ? result.error.message : null}
    />
  );
}
