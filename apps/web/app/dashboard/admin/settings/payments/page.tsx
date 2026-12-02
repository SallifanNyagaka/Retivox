import { GlobalRole } from '@smartretail/shared'
import { requireRole } from '../../../../../lib/auth/helpers'
import { createClient } from '../../../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../../../lib/supabase/admin'
import { isBusinessPaymentMethodEnabled } from '../../../../../lib/payments/businessPaymentEntitlements'
import { requestAssistedIntegrationSetup } from '../../../owner/settings/payments/actions'
import { Card, CardHeader } from '../../../../../components/ui/Card'
import { Badge } from '../../../../../components/ui/Badge'

export const dynamic = 'force-dynamic'

const labelStyle = { display: 'grid', gap: 6, color: 'var(--color-text-primary)', fontSize: 12, fontWeight: 700 } as const
const inputStyle = { width: '100%', minHeight: 40, border: '1px solid var(--color-border)', borderRadius: 9, padding: '8px 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)', fontSize: 13 } as const

export default async function AdminAssistedPaymentSetupPage() {
  const profile = await requireRole([GlobalRole.Admin])
  if (!profile.business_id) throw new Error('Business account is unavailable.')
  const session = await createClient()
  const service = createServiceRoleClient()
  const [allowed, config, assignments, requests] = await Promise.all([
    isBusinessPaymentMethodEnabled(session, profile.business_id, 'mpesa_stk'),
    service.from('platform_integration_setup_config').select('default_setup_fee,currency').eq('id', true).maybeSingle(),
    service.from('user_branch_roles').select('branch_id').eq('user_id', profile.id).eq('business_id', profile.business_id),
    service.from('integration_setup_requests').select('id,provider,status,quoted_fee,currency,setup_payment_status,customer_update,request_notes,created_at,branch_id,merchant_account_type,merchant_shortcode,merchant_number').eq('business_id', profile.business_id).eq('requested_by', profile.id).order('created_at', { ascending: false }).limit(20),
  ])
  const branchIds = Array.from(new Set((assignments.data ?? []).map((item) => item.branch_id)))
  const { data: branches } = branchIds.length ? await service.from('branches').select('id,name').eq('business_id', profile.business_id).in('id', branchIds).order('name') : { data: [] }
  return <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
    <header><h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>Assisted M-Pesa setup</h1><p className="mb-0 mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>Request setup for a branch assigned to your administrator account. Never submit provider passwords, PINs, passkeys or API secrets.</p></header>
    {!allowed ? <Card padding="md"><p className="m-0 text-sm" style={{ color: 'var(--color-warning)' }}>M-Pesa STK setup is unavailable under this business subscription. Contact the owner or Retivox support.</p></Card> : <Card padding="md"><CardHeader title="Request assisted configuration" action={<Badge variant="info">Fee confirmed before payment</Badge>} />
      <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>Current standard setup fee: {config.data?.currency ?? 'KES'} {Number(config.data?.default_setup_fee ?? 0).toFixed(2)}. The team will review the request, confirm the final charge, then configure and verify the connection. A submitted request or fee payment does not activate STK checkout.</p>
      <form action={requestAssistedIntegrationSetup} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="setupProvider" value="daraja" />
        <label style={labelStyle}>Branch you manage<select name="branchId" required style={inputStyle}><option value="">Select a branch</option>{(branches ?? []).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label style={labelStyle}>M-Pesa account type<select name="merchantAccountType" style={inputStyle}><option value="">Not specified</option><option value="buy_goods">Buy Goods Till</option><option value="paybill">PayBill</option></select></label>
        <label style={labelStyle}>API/store shortcode<input name="merchantShortcode" inputMode="numeric" maxLength={20} style={inputStyle} /></label>
        <label style={labelStyle}>Customer-facing Till or PayBill number<input name="merchantNumber" inputMode="numeric" maxLength={20} style={inputStyle} /></label>
        <label style={labelStyle}>Contact person<input name="contactName" maxLength={100} defaultValue={profile.name ?? ''} style={inputStyle} /></label>
        <label style={labelStyle}>Contact phone<input name="contactPhone" type="tel" maxLength={32} style={inputStyle} /></label>
        <label className="md:col-span-2" style={labelStyle}>Additional details<textarea name="requestNotes" rows={3} maxLength={1500} style={{ ...inputStyle, height: 'auto' }} placeholder="Describe any setup needs. Do not include confidential credentials." /></label>
        <input type="hidden" name="promotionCode" value="" />
        <button className="btn-primary w-fit rounded-lg px-4 py-2.5">Request setup</button>
      </form>
    </Card>}
    <Card padding="md"><CardHeader title="Your requests" /><div className="flex flex-col gap-2">{(requests.data ?? []).map((item) => <div key={item.id} className="rounded-lg border p-3" style={{ borderColor: 'var(--color-border)' }}><div className="flex flex-wrap items-center justify-between gap-2"><strong className="capitalize">{item.provider.replaceAll('_',' ')}</strong><Badge variant={item.status === 'completed' ? 'success' : item.status === 'rejected' || item.status === 'cancelled' ? 'danger' : 'warning'}>{item.status.replaceAll('_',' ')}</Badge></div><p className="mb-0 mt-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>{item.customer_update || 'The Retivox team will post updates here.'} · {item.currency} {Number(item.quoted_fee).toFixed(2)} · {item.setup_payment_status}</p></div>)}{(requests.data ?? []).length === 0 ? <p className="m-0 text-sm" style={{ color: 'var(--color-text-muted)' }}>No requests submitted by you.</p> : null}</div></Card>
  </div>
}
