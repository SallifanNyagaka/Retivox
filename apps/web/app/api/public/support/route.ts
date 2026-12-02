import { NextResponse } from 'next/server'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET() {
  const client = createServiceRoleClient()
  const { data, error } = await client.from('platform_subscription_payment_config')
    .select('support_phone,support_email,support_whatsapp,support_website,support_message,support_phone_enabled,support_email_enabled,support_whatsapp_enabled,support_website_enabled,support_hours,support_availability_message,support_address,support_address_enabled,support_instructions,updated_at')
    .eq('id', true).maybeSingle()
  if (error) return NextResponse.json({ success: false, error: 'Public support contacts are unavailable.' }, { status: 503 })

  const enabledValue = (enabled: unknown, value: unknown) => enabled === true && typeof value === 'string' && value.trim() ? value.trim() : null
  const rawWebsite = enabledValue(data?.support_website_enabled, data?.support_website)
  let safeWebsite: string | null = null
  if (rawWebsite) {
    try {
      const parsed = new URL(rawWebsite)
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) safeWebsite = parsed.toString()
    } catch { /* An invalid existing value is not published. */ }
  }
  const rawEmail = enabledValue(data?.support_email_enabled, data?.support_email)
  const safeEmail = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null
  const config = {
    support_phone: enabledValue(data?.support_phone_enabled, data?.support_phone),
    support_email: safeEmail,
    support_whatsapp: enabledValue(data?.support_whatsapp_enabled, data?.support_whatsapp),
    support_website: safeWebsite,
    support_hours: typeof data?.support_hours === 'string' ? data.support_hours.trim() : '',
    support_availability_message: typeof data?.support_availability_message === 'string' ? data.support_availability_message.trim() : '',
    support_address: enabledValue(data?.support_address_enabled, data?.support_address),
    support_instructions: typeof data?.support_instructions === 'string' ? data.support_instructions.trim() : '',
    payment_support_message: typeof data?.support_message === 'string' ? data.support_message.trim() : '',
    updated_at: data?.updated_at ?? null,
  }
  return NextResponse.json({ success: true, data: config }, {
    headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300' },
  })
}
