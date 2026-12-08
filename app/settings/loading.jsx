import { PageSkeleton } from "@/components/ui/LoadingIndicator";

export default function SettingsLoading() {
  return <PageSkeleton title="Loading profile settings..." cards={2} />;
}
