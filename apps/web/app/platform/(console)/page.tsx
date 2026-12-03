import Link from 'next/link'
import type { ReactNode } from 'react'
import { Archive, Building2, CreditCard, LifeBuoy, Moon, ShieldAlert, Tags, Wrench } from 'lucide-react'
import { PlatformBadge as Badge, formatPlatformLabel } from '../../../components/platform/PlatformBadge'
import { Card, CardHeader } from '../../../components/ui/Card'
import { createServiceRoleClient } from '../../../lib/supabase/admin'
import { PlatformSubmitButton } from './PlatformSubmitButton'

export const dynamic = 'force-dynamic'

type PaymentRow = { amount: number; currency: string; payment_method: string; paid_at: string; billing_interval: string | null; plan_key: string | null }
type SubscriptionRow = { status: string; plan: string; billing_interval: string | null; license_type: string | null; paid_period_amount: number | null; currency: string }
type FeeRow = { quoted_fee: number; currency: string; updated_at: string }

function money(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
}

export default async function PlatformOverviewPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const params = await searchParams
  const now = new Date()
  const selectedPeriod = ['day','week','month','custom'].includes(params.period ?? '') ? params.period! : 'month'
  const defaultDays = selectedPeriod === 'day' ? 1 : selectedPeriod === 'week' ? 7 : 30
  const start = selectedPeriod === 'custom' && params.from ? new Date(`${params.from}T00:00:00.000Z`) : new Date(now.getTime() - defaultDays * 86400000)
  const end = selectedPeriod === 'custom' && params.to ? new Date(`${params.to}T23:59:59.999Z`) : now
  const dateValid = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && start <= end && end <= now
  const from = dateValid ? start.toISOString() : new Date(now.getTime() - 30 * 86400000).toISOString()
  const to = dateValid ? end.toISOString() : now.toISOString()
  const previousFrom = new Date(new Date(from).getTime() - (new Date(to).getTime() - new Date(from).getTime())).toISOString()
  const db = createServiceRoleClient()

  const [
    totalBusiness, enabledBusiness, activePaid, trials, expired, recentBusinesses,
    subscriptions, supportQueue, serviceQueue, expiring, pendingPaymentsCount, failedPayments, failedLogins,
    verifiedPayments, setupFees, recentPayments, cleanupFailures,
  ] = await Promise.all([
    db.from('businesses').select('id', { count: 'exact', head: true }),
    db.from('businesses').select('id', { count: 'exact', head: true }).eq('is_active', true),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').neq('plan', 'trial'),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('plan', 'trial').eq('status', 'active'),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'expired'),
    db.from('businesses').select('id,name,subscription_status,created_at').order('created_at', { ascending: false }).limit(8),
    db.from('subscriptions').select('status,plan,billing_interval,license_type,paid_period_amount,currency').eq('status', 'active').neq('plan', 'trial').limit(5000),
    db.from('customer_support_tickets').select('id', { count: 'exact', head: true }).in('status', ['open','in_progress','awaiting_customer']),
    db.from('integration_setup_requests').select('id', { count: 'exact', head: true }).in('status', ['requested','quoted','awaiting_information','awaiting_payment','in_progress','verification']),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').neq('billing_interval', 'lifetime').gte('current_period_end', now.toISOString()).lte('current_period_end', new Date(now.getTime() + 14 * 86400000).toISOString()),
    db.from('subscription_payment_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.from('subscription_payment_requests').select('id', { count: 'exact', head: true }).eq('status', 'failed'),
    db.from('platform_login_attempts').select('id', { count: 'exact', head: true }).eq('success', false).gte('created_at', from),
    db.from('subscription_payment_requests').select('amount,currency,payment_method,paid_at,billing_interval,plan_key').eq('status', 'verified').gte('paid_at', from).lte('paid_at', to).order('paid_at').limit(2000),
    db.from('integration_setup_requests').select('quoted_fee,currency,updated_at').eq('setup_payment_status', 'paid').gte('updated_at', from).lte('updated_at', to).order('updated_at').limit(1000),
    db.from('subscription_payment_requests').select('id,business_id,amount,currency,status,payment_method,reference_code,submitted_at,businesses(name)').order('submitted_at', { ascending: false }).limit(8),
    db.from('account_lifecycle_operations').select('id', { count: 'exact', head: true }).in('status', ['cleanup_failed','pending_auth_cleanup']),
  ])
  const mrrByCurrency = new Map<string, number>()
  const activeSubscriptionRows = (subscriptions.data ?? []) as SubscriptionRow[]
  if (!subscriptions.error && activeSubscriptionRows.length < 5000) for (const item of activeSubscriptionRows) {
    if (item.license_type === 'lifetime' || item.billing_interval === 'lifetime') continue
    const paid = Number(item.paid_period_amount ?? 0)
    const monthly = item.billing_interval === 'yearly' ? paid / 12 : paid
    if (monthly > 0) mrrByCurrency.set(item.currency || 'KES', (mrrByCurrency.get(item.currency || 'KES') ?? 0) + monthly)
  }
  const paymentRows = (verifiedPayments.data ?? []) as PaymentRow[]
  const feeRows = (setupFees.data ?? []) as FeeRow[]
  const revenueByCurrency = new Map<string, number>()
  const trendByCurrency = new Map<string, Map<string, number>>()
  let revenueComplete = !verifiedPayments.error && paymentRows.length < 2000 && !setupFees.error && feeRows.length < 1000
  for (const item of paymentRows) {
    const currency = item.currency || 'KES'
    revenueByCurrency.set(currency, (revenueByCurrency.get(currency) ?? 0) + Number(item.amount ?? 0))
    const key = item.paid_at.slice(0, 10)
    const series = trendByCurrency.get(currency) ?? new Map<string, number>()
    series.set(key, (series.get(key) ?? 0) + Number(item.amount ?? 0))
    trendByCurrency.set(currency, series)
  }
  for (const item of feeRows) {
    const currency = item.currency || 'KES'
    revenueByCurrency.set(currency, (revenueByCurrency.get(currency) ?? 0) + Number(item.quoted_fee ?? 0))
    const key = item.updated_at.slice(0, 10)
    const series = trendByCurrency.get(currency) ?? new Map<string, number>()
    series.set(key, (series.get(key) ?? 0) + Number(item.quoted_fee ?? 0))
    trendByCurrency.set(currency, series)
  }
  const trendCurrency = Array.from(revenueByCurrency.keys())[0] ?? 'KES'
  const trendEntries = Array.from((trendByCurrency.get(trendCurrency) ?? new Map()).entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-14)
  const maxTrend = Math.max(1, ...trendEntries.map(([, amount]) => amount))
  const recentBusinessRows = recentBusinesses.data ?? []
  const paymentRowsRecent = recentPayments.data ?? []
  const pendingCount = (supportQueue.count ?? 0) + (serviceQueue.count ?? 0) + (expiring.count ?? 0) + (pendingPaymentsCount.count ?? 0) + (failedPayments.count ?? 0) + (cleanupFailures.count ?? 0)
  const metric = (label: string, value: string | number, href: string, note?: string) => <Link href={href} key={label} className="block rounded-xl border p-4 transition-colors hover:border-[var(--color-primary)]" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', textDecoration: 'none' }}><p className="m-0 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>{label}</p><p className="mb-0 mt-2 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>{value}</p>{note ? <p className="mb-0 mt-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>{note}</p> : null}</Link>

  return <div className="flex flex-col gap-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="m-0 text-[11px] font-bold uppercase tracking-[.14em]" style={{ color: 'var(--color-primary)' }}>RETIVOX OPERATIONS</p><h1 className="mb-0 mt-1 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Platform overview</h1><p className="mb-0 mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Current business, subscription, support and payment operations.</p></div><Link href="/platform/businesses" className="btn-primary rounded-lg px-4 py-2 text-sm">Manage businesses</Link></header>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
      {metric('Registered businesses', totalBusiness.count ?? '—', '/platform/businesses')}
      {metric('Enabled businesses', enabledBusiness.count ?? '—', '/platform/businesses?status=active', 'Business access is enabled')}
      {metric('Active paid plans', activePaid.count ?? '—', '/platform/payments?view=subscriptions&status=active')}
      {metric('Businesses on trial', trials.count ?? '—', '/platform/payments?view=subscriptions&status=trial')}
      {metric('Expired subscriptions', expired.count ?? '—', '/platform/payments?view=subscriptions&status=expired')}
      {metric('Renewals due in 14 days', expiring.count ?? '—', '/platform/payments?view=subscriptions')}
      {metric('Payments awaiting review', pendingPaymentsCount.count ?? '—', '/platform/payments?view=review')}
      {metric('Open service requests', serviceQueue.count ?? '—', '/platform/integrations')}
      {metric('Unresolved support', supportQueue.count ?? '—', '/platform/support?status=open')}
      {metric('Failed subscription payments', failedPayments.count ?? '—', '/platform/payments?view=transactions&status=failed')}
      {metric('Account cleanup needing action', cleanupFailures.count ?? '—', '/platform/account-history?status=cleanup_failed')}
      {metric('Failed sign-ins in period', failedLogins.count ?? '—', '/platform/login-attempts')}
      {metric('MRR', subscriptions.error || activeSubscriptionRows.length >= 5000 ? 'Unavailable' : Array.from(mrrByCurrency, ([currency, amount]) => money(amount, currency)).join(' · ') || money(0, 'KES'), '/platform/payments?view=subscriptions', 'Annual plans normalized over 12 months; lifetime excluded')}
    </section>

    <section className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <Card padding="md"><CardHeader title={`Collected platform revenue · ${trendCurrency}`} action={<form method="get" className="flex flex-wrap items-center gap-2"><select name="period" defaultValue={selectedPeriod} aria-label="Revenue period" className="rounded-md border px-2 py-1 text-xs" style={{ borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option><option value="custom">Custom</option></select><input type="date" name="from" defaultValue={params.from} aria-label="From date" className="rounded-md border px-2 py-1 text-xs" style={{ borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }} /><input type="date" name="to" defaultValue={params.to} aria-label="To date" className="rounded-md border px-2 py-1 text-xs" style={{ borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }} /><PlatformSubmitButton pendingText="Loading…" className="btn-outline rounded-md px-2 py-1 text-xs">Apply</PlatformSubmitButton></form>} />
        <p className="m-0 mb-4 text-xs" style={{ color: 'var(--color-text-muted)' }}>Verified subscription payments and setup fees marked paid only. Business sales are excluded. {revenueComplete ? '' : 'The selected period exceeds the chart limit; totals are unavailable.'}</p>
        {revenueComplete ? <><div className="grid grid-flow-col auto-cols-fr items-end gap-2" style={{ minHeight: 190 }} aria-label="Daily collected revenue chart">{(trendEntries.length ? trendEntries : [[from.slice(0,10),0]] as [string,number][]).map(([day, amount]) => <div key={day} className="flex h-full flex-col items-center justify-end gap-2" title={`${day}: ${money(amount, Array.from(revenueByCurrency.keys())[0] ?? 'KES')}`}><div className="w-full max-w-10 rounded-t-md" style={{ height: `${Math.max(amount > 0 ? 5 : 1, amount / maxTrend * 150)}px`, background: 'var(--color-primary)' }} /><span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{day.slice(5)}</span></div>)}</div><div className="mt-4 flex flex-wrap gap-4 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>{Array.from(revenueByCurrency, ([currency, amount]) => <p key={currency} className="m-0 text-sm"><strong>{money(amount, currency)}</strong><span className="ml-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>{currency} collected</span></p>)}{revenueByCurrency.size === 0 ? <p className="m-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>No verified platform receipts in this period.</p> : null}</div></> : <p className="m-0 rounded-lg border p-4 text-sm" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>Payment history is too large or unavailable for a reliable total.</p>}
      </Card>
      <Card padding="md"><CardHeader title="Action center" action={<Badge variant={pendingCount ? 'warning' : 'success'}>{pendingCount} require attention</Badge>} />
        <div className="flex flex-col divide-y" style={{ borderColor: 'var(--color-border)' }}>
          <ActionItem href="/platform/integrations" icon={<Wrench size={17} />} title="Assisted setup requests" value={serviceQueue.count ?? 0} />
          <ActionItem href="/platform/support?status=open" icon={<LifeBuoy size={17} />} title="Unresolved customer support" value={supportQueue.count ?? 0} />
          <ActionItem href="/platform/payments?view=subscriptions" icon={<CreditCard size={17} />} title="Renewals approaching" value={expiring.count ?? 0} />
          <ActionItem href="/platform/payments?view=review" icon={<CreditCard size={17} />} title="Payments awaiting review" value={pendingPaymentsCount.count ?? 0} />
          <ActionItem href="/platform/payments?view=transactions&status=failed" icon={<ShieldAlert size={17} />} title="Failed subscription payments" value={failedPayments.count ?? 0} />
          <ActionItem href="/platform/account-history?status=cleanup_failed" icon={<Archive size={17} />} title="Account cleanup retries" value={cleanupFailures.count ?? 0} />
        </div>
      </Card>
    </section>

    <section className="grid gap-4 xl:grid-cols-2">
      <Card padding="md"><CardHeader title="Recent businesses" action={<Link href="/platform/businesses" className="btn-outline rounded-md px-3 py-1.5 text-xs">View all</Link>} />
        <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-0 text-left text-sm"><thead><tr className="text-[11px] uppercase" style={{ color: 'var(--color-text-muted)' }}><th className="py-2">Business</th><th className="py-2">Status</th><th className="py-2">Registered</th></tr></thead><tbody>{recentBusinessRows.map((business) => <tr key={business.id} className="border-t"><td className="border-t py-3 font-semibold" style={{ borderColor: 'var(--color-border)' }}>{business.name}</td><td className="border-t py-3" style={{ borderColor: 'var(--color-border)' }}><Badge variant={business.subscription_status === 'active' ? 'success' : 'warning'}>{business.subscription_status}</Badge></td><td className="border-t py-3 text-xs" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{new Date(business.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>
      </Card>
      <Card padding="md"><CardHeader title="Recent subscription payments" action={<Link href="/platform/payments?view=transactions" className="btn-outline rounded-md px-3 py-1.5 text-xs">Payment ledger</Link>} />
        <div className="flex flex-col gap-2">{paymentRowsRecent.map((payment) => { const business = Array.isArray(payment.businesses) ? payment.businesses[0] : payment.businesses; return <div key={payment.id} className="flex items-center justify-between gap-3 rounded-lg border p-3" style={{ borderColor: 'var(--color-border)' }}><div className="min-w-0"><p className="m-0 truncate text-sm font-semibold">{business?.name ?? 'Business record'}</p><p className="m-0 mt-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>{payment.reference_code} · {formatPlatformLabel(payment.payment_method)}</p></div><div className="shrink-0 text-right"><p className="m-0 text-sm font-bold">{money(Number(payment.amount), payment.currency)}</p><Badge variant={payment.status === 'verified' ? 'success' : payment.status === 'rejected' ? 'danger' : 'warning'}>{payment.status}</Badge></div></div> })}{paymentRowsRecent.length === 0 ? <p className="m-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>No subscription payment requests yet.</p> : null}</div>
      </Card>
    </section>
    <div className="flex flex-wrap gap-2"><QuickAction href="/platform/businesses" label="Businesses" icon={<Building2 size={16} />} /><QuickAction href="/platform/pricing" label="Plans and pricing" icon={<Tags size={16} />} /><QuickAction href="/platform/dormant" label="Dormancy" icon={<Moon size={16} />} /></div>
  </div>
}

function ActionItem({ href, icon, title, value }: { href: string; icon: ReactNode; title: string; value: number }) {
  return <Link href={href} className="flex items-center gap-3 py-3" style={{ color: 'var(--color-text-primary)', textDecoration: 'none' }}><span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: value ? 'var(--color-warning)' : 'var(--color-text-muted)', background: value ? 'var(--color-warning-light)' : 'var(--color-background)' }}>{icon}</span><span className="flex-1 text-sm">{title}</span><strong className="text-sm">{value}</strong></Link>
}

function QuickAction({ href, label, icon }: { href: string; label: string; icon: ReactNode }) {
  return <Link href={href} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold" style={{ color: 'var(--color-text-primary)', borderColor: 'var(--color-border)', textDecoration: 'none' }}>{icon}{label}</Link>
}
