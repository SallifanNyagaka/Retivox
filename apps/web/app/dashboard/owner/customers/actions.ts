"use server";

import { redirect } from "next/navigation";
import { GlobalRole } from "@smartretail/shared";
import { requireRole } from "../../../../lib/auth/helpers";
import { createClient } from "../../../../lib/supabase/server";

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 9 && /^[17]/.test(digits)) return `254${digits}`;
  if (digits.length === 10 && digits.startsWith("0"))
    return `254${digits.slice(1)}`;
  return digits;
}

export async function createCustomer(formData: FormData) {
  const profile = await requireRole([GlobalRole.Owner, GlobalRole.Admin]);
  if (!profile.business_id) redirect("/unauthorized");
  const directory = profile.global_role === GlobalRole.Admin
    ? "/dashboard/admin/customers"
    : "/dashboard/owner/customers";

  const name = String(formData.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const rawPhone = String(formData.get("phone") ?? "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const rawEmail = String(formData.get("email") ?? "").trim();
  const email = rawEmail ? rawEmail.toLowerCase() : null;

  if (
    !name ||
    name.length > 120 ||
    (phone && !/^254[17]\d{8}$/.test(phone)) ||
    (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
  ) {
    redirect(`${directory}?error=invalid`);
  }

  const supabase = await createClient();
  if (phone) {
    const { data: matches, error: lookupError } = await supabase
      .from("customers")
      .select("id,name,phone")
      .eq("business_id", profile.business_id)
      .eq("phone_normalized", phone)
      .limit(4);
    if (lookupError) redirect(`${directory}?error=lookup`);
    if (matches?.length) {
      redirect(
        `${directory}?duplicate=${encodeURIComponent(matches[0].id)}`,
      );
    }
  }

  const { error } = await supabase.from("customers").insert({
    business_id: profile.business_id,
    name,
    phone,
    email,
  });
  if (error) redirect(`${directory}?error=save`);
  redirect(`${directory}?created=1`);
}
