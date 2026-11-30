import Link from "next/link";
import { notFound } from "next/navigation";
import { GlobalRole, formatCurrency } from "@smartretail/shared";
import { requireRole } from "../../../../../lib/auth/helpers";
import { createClient } from "../../../../../lib/supabase/server";
import { Card, CardHeader } from "../../../../../components/ui/Card";

type Props = { params: Promise<{ customerId: string }> };

export default async function CustomerProfilePage({ params }: Props) {
  const profile = await requireRole([GlobalRole.Owner, GlobalRole.Admin, GlobalRole.Employee]);
  if (!profile.business_id) notFound();
  const { customerId } = await params;
  const supabase = await createClient();
  const customerResult = await supabase
    .from("customers")
    .select("id,name,phone,email")
    .eq("business_id", profile.business_id)
    .eq("id", customerId)
    .maybeSingle();
  if (customerResult.error || !customerResult.data) notFound();
  const customer = customerResult.data;
  const prefix = profile.global_role === GlobalRole.Admin
    ? "/dashboard/admin"
    : profile.global_role === GlobalRole.Employee
      ? "/dashboard/employee"
      : "/dashboard/owner";
  const [business, sales, debts, summaryResponse] = await Promise.all([
    supabase
      .from("businesses")
      .select("currency")
      .eq("id", profile.business_id)
      .single(),
    supabase
      .from("transactions")
      .select(
        "id,total_amount,status,recorded_at,branch_id,branches(name),transaction_items(quantity,quantity_in_uom,unit_price_at_sale,line_total,products(name,sku))",
      )
      .eq("business_id", profile.business_id)
      .eq("customer_id", customer.id)
      .not("status", "in", "(voided,rejected,cancelled)")
      .order("recorded_at", { ascending: false })
      .range(0, 49),
    supabase
      .from("receivable_account_balances")
      .select(
        "id,transaction_id,due_date,balance_due,amount_paid,account_status,branch_name,total_amount",
      )
      .eq("business_id", profile.business_id)
      .eq("customer_id", customer.id)
      .order("due_date", { ascending: false })
      .limit(50),
    supabase.rpc("customer_purchase_rankings_v1", {
      p_from: null,
      p_to: null,
      p_branch_id: null,
      p_customer_id: customer.id,
    }),
  ]);
  if (sales.error || debts.error || summaryResponse.error)
    throw new Error("Customer history could not be loaded");
  const currency = business.data?.currency ?? "KES";
  const items = sales.data ?? [];
  const debtRows = debts.data ?? [];
  const transactionIds = items.map((sale) => sale.id);
  const paymentsResponse = transactionIds.length
    ? await supabase
        .from("payments")
        .select("id,transaction_id,payment_method,amount,status,payment_at")
        .eq("business_id", profile.business_id)
        .in("transaction_id", transactionIds)
        .order("payment_at", { ascending: false })
    : { data: [], error: null };
  if (paymentsResponse.error) throw new Error("Customer payment history could not be loaded");
  const paymentRows = paymentsResponse.data ?? [];
  const summary = (summaryResponse.data?.[0] ?? null) as {
    purchase_count: number;
    purchase_value: number;
    last_purchase_at: string | null;
  } | null;

  return (
    <div className="flex flex-col gap-5">
      <Link className="text-sm underline" href={`${prefix}/customers`}>
        ← Customers
      </Link>
      <Card padding="md">
        <CardHeader title={customer.name} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 text-sm">
          <p>
            <strong>Phone:</strong> {customer.phone ?? "—"}
          </p>
          <p>
            <strong>Email:</strong> {customer.email ?? "—"}
          </p>
          <p>
            <strong>Purchases:</strong> {Number(summary?.purchase_count ?? 0)}
          </p>
          <p>
            <strong>Purchase value:</strong>{" "}
            {formatCurrency(Number(summary?.purchase_value ?? 0), currency)}
          </p>
          <p>
            <strong>Last purchase:</strong>{" "}
            {summary?.last_purchase_at
              ? new Date(summary.last_purchase_at).toLocaleString()
              : "No purchase yet"}
          </p>
        </div>
      </Card>
      <Card padding="md">
        <CardHeader title="Purchase history" />
        {items.length === 0 ? (
          <p className="text-sm text-gray-500">
            No completed purchases are associated with this customer.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((sale) => (
              <details key={sale.id} className="rounded-lg border p-3">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span>
                    {new Date(sale.recorded_at).toLocaleString()} ·{" "}
                    {(Array.isArray(sale.branches) ? sale.branches[0] : sale.branches)?.name ?? "Store"}
                  </span>
                  <strong>
                    {formatCurrency(Number(sale.total_amount), currency)}
                  </strong>
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(sale.transaction_items ?? []).map((item, index) => (
                    <p
                      key={`${sale.id}-${index}`}
                      className="m-0 rounded bg-gray-50 p-2 text-sm"
                    >
                      {(Array.isArray(item.products) ? item.products[0] : item.products)?.name ?? "Product"} ·{" "}
                      {item.quantity_in_uom ?? item.quantity} ×{" "}
                      {formatCurrency(
                        Number(item.unit_price_at_sale),
                        currency,
                      )}{" "}
                      · {formatCurrency(Number(item.line_total), currency)}
                    </p>
                  ))}
                </div>
              </details>
            ))}
            {items.length === 50 && (
              <p className="text-xs text-gray-500">
                Showing the latest 50 purchases.
              </p>
            )}
          </div>
        )}
      </Card>
      <Card padding="md">
        <CardHeader title="Payments and repayments" />
        {paymentRows.length === 0 ? (
          <p className="text-sm text-gray-500">No payment records are available for these purchases.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {paymentRows.map((payment) => (
              <div key={payment.id} className="rounded-lg border p-3 text-sm">
                <strong>{formatCurrency(Number(payment.amount), currency)}</strong>
                <span className="ml-2 capitalize">{String(payment.payment_method).replaceAll("_", " ")}</span>
                <span className="ml-2 text-xs text-gray-500">{payment.status}</span>
                <time className="mt-1 block text-xs text-gray-500" dateTime={payment.payment_at}>{new Date(payment.payment_at).toLocaleString()}</time>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card padding="md">
        <CardHeader title="Outstanding credit" />
        {debtRows.length === 0 ? (
          <p className="text-sm text-gray-500">
            No credit balances are linked to this customer.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th className="p-2">Store</th>
                  <th className="p-2">Due</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Paid</th>
                  <th className="p-2">Balance</th>
                </tr>
              </thead>
              <tbody>
                {debtRows.map((debt) => (
                  <tr key={debt.id} className="border-t">
                    <td className="p-2">{debt.branch_name}</td>
                    <td className="p-2">{debt.due_date}</td>
                    <td className="p-2">{debt.account_status}</td>
                    <td className="p-2">
                      {formatCurrency(Number(debt.amount_paid), currency)}
                    </td>
                    <td className="p-2 font-semibold">
                      {formatCurrency(Number(debt.balance_due), currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Link
          href={profile.global_role === GlobalRole.Owner ? `${prefix}/receivables` : `${prefix}/transactions`}
          className="mt-3 inline-block text-sm underline"
        >
          Open receivables and repayment history
        </Link>
      </Card>
    </div>
  );
}
