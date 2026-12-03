import { PlatformBadge as Badge } from '../../../../components/platform/PlatformBadge'
import { Card, CardHeader } from '../../../../components/ui/Card'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'
import { reviewCustomerSupportTicket } from '../actions'
import { PlatformSubmitButton } from '../PlatformSubmitButton'

export const dynamic = 'force-dynamic'

const inputStyle = { width: '100%', minHeight: 38, border: '1px solid var(--color-border)', borderRadius: 8, padding: '0 9px', background: 'var(--color-background)', color: 'var(--color-text-primary)', fontSize: 12 } as const
const labelStyle = { display: 'grid', gap: 6, color: 'var(--color-text-primary)', fontSize: 12, fontWeight: 700 } as const

export default async function PlatformSupportPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ticket?: string }> }) {
  const params = await searchParams
  const client = createServiceRoleClient()
  let query = client.from('customer_support_tickets').select('id,business_id,requester_id,subject,category,status,priority,assigned_to,created_at,updated_at,last_message_at,businesses(name)').order('last_message_at', { ascending: false }).limit(100)
  const allowedStatuses = ['open','in_progress','awaiting_customer','resolved','closed']
  if (params.status && allowedStatuses.includes(params.status)) query = query.eq('status', params.status)
  if (params.q?.trim()) query = query.ilike('subject', `%${params.q.trim().replace(/[%_,]/g, ' ')}%`)
  if (params.ticket && /^[0-9a-f-]{36}$/i.test(params.ticket)) query = query.eq('id', params.ticket)
  const [{ data: tickets, error }, { data: operators }] = await Promise.all([
    query,
    client.from('platform_users').select('id,name,role').eq('is_active', true).order('name'),
  ])
  if (error) throw new Error('Customer support queue could not be loaded. Apply migration 141 if it is not installed.')
  const ids = (tickets ?? []).map((ticket) => ticket.id)
  const messagesResult = ids.length
    ? await client.from('customer_support_messages').select('id,ticket_id,author_type,author_platform_user_id,author_user_id,is_internal,body,created_at').in('ticket_id', ids).order('created_at')
    : { data: [], error: null }
  const requesterIds = Array.from(new Set((tickets ?? []).map((ticket) => ticket.requester_id).filter(Boolean))) as string[]
  const { data: requesters } = requesterIds.length ? await client.from('users').select('id,name,email,global_role').in('id', requesterIds) : { data: [] }
  const requesterById = new Map((requesters ?? []).map((requester) => [requester.id, requester]))
  const operatorById = new Map((operators ?? []).map((operator) => [operator.id, operator]))
  const messageRows = messagesResult.data ?? []
  const visibleCount = (tickets ?? []).filter((ticket) => !['resolved','closed'].includes(ticket.status)).length

  return <div className="flex flex-col gap-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Customer support</h1><p className="mb-0 mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Respond to customer requests. Private notes are never shown in the customer portal.</p></div><Badge variant={visibleCount ? 'warning' : 'success'}>{visibleCount} unresolved in this view</Badge></header>
    <Card padding="md"><form method="get" className="grid gap-2 sm:grid-cols-[1fr_220px_auto]"><input name="q" defaultValue={params.q} placeholder="Search request subjects" aria-label="Search support requests" style={inputStyle} /><select name="status" defaultValue={params.status ?? ''} aria-label="Filter by status" style={inputStyle}><option value="">All statuses</option>{allowedStatuses.map((status) => <option key={status} value={status}>{status.replaceAll('_',' ')}</option>)}</select><PlatformSubmitButton pendingText="Loading requests…" className="btn-outline rounded-lg px-4 py-2 text-sm">Filter</PlatformSubmitButton></form></Card>
    <div className="grid gap-4">{(tickets ?? []).map((ticket) => {
      const business = Array.isArray(ticket.businesses) ? ticket.businesses[0] : ticket.businesses
      const requester = ticket.requester_id ? requesterById.get(ticket.requester_id) : null
      const assigned = ticket.assigned_to ? operatorById.get(ticket.assigned_to) : null
      const conversation = messageRows.filter((message) => message.ticket_id === ticket.id)
      return <Card key={ticket.id} padding="md"><CardHeader title={ticket.subject} action={<Badge variant={ticket.status === 'resolved' || ticket.status === 'closed' ? 'success' : ticket.priority === 'urgent' ? 'danger' : 'warning'}>{ticket.status.replaceAll('_',' ')}</Badge>} />
        <p className="-mt-2 mb-3 text-xs capitalize" style={{ color: 'var(--color-text-muted)' }}>{business?.name ?? ticket.business_id} · {requester?.name ?? 'Former user'} {requester?.email ? `(${requester.email})` : ''} · {ticket.category.replaceAll('_',' ')} · {new Date(ticket.created_at).toLocaleString()}</p>
        <div className="mb-4 flex flex-col gap-2">{conversation.map((message) => <div key={message.id} className="rounded-lg border p-3" style={{ borderColor: message.is_internal ? 'var(--color-warning)' : 'var(--color-border)', background: 'var(--color-background)' }}><div className="mb-1 flex items-center justify-between gap-2"><strong className="text-xs">{message.is_internal ? 'Private internal note' : message.author_type === 'platform' ? 'Retivox support' : requester?.name ?? 'Customer'}</strong><time className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{new Date(message.created_at).toLocaleString()}</time></div><p className="m-0 whitespace-pre-wrap text-sm">{message.body}</p></div>)}</div>
        <form action={reviewCustomerSupportTicket} className="grid gap-3 border-t pt-3 md:grid-cols-4" style={{ borderColor: 'var(--color-border)' }}>
          <input type="hidden" name="ticketId" value={ticket.id} />
          <label style={labelStyle}>Status<select name="status" defaultValue={ticket.status} style={inputStyle}>{allowedStatuses.map((status) => <option key={status} value={status}>{status.replaceAll('_',' ')}</option>)}</select></label>
          <label style={labelStyle}>Priority<select name="priority" defaultValue={ticket.priority} style={inputStyle}>{['low','normal','high','urgent'].map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select></label>
          <label style={labelStyle}>Assigned to<select name="assignedTo" defaultValue={ticket.assigned_to ?? ''} style={inputStyle}><option value="">Unassigned</option>{(operators ?? []).map((operator) => <option key={operator.id} value={operator.id}>{operator.name} · {operator.role}</option>)}</select></label>
          {assigned ? <p className="self-center text-xs" style={{ color: 'var(--color-text-muted)' }}>Assigned to {assigned.name}</p> : <span />}
          <label className="md:col-span-2" style={labelStyle}>Customer-visible reply<textarea name="reply" rows={3} maxLength={10000} placeholder="This will be visible to the customer and create an in-app notification." style={{ ...inputStyle, height: 'auto', padding: 9 }} /></label>
          <label className="md:col-span-2" style={labelStyle}>Private internal note<textarea name="internalNote" rows={3} maxLength={10000} placeholder="Only platform operators can see this note." style={{ ...inputStyle, height: 'auto', padding: 9 }} /></label>
          <PlatformSubmitButton pendingText="Saving update…" className="btn-primary w-fit rounded-lg px-4 py-2">Save support update</PlatformSubmitButton>
        </form>
      </Card>
    })}
    {(tickets ?? []).length === 0 ? <Card padding="md"><p className="m-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>No support requests match these filters.</p></Card> : null}</div>
  </div>
}
