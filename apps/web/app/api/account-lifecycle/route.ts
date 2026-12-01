import { NextResponse } from 'next/server'
import { z } from 'zod'
import { accountLifecycleEnabled, deleteOwnerAccount, removeBusinessStaff } from '../../../lib/accountLifecycle'
import { createServiceRoleClient } from '../../../lib/supabase/admin'

export const dynamic = 'force-dynamic'

const requestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('delete_owner'),
    requestId: z.string().uuid(),
    password: z.string().min(1).max(256),
    confirmation: z.literal('DELETE'),
    acknowledged: z.literal(true),
    reasonCode: z.enum([
      'business_closed', 'subscription_cost', 'missing_functionality', 'performance',
      'difficult_to_use', 'switching_system', 'no_longer_needed', 'other', 'prefer_not_to_say',
    ]),
    feedback: z.string().max(1000).nullable().optional(),
  }),
  z.object({
    action: z.literal('remove_staff'),
    requestId: z.string().uuid(),
    targetUserId: z.string().uuid(),
    businessId: z.string().uuid(),
    password: z.string().min(1).max(256),
    confirmation: z.literal('DELETE'),
    reasonCode: z.enum(['left_business', 'role_change', 'performance', 'security', 'other', 'prefer_not_to_say']),
  }),
])

export async function POST(request: Request) {
  if (!accountLifecycleEnabled) {
    return NextResponse.json({
      success: false,
      error: 'Self-service account changes are temporarily unavailable. Contact Retivox support for assistance.',
    }, { status: 503 })
  }
  const authorization = request.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token) return NextResponse.json({ success: false, error: 'Sign in online before continuing.' }, { status: 401 })

  try {
    const payload = requestSchema.safeParse(await request.json())
    if (!payload.success) {
      return NextResponse.json({ success: false, error: 'Complete the confirmation fields and try again.' }, { status: 400 })
    }

    const service = createServiceRoleClient()
    const { data: authResult, error: authError } = await service.auth.getUser(token)
    if (authError || !authResult.user) {
      return NextResponse.json({ success: false, error: 'Your session is no longer active. Sign in online again.' }, { status: 401 })
    }

    const authProviders = authResult.user.app_metadata?.providers
    if (payload.data.action === 'delete_owner' &&
        (!Array.isArray(authProviders) || !authProviders.includes('email'))) {
      return NextResponse.json({
        success: false,
        error: 'Self-service account deletion currently requires an email and password account. Contact Retivox support for assisted deletion.',
      }, { status: 403 })
    }

    const { data: profile, error: profileError } = await service
      .from('users')
      .select('id, business_id, email, global_role, is_active, deleted_at')
      .eq('id', authResult.user.id)
      .maybeSingle()
    if (profileError || !profile || profile.is_active !== true || profile.deleted_at) {
      return NextResponse.json({ success: false, error: 'This business account is no longer active.' }, { status: 403 })
    }

    if (payload.data.action === 'delete_owner') {
      if (profile.global_role !== 'owner') {
        return NextResponse.json({ success: false, error: 'Only an active owner can delete this account.' }, { status: 403 })
      }
      const result = await deleteOwnerAccount({
        actorId: profile.id,
        actorEmail: profile.email,
        password: payload.data.password,
        requestId: payload.data.requestId,
        reasonCode: payload.data.reasonCode,
        feedback: payload.data.feedback ?? null,
      })
      return NextResponse.json({ success: true, ...result })
    }

    if (!['owner', 'admin'].includes(profile.global_role) || profile.business_id !== payload.data.businessId) {
      return NextResponse.json({ success: false, error: 'You are not authorized to remove staff from this business.' }, { status: 403 })
    }
    const result = await removeBusinessStaff({
      actorId: profile.id,
      actorEmail: profile.email,
      password: payload.data.password,
      businessId: payload.data.businessId,
      targetUserId: payload.data.targetUserId,
      requestId: payload.data.requestId,
      reasonCode: payload.data.reasonCode,
    })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Account access could not be changed.'
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}
