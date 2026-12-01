/**
 * Owner dashboard — main overview page.
 * Shows metrics, branch summaries, stock alerts,
 * pending approvals and recent transactions.
 * Server component — all data fetched server side.
 */

import { requireRole } from '../../../lib/auth/helpers'
import { GlobalRole, formatCurrency } from '@smartretail/shared'
import Link from 'next/link'
import {
  getOwnerMetrics,
  getBranchSummaries,
  getStockAlerts,
  getPendingApprovals,
  getRecentTransactions,
} from '../../../lib/data/owner'
import { createClient } from '../../../lib/supabase/server'
import { MetricCard } from '../../../components/dashboard/MetricCard'
import OperationalAlertsPanel from '../../../components/dashboard/OperationalAlertsPanel'
import TimeGreeting from '../../../components/dashboard/TimeGreeting'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Badge } from '../../../components/ui/Badge'
import { getOperationalAlerts } from '../../../lib/dashboard/operationalAlerts'
import { effectiveSubscriptionStatus } from '../../../lib/subscriptions/status'

// ── Types ──
type Branch = {
  id: string
  name: string
  location: string
  branch_type: string
  is_active: boolean
  todayRevenue: number
}

type StockAlert = {
  id: string
  quantity_on_hand: number
  base_quantity_on_hand: number
  low_stock_threshold: number
  base_low_stock_threshold: number
  threshold_uom_name: string
  base_uom_name: string
  threshold_conversion_factor: number
  products: { name: string; sku?: string | null }[] | null
  branches: { name: string }[] | null
}

type PendingPayment = {
  id: string
  amount: number
  payment_method: string
  payment_at: string
  transactions: {
    branch_id: string
    employee_id: string
    branches: { name: string }[] | null
    users: { name: string }[] | null
  }[] | null
}

type PendingPrice = {
  id: string
  old_price: number
  new_price: number
  requested_at: string
  branch_product_prices: {
    products: { name: string }[] | null
    branches: { name: string }[] | null
  }[] | null
  users: { name: string }[] | null
}

function formatAlertRemaining(
  baseQuantity: number,
  receivingUomName: string,
  baseUomName: string,
  conversionFactor: number
) {
  const formattedBase = baseQuantity.toLocaleString(undefined, { maximumFractionDigits: 4 })

  if (!conversionFactor || conversionFactor <= 1) {
    return `${formattedBase} ${baseUomName} remaining`
  }

  const receivingQuantity = Math.floor(baseQuantity / conversionFactor)
  const remainingBaseQuantity = Math.round((baseQuantity - receivingQuantity * conversionFactor) * 10000) / 10000

  if (receivingQuantity <= 0) {
    return `${formattedBase} ${baseUomName} remaining`
  }

  const formattedReceivingQuantity = receivingQuantity.toLocaleString(undefined, { maximumFractionDigits: 4 })
  const formattedRemainingBaseQuantity = remainingBaseQuantity.toLocaleString(undefined, { maximumFractionDigits: 4 })
  const remainderText = remainingBaseQuantity > 0 ? ` and ${formattedRemainingBaseQuantity} ${baseUomName}` : ''

  return `${formattedReceivingQuantity} ${receivingUomName}${remainderText} remaining (${formattedBase} ${baseUomName})`
}

type Transaction = {
  id: string
  total_amount: number
  status: string
  recorded_at: string
  branches: { name: string }[] | null
  users: { name: string }[] | null
}

// ── Icons ──
function RevenueIcon() {
  return (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
    </svg>
  )
}

function TxIcon() {
  return (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  )
}

function StoreIcon() {
  return (
    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  )
}

// ── Sub components ──

function ApproveRejectButtons() {
  return (
    <div className="flex gap-2 mt-2">
      {/* Quick links keep the pending-approval cards actionable until the full workflow ships. */}
      <Link
        href="/dashboard/owner/transactions"
        className="btn-success"
        style={{
          padding: '5px 14px',
          fontSize: '12px',
          borderRadius: '999px',
          textDecoration: 'none',
        }}
      >
        Open transactions
      </Link>
      <Link
        href="/dashboard/owner/audit"
        className="btn-danger"
        style={{
          padding: '5px 14px',
          fontSize: '12px',
          borderRadius: '999px',
          textDecoration: 'none',
        }}
      >
        Open audit log
      </Link>
    </div>
  )
}

