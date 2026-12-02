import { redirect } from "next/navigation";
import { getCurrentUser, peekJwtSession } from "@/lib/security/rbac";
import {
  fetchSubmissionForAuthorizedDetail,
  fetchSubmissionV2MetadataBySubmissionId,
  getAuthorizedSubmissionDetail,
} from "@/lib/submissions/service";
import { ResultClient } from "./result-client";

export const dynamic = "force-dynamic";

export default async function SubmissionResultPage({ params }) {
  const [{ id }, jwtUser] = await Promise.all([params, peekJwtSession()]);
  const preloadedUserId = jwtUser?.id || null;

  const [user, preloadedSubmission, preloadedV2Map] = await Promise.all([
    jwtUser ? getCurrentUser() : Promise.resolve(null),
    fetchSubmissionForAuthorizedDetail(id, preloadedUserId),
    fetchSubmissionV2MetadataBySubmissionId(id),
  ]);
  const result = await getAuthorizedSubmissionDetail({
    id,
    user,
    preloadedSubmission,
    preloadedV2Map,
    preloadedUserId,
  });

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
