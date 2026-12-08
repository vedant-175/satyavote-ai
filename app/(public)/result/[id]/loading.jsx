import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function ResultLoading() {
  return <PageSkeleton title="Loading verification tracker..." cards={4} />;
}
