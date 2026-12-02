import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const replySchema = z.object({
  ticketId: z.string().uuid(),
  message: z.string().trim().min(1).max(10000),
})

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? ''
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  if (!match) return NextResponse.json({ success: false, error: 'Sign in online before replying to a support request.' }, { status: 401 })
  let body: unknown
  try { body = await request.json() } catch {
    return NextResponse.json({ success: false, error: 'The support reply could not be read.' }, { status: 400 })
  }
  const parsed = replySchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ success: false, error: 'Enter a valid support reply.' }, { status: 400 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return NextResponse.json({ success: false, error: 'Support requests are temporarily unavailable.' }, { status: 503 })
  const client = createSupabaseClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
  })
  const { data: authData, error: authError } = await client.auth.getUser(match[1])
  if (authError || !authData.user) return NextResponse.json({ success: false, error: 'Your session could not be verified. Sign in again and retry.' }, { status: 401 })
  const { data, error } = await client.rpc('customer_reply_support_ticket', {
    p_ticket_id: parsed.data.ticketId, p_message: parsed.data.message,
  })
  if (error || data !== true) return NextResponse.json({ success: false, error: 'The support reply could not be saved.' }, { status: 400 })
  return NextResponse.json({ success: true, data: { ticketId: parsed.data.ticketId } }, { status: 200 })
}
