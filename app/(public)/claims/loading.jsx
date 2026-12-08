import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function ClaimsLoading() {
  return <PageSkeleton title="Loading public claims..." cards={2} />;
}
