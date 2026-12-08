import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function ClaimDetailLoading() {
  return <PageSkeleton title="Loading claim report..." cards={2} />;
}
