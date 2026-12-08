import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function DashboardLoading() {
  return <PageSkeleton title="Loading dashboard..." cards={4} />;
}
