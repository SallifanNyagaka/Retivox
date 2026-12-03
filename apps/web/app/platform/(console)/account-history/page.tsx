import { requirePlatformUser } from '../../../../lib/platform/auth'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'
import { Card, CardHeader } from '../../../../components/ui/Card'
import Link from 'next/link'
import CleanupAction from './CleanupAction'
import { PlatformSubmitButton } from '../PlatformSubmitButton'

export const dynamic = 'force-dynamic'

type Operation = {
  id: string
  operation_type: string
  business_id: string | null
  business_name_snapshot: string
  subject_name_snapshot: string | null
  subject_role_snapshot: string | null
  reason_code: string
  business_closed: boolean
  status: string
  auth_user_ids: string[]
  auth_cleanup_attempts: number
  created_at: string
  completed_at: string | null
}

type ClosedBusiness = { id: string; name: string; closed_at: string; closure_reason: string | null; subscription_status: string }

export default async function PlatformAccountHistoryPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; page?: string }> }) {
  const platformUser = await requirePlatformUser()
  if (platformUser.role !== 'developer') {
    return <Card padding="md"><CardHeader title="Access restricted" /><p>Only platform developers can inspect account lifecycle history.</p></Card>
  }

  const service = createServiceRoleClient()
  const [operationsResult, businessesResult] = await Promise.all([
    service.from('account_lifecycle_operations')
      .select('id, operation_type, business_id, business_name_snapshot, subject_name_snapshot, subject_role_snapshot, reason_code, business_closed, status, auth_user_ids, auth_cleanup_attempts, created_at, completed_at')
      .order('created_at', { ascending: false }).limit(300),
    service.from('businesses')
      .select('id, name, closed_at, closure_reason, subscription_status')
      .not('closed_at', 'is', null).order('closed_at', { ascending: false }).limit(300),
  ])

  if (operationsResult.error || businessesResult.error) {
    return <Card padding="md"><CardHeader title="Account history unavailable" /><p>Apply and verify the account lifecycle database patch before this section is enabled.</p></Card>
  }
  const operations = (operationsResult.data ?? []) as Operation[]
  const closedBusinesses = (businessesResult.data ?? []) as ClosedBusiness[]
  const params = await searchParams
  const query = (params.q ?? '').trim().toLocaleLowerCase()
  const kind = params.kind ?? 'all'
  const page = Math.max(1, Math.min(999, Number(params.page) || 1))
  const filteredOperations = operations.filter((operation) => {
    const matchesKind = kind === 'all' || operation.operation_type === kind || (kind === 'closed_business' && operation.business_closed)
    const text = [operation.subject_name_snapshot, operation.subject_role_snapshot, operation.business_name_snapshot, operation.reason_code].join(' ').toLocaleLowerCase()
    return matchesKind && (!query || text.includes(query))
  })
  const pageSize = 12
  const pageCount = Math.max(1, Math.ceil(filteredOperations.length / pageSize))
  const visibleOperations = filteredOperations.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-3xl p-7 text-white" style={{ background: 'linear-gradient(135deg, #17201c, #315342 65%, #d6a143 155%)' }}>
        <p className="m-0 text-xs font-extrabold uppercase tracking-widest text-white/70">Platform governance</p>
        <h1 className="mt-2 mb-1 text-3xl font-black tracking-tight">Account lifecycle history</h1>
        <p className="m-0 max-w-3xl text-sm leading-6 text-white/75">Review scoped staff removals, owner account deletions, archived businesses and authentication cleanup retries. This view does not expose emails, phone numbers or deletion feedback.</p>
      </section>

      <Card padding="md">
        <CardHeader title="Access removal operations" />
        <form method="get" className="mb-4 flex flex-wrap gap-2">
          <input name="q" defaultValue={params.q ?? ''} placeholder="Search person, business or reason" className="min-w-56 flex-1 rounded-lg border px-3 py-2 text-sm" />
          <select name="kind" defaultValue={kind} className="rounded-lg border px-3 py-2 text-sm">
            <option value="all">All operations</option><option value="owner_account_deletion">Owner deletions</option>
            <option value="staff_removal">Staff removals</option><option value="closed_business">Archived businesses</option>
          </select>
          <PlatformSubmitButton pendingText="Searching…" className="rounded-lg px-4 py-2 text-sm font-bold text-white" style={{ background: '#17634b' }}>Search</PlatformSubmitButton>
        </form>
        {filteredOperations.length === 0 ? <p className="text-sm text-slate-600">No matching lifecycle operations.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] border-collapse text-left text-sm">
              <thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-3">Person</th><th className="p-3">Business</th><th className="p-3">Operation</th><th className="p-3">Reason</th><th className="p-3">Date</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead>
              <tbody>{visibleOperations.map((operation) => (
                <tr key={operation.id} className="border-b last:border-0">
                  <td className="p-3"><strong>{operation.subject_name_snapshot ?? 'Former account'}</strong><div className="text-xs text-slate-500">{operation.subject_role_snapshot ?? 'account'}</div></td>
                  <td className="p-3">{operation.business_name_snapshot}</td>
                  <td className="p-3">{operation.operation_type === 'owner_account_deletion' ? (operation.business_closed ? 'Owner deletion · business archived' : 'Owner access removed') : 'Staff access removed'}</td>
                  <td className="p-3">{operation.reason_code.replaceAll('_', ' ')}</td>
                  <td className="p-3">{new Date(operation.created_at).toLocaleString()}</td>
                  <td className="p-3"><span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: operation.status === 'completed' ? '#dcfce7' : '#fef3c7', color: operation.status === 'completed' ? '#166534' : '#92400e' }}>{operation.status.replaceAll('_', ' ')}</span>{operation.status !== 'completed' ? <div className="mt-1 text-xs text-slate-500">{operation.auth_cleanup_attempts} attempt(s)</div> : null}</td>
                  <td className="p-3">{operation.status !== 'completed' ? <CleanupAction operationId={operation.id} /> : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
          <span>Page {Math.min(page, pageCount)} of {pageCount} · {filteredOperations.length} operation(s)</span>
          <div className="flex gap-2">
            {page > 1 ? <Link className="btn-outline" href={`?q=${encodeURIComponent(params.q ?? '')}&kind=${encodeURIComponent(kind)}&page=${page - 1}`}>Previous</Link> : null}
            {page < pageCount ? <Link className="btn-outline" href={`?q=${encodeURIComponent(params.q ?? '')}&kind=${encodeURIComponent(kind)}&page=${page + 1}`}>Next</Link> : null}
          </div>
        </div>
      </Card>

      <Card padding="md">
        <CardHeader title="Archived businesses" />
        {closedBusinesses.filter((business) => !query || business.name.toLocaleLowerCase().includes(query)).length === 0 ? <p className="text-sm text-slate-600">No businesses match this search.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-3">Business</th><th className="p-3">Closed</th><th className="p-3">Reason</th><th className="p-3">Subscription</th></tr></thead>
              <tbody>{closedBusinesses.filter((business) => !query || business.name.toLocaleLowerCase().includes(query)).slice((page - 1) * pageSize, page * pageSize).map((business) => <tr key={business.id} className="border-b last:border-0"><td className="p-3 font-semibold">{business.name}</td><td className="p-3">{new Date(business.closed_at).toLocaleString()}</td><td className="p-3">{business.closure_reason?.replaceAll('_', ' ') ?? '—'}</td><td className="p-3">{business.subscription_status}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="m-0 text-xs leading-5 text-slate-500">Lifecycle metadata and historical records are preserved. No automatic anonymization or purge schedule is enabled while the retention policy is under review.</p>
    </div>
  )
}
