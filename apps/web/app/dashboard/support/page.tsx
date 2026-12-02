import { requireAuth, getUserProfile } from '../../../lib/auth/helpers'
import { createServiceRoleClient } from '../../../lib/supabase/admin'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Badge } from '../../../components/ui/Badge'
import { createSupportRequest, replyToSupportRequest } from './actions'

export const dynamic = 'force-dynamic'

const inputStyle = { width: '100%', minHeight: 40, border: '1px solid var(--color-border)', borderRadius: 9, padding: '8px 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)', fontSize: 13 } as const
const labelStyle = { display: 'grid', gap: 6, color: 'var(--color-text-primary)', fontSize: 12, fontWeight: 700 } as const

export default async function CustomerSupportPage() {
  const auth = await requireAuth()
  const profile = await getUserProfile(auth.id)
  if (!profile?.business_id || profile.is_active === false) throw new Error('Your active business profile could not be verified.')
  const service = createServiceRoleClient()
  const [contactResult, ticketResult, setupResult] = await Promise.all([
    service.from('platform_subscription_payment_config').select('support_phone,support_email,support_whatsapp,support_website,support_message,support_phone_enabled,support_email_enabled,support_whatsapp_enabled,support_website_enabled,support_hours,support_availability_message,support_address,support_address_enabled,support_instructions,updated_at').eq('id', true).maybeSingle(),
    service.from('customer_support_tickets').select('id,subject,category,status,priority,created_at,updated_at,last_message_at').eq('business_id', profile.business_id).eq('requester_id', auth.id).order('last_message_at', { ascending: false }).limit(50),
    profile.global_role === 'owner'
      ? service.from('integration_setup_requests').select('id,provider,status,quoted_fee,currency,setup_payment_status,setup_payment_reference,request_notes,customer_update,created_at,merchant_account_type,merchant_shortcode,merchant_number,contact_name,contact_phone').eq('business_id', profile.business_id).eq('requested_by', auth.id).order('created_at', { ascending: false }).limit(20)
      : Promise.resolve({ data: [], error: null }),
  ])
  const config = contactResult.data
  const messagesResult = (ticketResult.data ?? []).length
    ? await service.from('customer_support_messages').select('id,ticket_id,author_type,is_internal,body,created_at').in('ticket_id', (ticketResult.data ?? []).map((ticket) => ticket.id)).eq('is_internal', false).order('created_at')
    : { data: [], error: null }
  const messages = new Map<string, typeof messagesResult.data>()
  for (const message of messagesResult.data ?? []) messages.set(message.ticket_id, [...(messages.get(message.ticket_id) ?? []), message])
  const channels = [
    config?.support_phone_enabled && config.support_phone ? { label: 'Call support', href: `tel:${config.support_phone}`, value: config.support_phone } : null,
    config?.support_email_enabled && config.support_email ? { label: 'Email support', href: `mailto:${config.support_email}`, value: config.support_email } : null,
    config?.support_whatsapp_enabled && config.support_whatsapp ? { label: 'WhatsApp support', href: `https://wa.me/${config.support_whatsapp.replace(/\D/g, '')}`, value: config.support_whatsapp } : null,
    config?.support_website_enabled && config.support_website ? { label: 'Support website', href: config.support_website, value: config.support_website } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)

  return <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
    <header><h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Help &amp; Support</h1><p className="mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Contact Retivox or follow your support requests.</p></header>
    <Card padding="md"><CardHeader title="Contact Retivox support" />
      {config?.support_availability_message ? <p className="m-0 mb-3 text-sm" style={{ color: 'var(--color-text-muted)' }}>{config.support_availability_message}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{channels.map((channel) => <a key={channel.label} href={channel.href} target={channel.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="rounded-lg border p-3 text-sm font-semibold" style={{ color: 'var(--color-primary)', borderColor: 'var(--color-border)', textDecoration: 'none' }}>{channel.label}<span className="mt-1 block break-all text-xs font-normal" style={{ color: 'var(--color-text-muted)' }}>{channel.value}</span></a>)}</div>
      {config?.support_hours ? <p className="mb-0 mt-3 text-xs" style={{ color: 'var(--color-text-muted)' }}>Support hours: {config.support_hours}</p> : null}
      {config?.support_address_enabled && config.support_address ? <p className="mb-0 mt-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>Address: {config.support_address}</p> : null}
      {config?.support_instructions ? <p className="mb-0 mt-2 whitespace-pre-wrap text-xs" style={{ color: 'var(--color-text-muted)' }}>{config.support_instructions}</p> : null}
      {contactResult.error ? <p role="status" className="mb-0 mt-3 text-xs" style={{ color: 'var(--color-warning)' }}>Live contacts could not be loaded. If previously viewed, your browser may have a recent saved copy.</p> : null}
      {channels.length === 0 && !contactResult.error ? <p className="mb-0 mt-3 text-sm" style={{ color: 'var(--color-text-muted)' }}>Support contact channels are not currently published. You can still submit a request below.</p> : null}
    </Card>

    <Card padding="md"><CardHeader title="Submit a support request" />
      <form action={createSupportRequest} className="grid gap-3 md:grid-cols-2">
        <label style={labelStyle}>Subject<input required name="subject" minLength={3} maxLength={150} style={inputStyle} /></label>
        <label style={labelStyle}>Category<select name="category" style={inputStyle}><option value="technical">Technical issue</option><option value="account_subscription">Account and subscription</option><option value="payment">Payment issue</option><option value="mpesa_configuration">M-Pesa configuration</option><option value="feature_request">Feature request</option><option value="general">General enquiry</option></select></label>
        <label className="md:col-span-2" style={labelStyle}>Description<textarea required name="message" minLength={1} maxLength={10000} rows={5} style={{ ...inputStyle, resize: 'vertical' }} placeholder="Describe what happened and the steps to reproduce it. Do not include passwords, PINs, API keys, or payment credentials." /></label>
        <p className="m-0 text-xs md:col-span-2" style={{ color: 'var(--color-text-muted)' }}>Requests are associated with your signed-in account and business. Attachments are not enabled, so do not include sensitive logs or credentials.</p>
        <button type="submit" className="btn-primary w-fit rounded-lg px-4 py-2.5">Send support request</button>
      </form>
    </Card>

    <Card padding="md"><CardHeader title="Your support requests" />
      <div className="flex flex-col gap-3">{(ticketResult.data ?? []).map((ticket) => <section key={ticket.id} className="rounded-lg border p-4" style={{ borderColor: 'var(--color-border)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="m-0 text-sm font-semibold">{ticket.subject}</h2><p className="m-0 mt-1 text-xs capitalize" style={{ color: 'var(--color-text-muted)' }}>{ticket.category.replaceAll('_', ' ')} · Updated {new Date(ticket.updated_at).toLocaleString()}</p></div><Badge variant={ticket.status === 'resolved' || ticket.status === 'closed' ? 'success' : ticket.priority === 'urgent' ? 'danger' : 'warning'}>{ticket.status.replaceAll('_', ' ')}</Badge></div>
        <div className="mt-3 flex flex-col gap-2">{(messages.get(ticket.id) ?? []).map((message) => <div key={message.id} className="rounded-md p-3 text-sm" style={{ background: 'var(--color-background)' }}><p className="m-0 whitespace-pre-wrap">{message.body}</p><p className="mb-0 mt-1 text-[11px] capitalize" style={{ color: 'var(--color-text-muted)' }}>{message.author_type === 'platform' ? 'Retivox support' : 'You'} · {new Date(message.created_at).toLocaleString()}</p></div>)}</div>
        <form action={replyToSupportRequest} className="mt-3 flex flex-col gap-2 sm:flex-row"><input type="hidden" name="ticketId" value={ticket.id} /><input name="message" required maxLength={10000} placeholder="Add a reply" className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-border)', background: 'var(--color-background)', color: 'var(--color-text-primary)' }} /><button className="btn-outline rounded-md px-3 py-2 text-sm">Reply</button></form>
      </section>)}
      {ticketResult.error ? <p role="alert" className="text-sm" style={{ color: 'var(--color-danger)' }}>Support requests could not be loaded. Apply migration 141 and retry.</p> : null}
      {(ticketResult.data ?? []).length === 0 && !ticketResult.error ? <p className="m-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>You have not submitted a support request.</p> : null}</div>
    </Card>

    {(setupResult.data ?? []).length ? <Card padding="md"><CardHeader title="M-Pesa and integration setup requests" /><div className="flex flex-col gap-3">{(setupResult.data ?? []).map((request) => <div key={request.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--color-border)' }}><div className="flex flex-wrap justify-between gap-2"><strong className="capitalize">{request.provider.replaceAll('_', ' ')}</strong><Badge variant={request.status === 'completed' ? 'success' : request.status === 'rejected' || request.status === 'cancelled' ? 'danger' : 'warning'}>{request.status.replaceAll('_', ' ')}</Badge></div><p className="mb-0 mt-2 whitespace-pre-wrap text-sm" style={{ color: 'var(--color-text-muted)' }}>{request.customer_update || 'The Retivox team will update your request here.'}</p></div>)}</div></Card> : null}
  </div>
}
