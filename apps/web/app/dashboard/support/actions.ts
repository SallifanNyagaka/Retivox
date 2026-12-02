'use server'

import { revalidatePath } from 'next/cache'
import { requireAuth, getUserProfile } from '../../../lib/auth/helpers'
import { createClient } from '../../../lib/supabase/server'

function field(data: FormData, name: string) {
  const value = data.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

async function supportActor() {
  const auth = await requireAuth()
  const profile = await getUserProfile(auth.id)
  if (!profile?.business_id || profile.is_active === false) throw new Error('Your active business profile could not be verified.')
  return profile
}

export async function createSupportRequest(formData: FormData) {
  const profile = await supportActor()
  const subject = field(formData, 'subject')
  const category = field(formData, 'category')
  const message = field(formData, 'message')
  if (subject.length < 3 || subject.length > 150 || message.length < 1 || message.length > 10000
    || !['technical','account_subscription','payment','mpesa_configuration','feature_request','general'].includes(category)) {
    throw new Error('Enter a subject, category, and description within the displayed limits.')
  }
  const client = await createClient()
  const { error } = await client.rpc('customer_create_support_ticket', {
    p_subject: subject, p_category: category, p_message: message,
  })
  if (error) throw new Error('Your support request could not be saved. Please retry.')
  revalidatePath('/dashboard/support')
  if (profile.global_role === 'owner') revalidatePath('/dashboard/owner/settings/payments')
}

export async function replyToSupportRequest(formData: FormData) {
  await supportActor()
  const ticketId = field(formData, 'ticketId')
  const message = field(formData, 'message')
  if (!/^[0-9a-f-]{36}$/i.test(ticketId) || !message || message.length > 10000) throw new Error('Enter a valid support reply.')
  const client = await createClient()
  const { error } = await client.rpc('customer_reply_support_ticket', { p_ticket_id: ticketId, p_message: message })
  if (error) throw new Error('Your reply could not be saved. Please retry.')
  revalidatePath('/dashboard/support')
}
