import { PlatformBadge as Badge, formatPlatformLabel } from '../../../../components/platform/PlatformBadge'
import { Card, CardHeader } from '../../../../components/ui/Card'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'
import { effectiveSubscriptionStatus } from '../../../../lib/subscriptions/status'
import LicenseAdjustmentForm from './LicenseAdjustmentForm'
import Link from 'next/link'
import { PlatformSubmitButton } from '../PlatformSubmitButton'

export const dynamic = 'force-dynamic'

type BusinessSubscription = {
  id: string
  plan: string
  status: string
  cancelled_at: string | null
  license_type: string
  license_suspended_at: string | null
  monthly_amount: number
  currency: string
  current_period_end: string | null
}

type BusinessRow = {
  id: string
  name: string
  country: string
  currency: string
  subscription_plan: string
  subscription_status: string
  created_at: string
  subscriptions: BusinessSubscription[] | BusinessSubscription | null
}

function normalizeJoin<Row>(value: Row | Row[] | null | undefined): Row | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] ?? null : value
}

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
}

function variant(status: string): 'success' | 'warning' | 'danger' | 'muted' {
  if (status === 'active') return 'success'
  if (status === 'expired' || status === 'cancelled') return 'danger'
  return 'warning'
}

export default async function PlatformBusinessesPage({ searchParams }: { searchParams: Promise<{ search?: string; status?: string; plan?: string; page?: string }> }) {
  const params = await searchParams
  const serviceClient = createServiceRoleClient()
  const pageSize = 25
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1)
  const search = (params.search ?? '').trim().replace(/[%,_(),]/g, ' ').slice(0, 100)
  const status = ['active','trial','past_due','expired','cancelled'].includes(params.status ?? '') ? params.status : ''
  const plan = /^[a-z][a-z0-9_]{1,39}$/.test(params.plan ?? '') ? params.plan : ''
  const selectColumns = 'id, name, country, currency, subscription_plan, subscription_status, created_at, subscriptions(id, plan, status, cancelled_at, license_type, license_suspended_at, monthly_amount, currency, current_period_end)'
  let data: BusinessRow[] = []
  let error: { message: string } | null = null
  let total = 0
  if (!search) {
    let query = serviceClient.from('businesses').select(selectColumns, { count: 'exact' }).order('created_at', { ascending: false })
    if (status) query = query.eq('subscription_status', status)
    if (plan) query = query.eq('subscription_plan', plan)
    const response = await query.range((page - 1) * pageSize, page * pageSize - 1)
    data = (response.data ?? []) as BusinessRow[]
    error = response.error
    total = response.count ?? 0
  } else {
    const [{ data: nameMatches, error: nameError }, { data: userMatches, error: userError }] = await Promise.all([
      serviceClient.from('businesses').select('id').ilike('name', `%${search}%`).limit(500),
      serviceClient.from('users').select('business_id').or(`name.ilike.%${search}%,email.ilike.%${search}%`).limit(500),
    ])
    error = nameError ?? userError
    if (!error) {
      const ids = Array.from(new Set([...(nameMatches ?? []).map((row) => row.id), ...(userMatches ?? []).map((row) => row.business_id)]))
      if (ids.length) {
        let query = serviceClient.from('businesses').select(selectColumns).in('id', ids).order('created_at', { ascending: false })
        if (status) query = query.eq('subscription_status', status)
        if (plan) query = query.eq('subscription_plan', plan)
        const response = await query.limit(500)
        data = (response.data ?? []) as BusinessRow[]
        error = response.error
      }
      total = data.length
      data = data.slice((page - 1) * pageSize, page * pageSize)
    }
  }
  const { data: planRows } = await serviceClient.from('platform_subscription_plans').select('plan_key,name').eq('is_active', true).neq('plan_key', 'trial').order('sort_order')

  if (error) {
    throw new Error(error.message)
  }

  const businesses = data

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: 'var(--color-text-primary)' }}>Businesses</h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--color-text-muted)' }}>
          All businesses registered on Retivox.
        </p>
      </div>

      <Card padding="md">
        <CardHeader title="Registered businesses" action={<span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{total} matching</span>} />
        <form method="get" className="mb-3 grid gap-2 md:grid-cols-[1fr_180px_180px_auto]">
          <input name="search" defaultValue={params.search} placeholder="Business, owner name or email" aria-label="Search businesses" style={{ minHeight: 38, border: '1px solid var(--color-border)', borderRadius: 8, padding: '0 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)' }} />
          <select name="status" defaultValue={status} aria-label="Filter by status" style={{ minHeight: 38, border: '1px solid var(--color-border)', borderRadius: 8, padding: '0 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)' }}><option value="">All statuses</option>{['active','trial','past_due','expired','cancelled'].map((value) => <option value={value} key={value}>{formatPlatformLabel(value)}</option>)}</select>
          <select name="plan" defaultValue={plan} aria-label="Filter by plan" style={{ minHeight: 38, border: '1px solid var(--color-border)', borderRadius: 8, padding: '0 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)' }}><option value="">All plans</option>{(planRows ?? []).map((row) => <option value={row.plan_key} key={row.plan_key}>{row.name}</option>)}</select>
          <PlatformSubmitButton pendingText="Searching…" className="btn-outline rounded-lg px-4 py-2 text-sm">Search</PlatformSubmitButton>
        </form>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderSpacing: 0 }}>
            <thead>
              <tr style={{ textAlign: 'left' }}>
                {['Business', 'Country', 'Plan', 'Monthly', 'Renewal', 'Status', 'License controls'].map((heading) => (
                  <th key={heading} style={{ padding: 12, color: 'var(--color-text-muted)', fontSize: 12 }}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {businesses.map((business, index) => {
                const subscription = normalizeJoin(business.subscriptions)
                const effectiveStatus = effectiveSubscriptionStatus(
                  subscription?.cancelled_at ? 'cancelled' : subscription?.plan === 'trial' ? 'trial' : subscription?.status ?? business.subscription_status,
                  subscription?.current_period_end,
                  Date.now(),
                  { isTrial: subscription?.plan === 'trial', cancelledAt: subscription?.cancelled_at },
                )
                return (
                  <tr key={business.id} style={{ backgroundColor: index % 2 === 0 ? 'var(--color-background)' : 'var(--color-surface)' }}>
                    <td style={{ padding: 12, color: 'var(--color-text-primary)', fontWeight: 700 }}><Link href={`/platform/businesses/${business.id}`} style={{ color: 'inherit' }}>{business.name}</Link></td>
                    <td style={{ padding: 12, color: 'var(--color-text-muted)' }}>{business.country}</td>
                    <td style={{ padding: 12, color: 'var(--color-text-primary)' }}>{formatPlatformLabel(subscription?.plan ?? business.subscription_plan)}</td>
                    <td style={{ padding: 12, color: 'var(--color-text-primary)' }}>
                      {formatMoney(Number(subscription?.monthly_amount ?? 0), subscription?.currency ?? business.currency)}
                    </td>
                    <td style={{ padding: 12, color: 'var(--color-text-muted)' }}>
                      {subscription?.current_period_end ? new Date(subscription.current_period_end).toLocaleDateString() : '-'}
                    </td>
                    <td style={{ padding: 12 }}>
                      <Badge variant={subscription?.license_suspended_at ? 'danger' : variant(effectiveStatus)}>
                        {subscription?.license_suspended_at ? 'suspended' : effectiveStatus}
                      </Badge>
                    </td>
                    <td style={{ padding: 12, minWidth: 260 }}>
                      <details>
                        <summary style={{ cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 750 }}>Manage license</summary>
                        {subscription && <LicenseAdjustmentForm
                          key={`${business.id}-${subscription.license_suspended_at ? 'suspended' : 'active'}`}
                          businessId={business.id}
                          businessName={business.name}
                          isSuspended={Boolean(subscription.license_suspended_at)}
                          plans={(planRows ?? []).map((plan) => ({ key: plan.plan_key, name: plan.name }))}
                        />}
                      </details>
                    </td>
                  </tr>
                )
              })}
              {businesses.length === 0 ? <tr><td colSpan={7} style={{ padding: 18, color: 'var(--color-text-muted)' }}>No businesses match this search.</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between"><Link className="btn-outline rounded-md px-3 py-1.5 text-xs" href={`/platform/businesses?${new URLSearchParams({ ...(params.search ? { search: params.search } : {}), ...(status ? { status } : {}), ...(plan ? { plan } : {}), page: String(Math.max(1, page - 1)) })}`}>Previous</Link><span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span><Link className="btn-outline rounded-md px-3 py-1.5 text-xs" href={`/platform/businesses?${new URLSearchParams({ ...(params.search ? { search: params.search } : {}), ...(status ? { status } : {}), ...(plan ? { plan } : {}), page: String(page + 1) })}`}>Next</Link></div>
      </Card>
    </div>
  )
}