function BranchRow({ branch, currency }: { branch: Branch; currency: string }) {
  return (
    <div
      className="flex items-center justify-between py-2.5 px-3 rounded-lg"
      style={{ backgroundColor: 'var(--color-background)' }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-2 h-2 rounded-full flex-shrink-0"
          style={{
            backgroundColor: branch.is_active
              ? 'var(--color-success)'
              : 'var(--color-text-muted)',
          }}
        />
        <div>
          <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
            {branch.name}
          </p>
          <p style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
            {branch.location}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
          {formatCurrency(branch.todayRevenue, currency)}
        </span>
        <Badge variant={branch.is_active ? 'success' : 'muted'}>
          {branch.is_active ? 'Active' : 'Inactive'}
        </Badge>
      </div>
    </div>
  )
}

function StockAlertRow({ alert }: { alert: StockAlert }) {
  const baseOnHand = Number(alert.base_quantity_on_hand ?? alert.quantity_on_hand)
  const baseThreshold = Number(alert.base_low_stock_threshold ?? alert.low_stock_threshold)
  const pct = baseThreshold > 0 ? Math.min(100, (baseOnHand / baseThreshold) * 100) : 0
  const isCritical = baseOnHand <= Math.min(5, baseThreshold)
  const thresholdLabel = `${Number(alert.low_stock_threshold).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${alert.threshold_uom_name}`
  const baseLabel = alert.threshold_conversion_factor === 1
    ? null
    : `${Number(alert.base_low_stock_threshold).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${alert.base_uom_name}`
  const remainingLabel = formatAlertRemaining(
    baseOnHand,
    alert.threshold_uom_name,
    alert.base_uom_name,
    Number(alert.threshold_conversion_factor)
  )

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div>
          <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
            {alert.products?.[0]?.name ?? '—'}
          </p>
          <p style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
            {alert.branches?.[0]?.name ?? '—'}
          </p>
        </div>
        <Badge variant={isCritical ? 'danger' : 'warning'}>
          {remainingLabel}
        </Badge>
      </div>
      <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', margin: '0 0 6px' }}>
        Threshold: {thresholdLabel}{baseLabel ? ` (${baseLabel})` : ''}
      </p>
      <div
        style={{
          height: '3px',
          backgroundColor: 'var(--color-border)',
          borderRadius: '2px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            backgroundColor: isCritical ? 'var(--color-danger)' : 'var(--color-accent)',
            borderRadius: '2px',
          }}
        />
      </div>
    </div>
  )
}

function PaymentApprovalRow({
  payment,
  currency,
}: {
  payment: PendingPayment
  currency: string
}) {
  return (
    <div
      className="flex items-start gap-3 pb-3"
      style={{ borderBottom: '1px solid var(--color-border)' }}
    >
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: 'var(--color-primary-light)' }}
      >
        <span style={{ fontSize: '14px' }}>💰</span>
      </div>
      <div className="flex-1 min-w-0">
        <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
          Cash deposit — {payment.transactions?.[0]?.branches?.[0]?.name ?? '—'}
        </p>
        <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
          {payment.transactions?.[0]?.users?.[0]?.name ?? '—'} · {formatCurrency(Number(payment.amount), currency)}
        </p>
        <ApproveRejectButtons />
      </div>
    </div>
  )
}

function PriceApprovalRow({
  price,
  currency,
}: {
  price: PendingPrice
  currency: string
}) {
  return (
    <div
      className="flex items-start gap-3 pb-3"
      style={{ borderBottom: '1px solid var(--color-border)' }}
    >
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: 'var(--color-accent-light)' }}
      >
        <span style={{ fontSize: '14px' }}>🏷️</span>
      </div>
      <div className="flex-1 min-w-0">
        <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
          Price change — {price.branch_product_prices?.[0]?.products?.[0]?.name ?? '—'}
        </p>
        <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
          {formatCurrency(Number(price.old_price), currency)} → {formatCurrency(Number(price.new_price), currency)}
        </p>
        <ApproveRejectButtons />
      </div>
    </div>
  )
}

