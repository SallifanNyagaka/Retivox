import Link from 'next/link'
import { Card, CardHeader } from '../../../../components/ui/Card'
import { PlatformBadge as Badge } from '../../../../components/platform/PlatformBadge'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'
import { PlatformSubmitButton } from '../PlatformSubmitButton'

export const dynamic = 'force-dynamic'

export default async function PlatformUsersPage({ searchParams }: { searchParams: Promise<{ search?: string; role?: string; page?: string }> }) {
  const params = await searchParams
  const db = createServiceRoleClient()
  const pageSize = 30
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1)
  const search = (params.search ?? '').trim().replace(/[%,_(),]/g, ' ').slice(0, 100)
  const role = ['owner','admin','employee'].includes(params.role ?? '') ? params.role : ''
  const loadUsers = () => {
    let query = db.from('users').select('id,business_id,name,email,phone,global_role,is_active,last_login_at,created_at,businesses(name)', { count: 'exact' }).order('created_at', { ascending: false })
    if (role) query = query.eq('global_role', role)
    if (search) query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`)
    return query.range((page - 1) * pageSize, page * pageSize - 1)
  }

  let response = await loadUsers()
  // Supabase's REST gateway can occasionally return transient server errors.
  // Retry only those errors; permission and query errors should remain visible.
  if (response.error && (response.status === 0 || response.status >= 500)) {
    response = await loadUsers()
  }
  if (response.error) {
    console.error('[platform/users] User query failed', {
      code: response.error.code,
      status: response.status,
    })
    return <div className="flex flex-col gap-5">
      <header><h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Users</h1><p className="mb-0 mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Find owner, administrator and employee accounts across registered businesses.</p></header>
      <Card padding="md"><CardHeader title="Users could not be loaded" />
        <p className="mt-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>The user directory is temporarily unavailable. Your filters are preserved; try again in a moment.</p>
        <form method="get" className="flex flex-wrap items-center gap-2">
          {params.search ? <input type="hidden" name="search" value={params.search} /> : null}
          {role ? <input type="hidden" name="role" value={role} /> : null}
          {page > 1 ? <input type="hidden" name="page" value={String(page)} /> : null}
          <PlatformSubmitButton pendingText="Retrying…" className="btn-outline rounded-md px-4 py-2 text-sm">Try again</PlatformSubmitButton>
        </form>
      </Card>
    </div>
  }
  const rows = response.data ?? []
  const total = response.count ?? 0
  return <div className="flex flex-col gap-5">
    <header><h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Users</h1><p className="mb-0 mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Find owner, administrator and employee accounts across registered businesses.</p></header>
    <Card padding="md"><CardHeader title="Registered users" action={<span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{total} total matches</span>} />
      <form method="get" className="mb-3 grid gap-2 sm:grid-cols-[1fr_180px_auto]"><input name="search" defaultValue={params.search} placeholder="Name, email or phone" aria-label="Search users" className="rounded-md border px-3 text-sm" style={{ minHeight: 38, borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }} /><select name="role" defaultValue={role} aria-label="Filter users by role" className="rounded-md border px-3 text-sm" style={{ minHeight: 38, borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }}><option value="">All roles</option><option value="owner">Owner</option><option value="admin">Admin</option><option value="employee">Employee</option></select><PlatformSubmitButton pendingText="Loading users…" className="btn-outline rounded-md px-4 py-2 text-sm">Filter</PlatformSubmitButton></form>
      <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-0 text-left text-sm"><thead><tr>{['User','Business','Role','Contact','Last sign in','Access'].map((label) => <th key={label} className="border-b px-2 py-2 text-xs" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{label}</th>)}</tr></thead><tbody>{rows.map((user) => { const business = Array.isArray(user.businesses) ? user.businesses[0] : user.businesses; return <tr key={user.id}><td className="border-b px-2 py-3" style={{ borderColor: 'var(--color-border)' }}><strong>{user.name}</strong><p className="m-0 mt-1 text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{user.id}</p></td><td className="border-b px-2 py-3" style={{ borderColor: 'var(--color-border)' }}><Link href={`/platform/businesses/${user.business_id}`} style={{ color: 'var(--color-primary)' }}>{business?.name ?? 'Business profile'}</Link></td><td className="border-b px-2 py-3 capitalize" style={{ borderColor: 'var(--color-border)' }}>{user.global_role}</td><td className="border-b px-2 py-3" style={{ borderColor: 'var(--color-border)' }}><a href={`mailto:${user.email}`} style={{ color: 'var(--color-primary)' }}>{user.email}</a>{user.phone ? <p className="m-0 mt-1 text-xs">{user.phone}</p> : null}</td><td className="border-b px-2 py-3 text-xs" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{user.last_login_at ? new Date(user.last_login_at).toLocaleString() : 'No recorded sign in'}</td><td className="border-b px-2 py-3" style={{ borderColor: 'var(--color-border)' }}><Badge variant={user.is_active ? 'success' : 'danger'}>{user.is_active ? 'Active' : 'Inactive'}</Badge></td></tr> })}{rows.length === 0 ? <tr><td colSpan={6} className="py-5 text-sm" style={{ color: 'var(--color-text-muted)' }}>No users match this search.</td></tr> : null}</tbody></table></div>
      <div className="mt-4 flex items-center justify-between"><Link className="btn-outline rounded-md px-3 py-1.5 text-xs" href={`/platform/users?${new URLSearchParams({ ...(params.search ? { search: params.search } : {}), ...(role ? { role } : {}), page: String(Math.max(1, page - 1)) })}`}>Previous</Link><span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span><Link className="btn-outline rounded-md px-3 py-1.5 text-xs" href={`/platform/users?${new URLSearchParams({ ...(params.search ? { search: params.search } : {}), ...(role ? { role } : {}), page: String(page + 1) })}`}>Next</Link></div>
    </Card>
  </div>
}
