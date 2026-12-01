"use server";

import { redirect } from "next/navigation";
import { GlobalRole } from "@smartretail/shared";
import { requireRole } from "../../../../lib/auth/helpers";
import { createClient } from "../../../../lib/supabase/server";

type NotificationType = {
  id: string;
  type: string;
  metadata: Record<string, unknown> | null;
};

function destination(
  type: string,
  metadata: Record<string, unknown> | null,
  prefix: string,
) {
  if (type.includes("subscription")) return `${prefix}/settings`;
  if (type.includes("stock") || type.includes("inventory"))
    return `${prefix}/stock`;
  if (type.includes("transfer")) return `${prefix}/transfers`;
  if (
    type.includes("payment") ||
    type.includes("transaction") ||
    type.includes("sync") ||
    type.includes("correction")
  )
    return `${prefix}/transactions`;
  if (metadata?.deposit_id) return `${prefix}/transactions`;
  return prefix;
}

async function ownedNotification(formData: FormData) {
  const profile = await requireRole([
    GlobalRole.Owner,
    GlobalRole.Admin,
    GlobalRole.Employee,
  ]);
  const prefix = profile.global_role === GlobalRole.Admin
    ? "/dashboard/admin"
    : profile.global_role === GlobalRole.Employee
      ? "/dashboard/employee"
      : "/dashboard/owner";
  if (!profile.business_id) redirect("/unauthorized");
  const id = String(formData.get("notificationId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id))
    redirect(`${prefix}/notifications?error=invalid`);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id,type,metadata")
    .eq("id", id)
    .eq("recipient_id", profile.id)
    .eq("business_id", profile.business_id)
    .maybeSingle();
  if (error || !data)
    redirect(`${prefix}/notifications?error=unavailable`);
  return { profile, supabase, notification: data as NotificationType, prefix };
}

export async function markNotificationRead(formData: FormData) {
  const { profile, supabase, notification, prefix } = await ownedNotification(formData);
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, dismissed_at: new Date().toISOString() })
    .eq("id", notification.id)
    .eq("recipient_id", profile.id)
    .eq("business_id", profile.business_id);
  if (error) redirect(`${prefix}/notifications?error=save`);
  redirect(destination(notification.type, notification.metadata, prefix));
}

export async function dismissNotification(formData: FormData) {
  const { profile, supabase, notification, prefix } = await ownedNotification(formData);
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, dismissed_at: new Date().toISOString() })
    .eq("id", notification.id)
    .eq("recipient_id", profile.id);
  if (error) redirect(`${prefix}/notifications?error=save`);
  redirect(`${prefix}/notifications`);
}

export async function markAllNotificationsRead() {
  const profile = await requireRole([
    GlobalRole.Owner,
    GlobalRole.Admin,
    GlobalRole.Employee,
  ]);
  if (!profile.business_id) redirect("/unauthorized");
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, dismissed_at: new Date().toISOString() })
    .eq("recipient_id", profile.id)
    .eq("business_id", profile.business_id)
    .is("dismissed_at", null);
  const prefix =
    profile.global_role === GlobalRole.Admin
      ? "/dashboard/admin"
      : profile.global_role === GlobalRole.Employee
        ? "/dashboard/employee"
        : "/dashboard/owner";
  if (error) redirect(`${prefix}/notifications?error=save`);
  redirect(`${prefix}/notifications`);
}
