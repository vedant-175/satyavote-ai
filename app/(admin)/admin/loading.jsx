import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function AdminLoading() {
  return <PageSkeleton title="Loading admin view..." cards={4} narrow={false} />;
}
