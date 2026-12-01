import { Card } from "../../../../components/ui/Card";

export default function NotificationsLoading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading notifications">
      <div className="h-9 w-56 animate-pulse rounded bg-gray-200" />
      <Card padding="md">
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
          Loading your notifications…
        </div>
      </Card>
    </div>
  );
}
