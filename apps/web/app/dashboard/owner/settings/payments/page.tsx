import { headers } from 'next/headers'
import { GlobalRole } from '@smartretail/shared'
import { requireRole } from '../../../../../lib/auth/helpers'
import { createServiceRoleClient } from '../../../../../lib/supabase/admin'
import ProviderSettingsForm from './ProviderSettingsForm'
import { requestAssistedIntegrationSetup } from './actions'
import { Card, CardHeader } from '../../../../../components/ui/Card'
import { Badge } from '../../../../../components/ui/Badge'
import C2BRegistrationForm from './C2BRegistrationForm'
import { requestOrigin } from '../../../../../lib/requestOrigin'
import { createClient } from '../../../../../lib/supabase/server'
import PesapalIpnRegistrationForm from './PesapalIpnRegistrationForm'
import BusinessPaymentMethods, { type BusinessPaymentMethod } from './BusinessPaymentMethods'
import { isBusinessPaymentMethodEnabled } from '../../../../../lib/payments/businessPaymentEntitlements'

export const dynamic = 'force-dynamic'

type ProviderSettings = {
  provider: 'daraja' | 'pesapal'
  environment: 'sandbox' | 'production'
  business_shortcode: string | null
  till_number: string | null
  account_reference: string
  transaction_type: string
  callback_url: string
  consumer_key_set: boolean
  consumer_secret_set: boolean
  passkey_set: boolean
  is_active: boolean
  updated_at: string
}

function callbackUrl(origin: string, path: string) {
  return new URL(path, origin).toString()
}