function TransactionRow({
  tx,
  isLast,
  currency,
}: {
  tx: Transaction
  isLast: boolean
  currency: string
}) {
  const statusVariant = (): 'success' | 'warning' | 'danger' | 'muted' => {
    if (tx.status === 'verified') return 'success'
    if (tx.status === 'pending_verify') return 'warning'
    if (tx.status === 'rejected') return 'danger'
    return 'muted'
  }

  return (
    <div
      className="flex items-center justify-between py-2.5"
      style={{ borderBottom: isLast ? 'none' : '1px solid var(--color-border)' }}
    >
      <div>
        <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
          {tx.branches?.[0]?.name ?? '—'}
        </p>
        <p style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '1px' }}>
          {tx.users?.[0]?.name ?? '—'} · {new Date(tx.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-primary)' }}>
          {formatCurrency(Number(tx.total_amount), currency)}
        </span>
        <Badge variant={statusVariant()}>
          {tx.status === 'pending_verify' ? 'Pending' : tx.status}
        </Badge>
      </div>
    </div>
  )
}

// ── Main page ──
export default async function OwnerDashboardPage() {
  const profile = await requireRole([GlobalRole.Owner])
  const businessId = profile.business_id

  if (!businessId) {
    throw new Error('Owner profile missing business ID')
  }

  const supabase = await createClient()

  // Fetch all data in parallel for performance
  const [businessResponse, metrics, branches, stockAlerts, approvals, transactions, operationalAlerts, receivableResponse, customerCountResponse, topCustomersResponse] = await Promise.all([
    supabase.from('businesses').select('currency, subscription_status, subscriptions(plan, status, cancelled_at, current_period_end)').eq('id', businessId).single(),
    getOwnerMetrics(businessId),
    getBranchSummaries(businessId),
    getStockAlerts(businessId),
    getPendingApprovals(businessId),
    getRecentTransactions(businessId),
    getOperationalAlerts(profile.id, businessId, { minimumRole: 'admin', baseHref: '/dashboard/owner', limit: 8 }),
    supabase.from('receivable_account_balances').select('balance_due').eq('business_id', businessId).gt('balance_due', 0),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('business_id', businessId),
    supabase.rpc('customer_purchase_rankings_v1', { p_from: null, p_to: null, p_branch_id: null, p_customer_id: null }),
  ])

  if (businessResponse.error) {
    throw businessResponse.error
  }

  const business = businessResponse.data as {
    currency: string
    subscription_status: string
    subscriptions: { plan: string; status: string; cancelled_at: string | null; current_period_end: string | null } | { plan: string; status: string; cancelled_at: string | null; current_period_end: string | null }[] | null
  } | null

  if (!business?.currency) {
    throw new Error('Business currency missing')
  }

  const currency = business.currency
  const subscription = Array.isArray(business.subscriptions) ? business.subscriptions[0] ?? null : business.subscriptions
  const subscriptionStatus = effectiveSubscriptionStatus(
    subscription?.cancelled_at ? 'cancelled' : subscription?.plan === 'trial' ? 'trial' : subscription?.status ?? business.subscription_status,
    subscription?.current_period_end,
    Date.now(),
    { isTrial: subscription?.plan === 'trial', cancelledAt: subscription?.cancelled_at },
  )
  const periodEnd = subscription?.current_period_end ? new Date(subscription.current_period_end).getTime() : null
  const daysToPeriodEnd = periodEnd === null ? null : Math.ceil((periodEnd - Date.now()) / 86400000)
  const graceDaysRemaining = periodEnd === null || subscription?.plan === 'trial' || subscription?.cancelled_at
    ? 0
    : Math.max(0, Math.ceil((periodEnd + 7 * 86400000 - Date.now()) / 86400000))
  const showSubscriptionNotice = subscriptionStatus === 'past_due'
    || subscriptionStatus === 'expired'
    || (['active', 'trial'].includes(subscriptionStatus) && [7, 3, 2, 1].includes(daysToPeriodEnd ?? -1))
  const totalLent = (receivableResponse.data ?? []).reduce((sum, account) => sum + Number(account.balance_due ?? 0), 0)

  const typedBranches = branches as Branch[]
  const typedAlerts = stockAlerts as StockAlert[]
  const typedPayments = approvals.payments as PendingPayment[]
  const typedPrices = approvals.prices as PendingPrice[]
  const typedTransactions = transactions as Transaction[]
  if (topCustomersResponse.error) throw new Error('Customer ranking could not be loaded')
  const topCustomers = (topCustomersResponse.data ?? []) as Array<{ customer_id: string; customer_name: string; purchase_value: number; purchase_count: number }>

  return (
    <div className="flex flex-col gap-6">

      {/* Page header */}
      <div>
        <h1
          className="font-bold"
          style={{
            fontSize: '22px',
            color: 'var(--color-text-primary)',
            letterSpacing: '-0.3px',
          }}
        >
          <TimeGreeting />
        </h1>
        <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
          Here&apos;s what&apos;s happening across your business today.
        </p>
      </div>

      {showSubscriptionNotice ? (
        <Card padding="md" style={{ borderColor: subscriptionStatus === 'expired' ? 'var(--color-danger)' : '#d99a21' }}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p style={{ margin: 0, fontWeight: 850, color: subscriptionStatus === 'expired' ? 'var(--color-danger)' : 'var(--color-text-primary)' }}>
                {subscriptionStatus === 'expired'
                  ? 'Subscription expired'
                  : subscriptionStatus === 'past_due'
                    ? `Subscription payment is due · ${graceDaysRemaining} grace days remaining`
                    : subscriptionStatus === 'trial'
                      ? `Free trial ends in ${daysToPeriodEnd} days`
                    : `Subscription renewal due in ${daysToPeriodEnd} days`}
              </p>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                {subscriptionStatus === 'expired'
                  ? 'Business changes are paused. Renew your plan to restore them.'
                  : 'Review your plan and arrange renewal in subscription settings.'}
              </p>
            </div>
            <Link href="/dashboard/owner/settings" className="btn-outline" style={{ padding: '8px 12px', borderRadius: 8, whiteSpace: 'nowrap' }}>
              Subscription settings
            </Link>
          </div>
        </Card>
      ) : null}

      {/* Metric cards */}
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 168px), 1fr))' }}>
        <Link href="/dashboard/owner/transactions" aria-label="View today's sales" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Total sales today"
          value={formatCurrency(metrics.totalRevenue, currency)}
          deltaType="neutral"
          icon={<RevenueIcon />}
        /></Link>
        <Link href="/dashboard/owner/transactions" aria-label="View verified sales" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Verified sales"
          value={formatCurrency(metrics.verifiedSales, currency)}
          deltaType="neutral"
          icon={<RevenueIcon />}
        /></Link>
        <Link href="/dashboard/owner/transactions" aria-label="Review unverified sales" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Unverified sales"
          value={formatCurrency(metrics.unverifiedSales, currency)}
          deltaType={metrics.unverifiedSales > 0 ? 'down' : 'neutral'}
          valueColor={metrics.unverifiedSales > 0 ? 'var(--color-accent)' : 'var(--color-text-primary)'}
          icon={<RevenueIcon />}
        /></Link>
        <Link href="/dashboard/owner/transactions" aria-label="View today's transactions" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Transactions today"
          value={metrics.txCount.toString()}
          deltaType="neutral"
          icon={<TxIcon />}
        /></Link>
        <Link href="/dashboard/owner/branches" aria-label="Manage branches" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Active branches"
          value={typedBranches.filter(b => b.is_active).length.toString()}
          deltaType="neutral"
          icon={<StoreIcon />}
        /></Link>
        <Link href="/dashboard/owner/transactions" aria-label="Review pending approvals" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard
          label="Pending approvals"
          value={metrics.pendingApprovals.toString()}
          deltaType={metrics.pendingApprovals > 0 ? 'down' : 'neutral'}
          valueColor={
            metrics.pendingApprovals > 0
              ? 'var(--color-accent)'
              : 'var(--color-text-primary)'
          }
          icon={<AlertIcon />}
        /></Link>
        <Link href="/dashboard/owner/receivables" aria-label="View outstanding credit balances" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard label="Total lent (outstanding)" value={formatCurrency(totalLent, currency)} deltaType={totalLent > 0 ? 'down' : 'neutral'} icon={<RevenueIcon />} /></Link>
        <Link href="/dashboard/owner/customers" aria-label="Open customer directory" className="min-w-0 rounded-xl transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2"><MetricCard label="Customers" value={String(customerCountResponse.count ?? 0)} deltaType="neutral" icon={<StoreIcon />} /></Link>
      </div>

      <Card padding="md">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><CardHeader title="Top purchasing customers" /><p className="m-0 text-xs text-gray-500">Ranked by retained purchase value. Credit repayments are not counted as new purchases.</p></div><Link href="/dashboard/owner/customers" className="btn-outline rounded-lg px-3 py-2">View rankings</Link></div>
        {topCustomers.length === 0 ? <p className="mt-3 text-sm text-gray-500">No completed customer purchases yet.</p> : <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{topCustomers.slice(0, 3).map((customer, index) => <Link key={customer.customer_id} href={`/dashboard/owner/customers/${customer.customer_id}`} className="flex min-w-0 items-center gap-3 rounded-lg border p-3 hover:border-emerald-500"><span className="font-bold text-emerald-800">{index + 1}</span><span className="min-w-0 flex-1"><strong className="block truncate">{customer.customer_name}</strong><span className="text-xs text-gray-500">{Number(customer.purchase_count)} purchases</span></span><strong className="shrink-0 text-sm">{formatCurrency(Number(customer.purchase_value), currency)}</strong></Link>)}</div>}
      </Card>

      <Card padding="md">
        <div className="flex items-center justify-between gap-3">
          <CardHeader title="Payments received today" />
          <Link href="/dashboard/owner/finances" className="btn-outline rounded-lg px-3 py-2">View finances</Link>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {Object.entries(metrics.paymentMethodsToday).length === 0 ? <span style={{ color: 'var(--color-text-muted)' }}>No payments recorded today.</span> : Object.entries(metrics.paymentMethodsToday).map(([method, amount]) => (
            <span key={method} style={{ color: 'var(--color-text-primary)' }}><strong>{method.replace(/_/g, ' ')}:</strong> {formatCurrency(amount, currency)}</span>
          ))}
        </div>
      </Card>

      {/* Branch overview + Stock alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <Card padding="md">
            <div className="flex items-center justify-between gap-3"><CardHeader title="Branch overview" /><Link href="/dashboard/owner/branches" className="btn-outline rounded-lg px-3 py-2">View branches</Link></div>
            {typedBranches.length === 0 ? (
              <p style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                No branches yet. Add your first branch to get started.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {typedBranches.map(branch => (
                  <BranchRow key={branch.id} branch={branch} currency={currency} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card padding="md">
          <div className="flex items-center justify-between gap-3"><CardHeader title="Stock alerts" /><Link href="/dashboard/owner/stock" className="btn-outline rounded-lg px-3 py-2">Review stock</Link></div>
          {typedAlerts.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
              All stock levels are healthy.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {typedAlerts.map(alert => (
                <StockAlertRow key={alert.id} alert={alert} />
              ))}
            </div>
          )}
        </Card>
      </div>

      <OperationalAlertsPanel alerts={operationalAlerts} />

      {/* Pending approvals + Recent transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="md">
          <div className="flex items-center justify-between gap-3"><CardHeader title="Pending approvals" /><Link href="/dashboard/owner/transactions" className="btn-outline rounded-lg px-3 py-2">Review</Link></div>
          {typedPayments.length === 0 && typedPrices.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
              No pending approvals. You&apos;re all caught up.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {typedPayments.map(payment => (
                <PaymentApprovalRow
                  key={payment.id}
                  payment={payment}
                  currency={currency}
                />
              ))}
              {typedPrices.map(price => (
                <PriceApprovalRow
                  key={price.id}
                  price={price}
                  currency={currency}
                />
              ))}
            </div>
          )}
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between gap-3"><CardHeader title="Recent transactions" /><Link href="/dashboard/owner/transactions" className="btn-outline rounded-lg px-3 py-2">View history</Link></div>
          {typedTransactions.length === 0 ? (
            <p style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
              No transactions yet today.
            </p>
          ) : (
            <div className="flex flex-col">
              {typedTransactions.map((tx, index) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  isLast={index === typedTransactions.length - 1}
                  currency={currency}
                />
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
