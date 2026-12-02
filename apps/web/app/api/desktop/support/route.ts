import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const requestSchema = z.object({
  subject: z.string().trim().min(3).max(150),
  category: z.enum(['technical', 'account_subscription', 'payment', 'mpesa_configuration', 'feature_request', 'general']),
  message: z.string().trim().min(1).max(10000),
})

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? ''
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  if (!match) return NextResponse.json({ success: false, error: 'Sign in online before submitting a support request.' }, { status: 401 })

  let body: unknown
  try { body = await request.json() } catch {
    return NextResponse.json({ success: false, error: 'The support request could not be read.' }, { status: 400 })
  }
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? 'Enter a valid support request.' }, { status: 400 })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return NextResponse.json({ success: false, error: 'Support requests are temporarily unavailable.' }, { status: 503 })

  const client = createSupabaseClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
  })
  const { data: authData, error: authError } = await client.auth.getUser(match[1])
  if (authError || !authData.user) return NextResponse.json({ success: false, error: 'Your session could not be verified. Sign in again and retry.' }, { status: 401 })

  const { data: ticketId, error } = await client.rpc('customer_create_support_ticket', {
    p_subject: parsed.data.subject,
    p_category: parsed.data.category,
    p_message: parsed.data.message,
  })
  if (error || typeof ticketId !== 'string') {
    return NextResponse.json({ success: false, error: error?.message ?? 'The support request could not be saved.' }, { status: 400 })
  }
  return NextResponse.json({ success: true, data: { ticketId } }, { status: 201 })
}
