import Link from "next/link";
import { GlobalRole } from "@smartretail/shared";
import { requireRole } from "../../../../lib/auth/helpers";
import { createClient } from "../../../../lib/supabase/server";
import { Card, CardHeader } from "../../../../components/ui/Card";
import { NotificationActionButton } from "./NotificationActionButton";
import {
  dismissNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "./actions";

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const profile = await requireRole([
    GlobalRole.Owner,
    GlobalRole.Admin,
    GlobalRole.Employee,
  ]);
  if (!profile.business_id) throw new Error("Business profile missing");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id,type,title,body,is_read,created_at")
    .eq("recipient_id", profile.id)
    .eq("business_id", profile.business_id)
    .is("dismissed_at", null)
    .order("created_at", { ascending: false })
    .range(0, 99);
  if (error) throw new Error("Could not load notifications");
  const notifications = (data ?? []) as NotificationRow[];
  const prefix =
    profile.global_role === GlobalRole.Admin
      ? "/dashboard/admin"
      : profile.global_role === GlobalRole.Employee
        ? "/dashboard/employee"
        : "/dashboard/owner";
  return (
    <div className="flex flex-col gap-4">
      {params.error && (
        <Card padding="md">
          <p role="alert" className="m-0 text-sm text-red-700">
            {params.error === "save"
              ? "The notification could not be updated. Please try again."
              : params.error === "unavailable"
                ? "This notification is no longer available for your account. Refresh the list and try again."
                : "That notification action could not be completed."}
          </p>
        </Card>
      )}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="mt-1 text-sm text-gray-500">
            Personal alerts for this signed-in account. Dismissing an alert does
            not change the business record.
          </p>
        </div>
        <div className="flex gap-2">
          <form action={markAllNotificationsRead}>
            <NotificationActionButton className="btn-outline rounded-lg px-3 py-2" pendingLabel="Clearing alerts…">
              Clear all
            </NotificationActionButton>
          </form>
          <Link href={prefix} className="btn-outline rounded-lg px-3 py-2">
            Dashboard
          </Link>
        </div>
      </header>
      {notifications.length === 0 ? (
        <Card padding="md">
          <p className="m-0 text-sm text-gray-500">You’re all caught up.</p>
        </Card>
      ) : (
        notifications.map((notice) => (
          <Card key={notice.id} padding="md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardHeader title={notice.title} />
                  {!notice.is_read && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                      Unread
                    </span>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {notice.body}
                </p>
                <time
                  className="mt-2 block text-xs text-gray-500"
                  dateTime={notice.created_at}
                >
                  {new Date(notice.created_at).toLocaleString()}
                </time>
              </div>
              <div className="flex shrink-0 gap-2">
                <form action={markNotificationRead}>
                  <input
                    type="hidden"
                    name="notificationId"
                    value={notice.id}
                  />
                  <NotificationActionButton className="btn-primary rounded-lg px-3 py-2" pendingLabel="Opening…">
                    {notice.is_read ? "View" : "Review"}
                  </NotificationActionButton>
                </form>
                <form action={dismissNotification}>
                  <input
                    type="hidden"
                    name="notificationId"
                    value={notice.id}
                  />
                  <NotificationActionButton className="btn-outline rounded-lg px-3 py-2" pendingLabel="Dismissing…" ariaLabel={`Dismiss ${notice.title}`}>
                    Dismiss
                  </NotificationActionButton>
                </form>
              </div>
            </div>
          </Card>
        ))
      )}
      {notifications.length === 100 && (
        <p className="text-xs text-gray-500">
          Showing the latest 100 active notifications. Earlier items remain
          available in the relevant business sections.
        </p>
      )}
    </div>
  );
}
