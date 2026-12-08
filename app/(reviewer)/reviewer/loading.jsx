import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function ReviewerLoading() {
  return <PageSkeleton title="Loading review queue..." cards={4} />;
}
