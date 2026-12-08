import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function AnalyticsLoading() {
  return <PageSkeleton title="Loading analytics..." cards={4} />;
}
