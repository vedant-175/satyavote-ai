import { getCurrentUser } from "@/lib/security/rbac";
import { getPublicClaims } from "@/lib/claims/service";
import { PublicClaimsClient } from "./claims-client";

export const dynamic = "force-dynamic";

export default async function PublicClaimsPage() {
  const [user, initialData] = await Promise.all([
    getCurrentUser(),
    getPublicClaims({
      page: 1,
      limit: 6,
      sort: "recency",
      summary: true,
    }),
  ]);

  return (
    <PublicClaimsClient
      initialClaims={JSON.parse(JSON.stringify(initialData.claims || []))}
      initialTotal={initialData.total || 0}
      initialTotalPages={initialData.totalPages || 1}
      userRole={user?.role || null}
    />
  );
}
