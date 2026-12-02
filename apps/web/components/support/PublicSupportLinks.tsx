import { createServiceRoleClient } from '../../lib/supabase/admin'

export default async function PublicSupportLinks() {
  try {
    const { data } = await createServiceRoleClient().from('platform_subscription_payment_config')
      .select('support_phone,support_email,support_whatsapp,support_website,support_phone_enabled,support_email_enabled,support_whatsapp_enabled,support_website_enabled,support_hours')
      .eq('id', true).maybeSingle()
    const links = [
      data?.support_phone_enabled && data.support_phone ? { label: 'Call support', href: `tel:${data.support_phone}`, value: data.support_phone } : null,
      data?.support_email_enabled && data.support_email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.support_email) ? { label: 'Email support', href: `mailto:${data.support_email}`, value: data.support_email } : null,
      data?.support_whatsapp_enabled && data.support_whatsapp ? { label: 'WhatsApp', href: `https://wa.me/${data.support_whatsapp.replace(/\D/g, '')}`, value: data.support_whatsapp } : null,
      data?.support_website_enabled && data.support_website && /^https?:\/\//i.test(data.support_website) ? { label: 'Support website', href: data.support_website, value: data.support_website } : null,
    ].filter((item): item is NonNullable<typeof item> => item !== null)
    if (!links.length) return null
    return <aside className="w-full max-w-3xl rounded-xl border p-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} aria-label="Public Retivox support contacts">
      <p className="m-0 text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>Need help with your account?</p>
      {data?.support_hours ? <p className="mb-2 mt-1 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>Support hours: {data.support_hours}</p> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-2">{links.map((link) => <a key={link.label} href={link.href} target={link.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="text-xs font-medium" style={{ color: 'var(--color-primary)' }}>{link.label}: {link.value}</a>)}</div>
    </aside>
  } catch {
    return null
  }
}
