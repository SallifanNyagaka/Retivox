import Link from "next/link";
import { GlobalRole, formatCurrency } from "@smartretail/shared";
import { requireRole } from "../../../../lib/auth/helpers";
import { createClient } from "../../../../lib/supabase/server";
import { Card, CardHeader } from "../../../../components/ui/Card";
import { createCustomer } from "./actions";

type Params = Promise<{
  q?: string;
  duplicate?: string;
  error?: string;
  created?: string;
  from?: string;
  to?: string;
  branch?: string;
}>;

function validDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed) ||
    new Date(parsed).toISOString().slice(0, 10) !== value
    ? null
    : value;
}

export default async function OwnerCustomersPage({
  searchParams,
}: {
  searchParams: Params;
}) {
  const profile = await requireRole([GlobalRole.Owner, GlobalRole.Admin, GlobalRole.Employee]);
  if (!profile.business_id) throw new Error("Business profile missing");
  const prefix = profile.global_role === GlobalRole.Admin
    ? "/dashboard/admin"
    : profile.global_role === GlobalRole.Employee
      ? "/dashboard/employee"
      : "/dashboard/owner";
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 80);
  const from = validDate(params.from);
  const to = validDate(params.to);
  const branchId = /^[0-9a-f-]{36}$/i.test(params.branch ?? "")
    ? params.branch!
    : null;
  const supabase = await createClient();
  const [business, customers, duplicate, branches, rankingsResponse] =
    await Promise.all([
      supabase
        .from("businesses")
        .select("currency")
        .eq("id", profile.business_id)
        .single(),
      (async () => {
        const base = () =>
          supabase
            .from("customers")
            .select("id,name,phone,email,last_purchase_at")
            .eq("business_id", profile.business_id);
        if (!query) {
          const response = await base()
            .order("last_purchase_at", { ascending: false, nullsFirst: false })
            .order("name")
            .range(0, 49);
          return { data: response.data, count: null, error: response.error };
        }
        const digits = query.replace(/\D/g, "");
        const [byName, byPhone] = await Promise.all([
          base()
            .ilike("name", `%${query.replace(/[%_\\]/g, "")}%`)
            .order("name")
            .limit(50),
          digits
            ? base().eq("phone_normalized", digits).limit(50)
            : Promise.resolve({ data: [], error: null }),
        ]);
        const unique = new Map<
          string,
          NonNullable<typeof byName.data>[number]
        >();
        for (const row of [...(byName.data ?? []), ...(byPhone.data ?? [])])
          unique.set(row.id, row);
        const data = [...unique.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, 50);
        return {
          data,
          count: unique.size,
          error: byName.error ?? byPhone.error,
        };
      })(),
      params.duplicate
        ? supabase
            .from("customers")
            .select("id,name,phone")
            .eq("business_id", profile.business_id)
            .eq("id", params.duplicate)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("branches")
        .select("id,name")
        .eq("business_id", profile.business_id)
        .eq("is_active", true)
        .order("name"),
      supabase.rpc("customer_purchase_rankings_v1", {
        p_from: from,
        p_to: to,
        p_branch_id: branchId,
        p_customer_id: null,
      }),
    ]);
  if (customers.error) throw new Error("Could not load customers");
  const rows = customers.data ?? [];
  const currency = business.data?.currency ?? "KES";
  if (rankingsResponse.error)
    throw new Error("Customer purchase rankings could not be loaded");
  const rankings = (rankingsResponse.data ?? []) as Array<{
    customer_id: string;
    customer_name: string;
    customer_phone: string | null;
    purchase_value: number;
    purchase_count: number;
    last_purchase_at: string | null;
  }>;
  const rankingByCustomer = new Map(
    rankings.map((customer) => [customer.customer_id, customer]),
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Customers</h1>
          <p className="mt-1 text-sm text-gray-500">
            Customer records are shared across this business. Purchase and
            credit records remain permission-scoped.
          </p>
        </div>
        <Link
          className="btn-outline"
          href={prefix}
          style={{ padding: "8px 14px", borderRadius: 8 }}
        >
          Dashboard
        </Link>
      </header>
      {params.error === "invalid" && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          Check the name, phone number and email format.
        </p>
      )}
      {params.error === "lookup" && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          We could not check for an existing phone number. Try again.
        </p>
      )}
      {params.error === "save" && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          Customer could not be saved.
        </p>
      )}
      {params.created && (
        <p
          role="status"
          className="rounded-lg bg-green-50 p-3 text-sm text-green-800"
        >
          Customer saved.
        </p>
      )}
      {duplicate.data && (
        <p
          role="status"
          className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
        >
          A customer already uses this phone:{" "}
          <Link
            className="underline"
            href={`${prefix}/customers/${duplicate.data.id}`}
          >
            {duplicate.data.name} · {duplicate.data.phone}
          </Link>
          . Review the existing profile before creating another record.
        </p>
      )}

      {profile.global_role !== GlobalRole.Employee && <Card padding="md">
        <CardHeader title="Add customer" />
        <form
          action={createCustomer}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="text-sm">
            Name
            <input
              name="name"
              required
              maxLength={120}
              autoComplete="name"
              className="mt-1 h-11 w-full rounded-lg border px-3"
            />
          </label>
          <label className="text-sm">
            Phone
            <input
              name="phone"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0712 345 678"
              className="mt-1 h-11 w-full rounded-lg border px-3"
            />
            <span className="text-xs text-gray-500">
              Optional. Kenyan numbers are saved in 254 format.
            </span>
          </label>
          <label className="text-sm">
            Email (optional)
            <input
              name="email"
              type="email"
              maxLength={254}
              autoComplete="email"
              className="mt-1 h-11 w-full rounded-lg border px-3"
            />
          </label>
          <button
            className="btn-primary self-end rounded-lg px-4 py-3"
            type="submit"
          >
            Save customer
          </button>
        </form>
      </Card>}

      <Card padding="md">
        <CardHeader
          title={`Customer directory${customers.count === null ? "" : ` · ${customers.count}`}`}
        />
        <form method="get" className="mb-4 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="customer-search">
            Search customers
          </label>
          <input
            id="customer-search"
            name="q"
            defaultValue={query}
            placeholder="Search by name or phone"
            className="h-11 min-w-0 flex-1 rounded-lg border px-3"
          />
          <button className="btn-outline rounded-lg px-4" type="submit">
            Search
          </button>
        </form>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((customer) => (
            <Link
              key={customer.id}
              href={`${prefix}/customers/${customer.id}`}
              className="rounded-xl border p-4 transition hover:border-emerald-500 focus-visible:outline focus-visible:outline-2"
            >
              <div className="flex items-start justify-between gap-3">
                <strong className="truncate">{customer.name}</strong>
                <span aria-hidden="true">›</span>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {customer.phone || "No phone"}
                {customer.email ? ` · ${customer.email}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                <span>
                  {rankingByCustomer.has(customer.id)
                    ? `${Number(rankingByCustomer.get(customer.id)?.purchase_count)} purchases`
                    : "Open purchase history"}
                </span>
                {rankingByCustomer.has(customer.id) && (
                  <span>
                    {formatCurrency(
                      Number(
                        rankingByCustomer.get(customer.id)?.purchase_value ?? 0,
                      ),
                      currency,
                    )}{" "}
                    purchase value
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
        {rows.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-500">
            No matching customers.
          </p>
        )}
        {(customers.count ?? 0) > 50 && (
          <p className="mt-4 text-xs text-gray-500">
            Showing the latest 50 matches. Refine your search to find more
            customers.
          </p>
        )}
      </Card>
      <Card padding="md">
        <CardHeader title="Top customers by purchases" />
        <form
          method="get"
          className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input type="hidden" name="q" value={query} />
          <label className="text-xs">
            From
            <input
              type="date"
              name="from"
              defaultValue={from ?? ""}
              className="mt-1 h-10 w-full rounded-lg border px-2"
            />
          </label>
          <label className="text-xs">
            To
            <input
              type="date"
              name="to"
              defaultValue={to ?? ""}
              className="mt-1 h-10 w-full rounded-lg border px-2"
            />
          </label>
          <label className="text-xs">
            Branch
            <select
              name="branch"
              defaultValue={branchId ?? ""}
              className="mt-1 h-10 w-full rounded-lg border px-2"
            >
              <option value="">All permitted branches</option>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn-outline self-end rounded-lg px-3 py-2"
            type="submit"
          >
            Apply ranking filters
          </button>
        </form>
        <p className="mb-3 text-xs text-gray-500">
          Purchase value is calculated from retained sales, excluding voided,
          rejected and cancelled transactions. It is not the same as cash
          received or outstanding credit.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rankings.map((customer, index) => (
            <Link
              key={customer.customer_id}
              href={`${prefix}/customers/${customer.customer_id}`}
              className="flex min-w-0 items-center gap-3 rounded-xl border p-3 hover:border-emerald-500"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-bold text-emerald-800">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate">
                  {customer.customer_name}
                </strong>
                <span className="text-xs text-gray-500">
                  {Number(customer.purchase_count)} purchases
                  {customer.customer_phone
                    ? ` · ${customer.customer_phone}`
                    : ""}
                </span>
              </span>
              <strong className="shrink-0 text-sm">
                {formatCurrency(Number(customer.purchase_value), currency)}
              </strong>
            </Link>
          ))}
        </div>
        {rankings.length === 0 && (
          <p className="text-sm text-gray-500">
            No purchases match these filters.
          </p>
        )}
      </Card>
    </div>
  );
}
