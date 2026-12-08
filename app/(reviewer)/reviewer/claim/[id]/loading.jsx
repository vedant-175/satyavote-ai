import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function ReviewerClaimLoading() {
  return <PageSkeleton title="Loading claim review..." cards={3} />;
}