export default async function OwnerPaymentSettingsPage() {
  const profile = await requireRole([GlobalRole.Owner])
  if (!profile.business_id) throw new Error('Owner profile is missing its business.')
  const serviceClient = createServiceRoleClient()
  const sessionClient = await createClient()
  const [{ data, error }, setupConfig, setupRequests, pesapalIpnResponse, requestHeaders, manualPaymentMethods, setupBranches] = await Promise.all([
    serviceClient.rpc('owner_my_payment_provider_settings_v2', {
      p_business_id: profile.business_id,
      p_actor_id: profile.id,
    }),
    serviceClient.from('platform_integration_setup_config').select('default_setup_fee,currency').eq('id', true).maybeSingle(),
    serviceClient.from('integration_setup_requests').select('id,provider,status,quoted_fee,currency,setup_payment_status,setup_payment_reference,request_notes,customer_update,created_at,merchant_account_type,merchant_shortcode,merchant_number,contact_name,contact_phone').eq('business_id', profile.business_id).eq('requested_by', profile.id).order('created_at', { ascending: false }).limit(10),
    serviceClient.from('business_payment_provider_settings').select('pesapal_ipn_id').eq('business_id', profile.business_id).eq('provider', 'pesapal').maybeSingle(),
    headers(),
    serviceClient.from('business_payment_methods').select('id,method_code,account_type,display_name,merchant_number,account_reference,instructions,is_active,is_default,configuration_version,updated_at').eq('business_id', profile.business_id).order('is_default', { ascending: false }).order('updated_at', { ascending: false }),
    serviceClient.from('branches').select('id,name').eq('business_id', profile.business_id).order('name'),
  ])
  const [darajaAllowed, pesapalAllowed, cardAllowed, bankTransferAllowed] = await Promise.all([
    isBusinessPaymentMethodEnabled(sessionClient, profile.business_id, 'mpesa_stk'),
    isBusinessPaymentMethodEnabled(sessionClient, profile.business_id, 'pesapal'),
    isBusinessPaymentMethodEnabled(sessionClient, profile.business_id, 'card'),
    isBusinessPaymentMethodEnabled(sessionClient, profile.business_id, 'bank_transfer'),
  ])
  const anyProviderAllowed = darajaAllowed || pesapalAllowed || cardAllowed || bankTransferAllowed
  if (!darajaAllowed || !pesapalAllowed) {
    const { error: cleanupError } = await serviceClient.rpc(
      'purge_unentitled_business_payment_provider_settings',
      { p_business_id: profile.business_id },
    )
    if (cleanupError) {
      throw new Error('Could not reconcile payment settings with the current subscription.')
    }
  }

  const origin = requestOrigin(requestHeaders)
  const settings = error || !Array.isArray(data) ? [] : data as ProviderSettings[]
  const daraja = darajaAllowed ? settings.find((setting) => setting.provider === 'daraja') ?? null : null
  const pesapal = pesapalAllowed ? settings.find((setting) => setting.provider === 'pesapal') ?? null : null

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 style={{ margin: 0, color: 'var(--color-text-primary)', fontSize: 25, fontWeight: 900 }}>Customer payment providers</h1>
        <p style={{ margin: '6px 0 0', color: 'var(--color-text-muted)', fontSize: 14 }}>
          Configure the business-owned accounts that receive customer payments. Available online providers depend on the active subscription. Provider credentials stay server-side and are never returned to the browser.
        </p>
      </div>
      {error ? <p role="alert" style={{ margin: 0, color: 'var(--color-danger)', fontSize: 13 }}>Apply migration 074 before saving merchant payment providers.</p> : null}
      {darajaAllowed ? <ProviderSettingsForm provider="daraja" settings={daraja} defaultCallbackUrl={callbackUrl(origin, '/api/payments/daraja/callback')} /> : null}
      {manualPaymentMethods.error ? <p role="alert" style={{ margin: 0, color: 'var(--color-danger)', fontSize: 13 }}>Could not load manual payment instructions. Apply migration 124 before configuring these payment methods.</p> : <BusinessPaymentMethods methods={(manualPaymentMethods.data ?? []) as BusinessPaymentMethod[]} />}
      {darajaAllowed ? <Card padding="md">
        <CardHeader title="M-Pesa PayBill or Till receipts" action={<Badge variant={daraja?.is_active ? 'info' : 'warning'}>{daraja?.is_active ? 'Daraja configured' : 'Setup needed'}</Badge>} />
        <p style={{ margin: '0 0 12px', color: 'var(--color-text-muted)', fontSize: 13, lineHeight: 1.6 }}>
          Register C2B callbacks to bring manual PayBill and Till receipts into the reconciliation queue. Retivox keeps incoming receipts unmatched until an owner or assigned admin confirms the receipt in the merchant statement and links it to a pending sale of the same amount.
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2" style={{ marginBottom: 14 }}>
          <CallbackUrl label="Confirmation URL" value={callbackUrl(origin, '/api/payments/daraja/c2b/callback')} />
          <CallbackUrl label="Validation URL" value={callbackUrl(origin, '/api/payments/daraja/c2b/validation')} />
        </div>
        <p style={{ margin: '0 0 14px', color: 'var(--color-warning)', fontSize: 12, lineHeight: 1.55 }}>
          Daraja URL registration can replace callback destinations already registered for this shortcode. Check existing integrations before registering. The validation endpoint accepts payments for the configured shortcode; each receipt still requires reconciliation in Retivox.
        </p>
        <C2BRegistrationForm />
      </Card> : null}
      {pesapalAllowed ? <ProviderSettingsForm provider="pesapal" settings={pesapal} defaultCallbackUrl={callbackUrl(origin, '/api/payments/pesapal/ipn')} /> : null}
      {pesapalAllowed ? <Card padding="md">
        <CardHeader title="Pesapal checkout notifications" action={<Badge variant={pesapalIpnResponse.data?.pesapal_ipn_id ? 'success' : 'warning'}>{pesapalIpnResponse.data?.pesapal_ipn_id ? 'IPN ready' : 'Register IPN'}</Badge>} />
        <p style={{ margin: '0 0 12px', color: 'var(--color-text-muted)', fontSize: 13, lineHeight: 1.6 }}>
          Pesapal redirects customers to its hosted payment page. Retivox checks the order status directly with Pesapal before verifying a payment. Keep this public HTTPS IPN callback reachable.
        </p>
        <p style={{ margin: '0 0 14px', color: 'var(--color-text-primary)', fontSize: 12, overflowWrap: 'anywhere' }}>
          IPN URL: <code>{pesapal?.callback_url ?? callbackUrl(origin, '/api/payments/pesapal/ipn')}</code>
        </p>
        <PesapalIpnRegistrationForm ipnId={pesapalIpnResponse.data?.pesapal_ipn_id ?? null} />
      </Card> : null}
      {anyProviderAllowed ? <Card padding="md">
        <CardHeader title="Request assisted integration setup" />
        <p style={{ margin: '0 0 14px', color: 'var(--color-text-muted)', fontSize: 13 }}>
          Assisted setup is quoted at {new Intl.NumberFormat(undefined, { style: 'currency', currency: setupConfig.data?.currency ?? 'KES' }).format(Number(setupConfig.data?.default_setup_fee ?? 0))} by default; eligible existing discounts are applied by the platform. The team reviews your details, confirms the final fee and payment, then configures and verifies the provider. Never submit PINs, passwords, passkeys or API secrets.
        </p>
        <form action={requestAssistedIntegrationSetup} className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <label style={labelStyle}>Provider<select name="setupProvider" required style={inputStyle}>{darajaAllowed ? <option value="daraja">M-Pesa Daraja</option> : null}{pesapalAllowed ? <option value="pesapal">Pesapal</option> : null}{cardAllowed ? <option value="card_gateway">Card gateway</option> : null}{bankTransferAllowed ? <option value="bank_transfer">Bank transfer</option> : null}</select></label>
          <label style={labelStyle}>M-Pesa account type<select name="merchantAccountType" style={inputStyle}><option value="">Not specified</option><option value="buy_goods">Buy Goods Till</option><option value="paybill">PayBill</option></select></label>
          <label style={labelStyle}>API/store shortcode<input name="merchantShortcode" inputMode="numeric" maxLength={20} placeholder="If supplied by Safaricom" style={inputStyle} /></label>
          <label style={labelStyle}>Customer-facing Till or PayBill number<input name="merchantNumber" inputMode="numeric" maxLength={20} placeholder="Merchant number" style={inputStyle} /></label>
          <label style={labelStyle}>Contact person<input name="contactName" maxLength={100} defaultValue={profile.name ?? ''} style={inputStyle} /></label>
          <label style={labelStyle}>Contact phone<input name="contactPhone" type="tel" maxLength={32} placeholder="+254…" style={inputStyle} /></label>
          <label style={labelStyle}>Branch scope<select name="branchId" style={inputStyle}><option value="">Business wide</option>{(setupBranches.data ?? []).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
          <label className="xl:col-span-2" style={labelStyle}>Additional setup details<textarea name="requestNotes" rows={2} maxLength={2000} placeholder="Describe setup needs only. Do not include passwords or secret keys." style={{ ...inputStyle, height: 'auto', padding: 10 }} /></label>
          <input type="hidden" name="promotionCode" value="" />
          <button type="submit" className="btn-primary h-fit self-end rounded-lg px-4 py-2.5">Request setup</button>
        </form>
        <p style={{ margin: '10px 0 0', color: 'var(--color-text-muted)', fontSize: 12 }}>Eligible setup discounts from a verified subscription purchase are applied automatically. Do not include provider secrets in notes.</p>
      </Card> : null}
      <Card padding="md">
        <CardHeader title="Your setup requests" />
        <div className="flex flex-col gap-3">
          {(setupRequests.data ?? []).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3" style={{ borderBottom: '1px solid var(--color-border)', padding: '8px 0' }}>
            <div><strong style={{ textTransform: 'capitalize' }}>{item.provider.replaceAll('_',' ')}</strong><p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 12 }}>{item.customer_update || 'The Retivox team will post customer-facing updates here.'}{item.setup_payment_reference ? ` · Payment reference: ${item.setup_payment_reference}` : ''}</p><p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 11 }}>Merchant details: {item.merchant_account_type?.replaceAll('_',' ') ?? 'not specified'}{item.merchant_shortcode ? ` · API shortcode ${item.merchant_shortcode}` : ''}{item.merchant_number ? ` · Till/PayBill ${item.merchant_number}` : ''}{item.contact_name ? ` · ${item.contact_name}` : ''}{item.contact_phone ? ` · ${item.contact_phone}` : ''}</p><p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 12 }}>{item.request_notes}</p></div>
            <div className="flex flex-wrap items-center gap-2"><span>{new Intl.NumberFormat(undefined, { style: 'currency', currency: item.currency }).format(Number(item.quoted_fee))}</span><Badge variant={item.status === 'completed' ? 'success' : item.status === 'cancelled' ? 'danger' : 'warning'}>{item.status.replaceAll('_',' ')}</Badge><Badge variant={item.setup_payment_status === 'paid' || item.setup_payment_status === 'waived' ? 'success' : item.setup_payment_status === 'refunded' ? 'danger' : 'warning'}>Setup {item.setup_payment_status}</Badge></div>
          </div>)}
          {(setupRequests.data ?? []).length === 0 && <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 13 }}>No setup requests submitted.</p>}
        </div>
      </Card>
      <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 12 }}>
        Offline checkouts allow Cash and Mobile manual. Online payment options depend on the active subscription plan and remain pending until the provider confirms payment.
      </p>
    </div>
  )
}

function CallbackUrl({ label, value }: { label: string; value: string }) {
  return <div style={{ minWidth: 0, padding: 12, border: '1px solid var(--color-border)', borderRadius: 10 }}>
    <p style={{ margin: '0 0 5px', color: 'var(--color-text-muted)', fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>{label}</p>
    <code style={{ color: 'var(--color-text-primary)', fontSize: 12, overflowWrap: 'anywhere' }}>{value}</code>
  </div>
}

const labelStyle = { display: 'grid', gap: 6, color: 'var(--color-text-primary)', fontSize: 13, fontWeight: 700 } as const
const inputStyle = { width: '100%', minHeight: 40, border: '1px solid var(--color-border)', borderRadius: 9, padding: '0 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)', fontSize: 13 }
