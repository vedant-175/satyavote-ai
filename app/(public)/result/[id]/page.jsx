import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/security/rbac";
import { getAuthorizedSubmissionDetail } from "@/lib/submissions/service";
import { ResultClient } from "./result-client";

export const dynamic = "force-dynamic";

export default async function SubmissionResultPage({ params }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const result = await getAuthorizedSubmissionDetail({ id, user });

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
