import { auth } from "@/auth";
import { getPublicClaims } from "@/lib/claims/service";
import { PublicClaimsClient } from "./claims-client";

export const dynamic = "force-dynamic";

export default async function PublicClaimsPage() {
  const [session, initialData] = await Promise.all([
    auth(),
    getPublicClaims({
      page: 1,
      limit: 6,
      sort: "recency",
      summary: true,
    }),
  ]);

  return (
    <PublicClaimsClient
      initialClaims={initialData.claims}
      initialTotal={initialData.total}
      initialTotalPages={initialData.totalPages}
      userRole={session?.user?.role || null}
    />
  );
}
