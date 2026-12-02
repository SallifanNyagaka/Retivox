import 'server-only'

import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from './supabase/admin'

type LifecycleRpcResult = {
  operation_id?: string
  status?: 'pending_auth_cleanup' | 'cleanup_failed' | 'completed'
  business_closed?: boolean
  auth_user_ids?: string[]
}

// Keep this dark on local and preview deployments. Production can be disabled
// explicitly with RETIVOX_ACCOUNT_LIFECYCLE_ENABLED=false; after the production
// migration and password/Auth verification, main production deployments enable
// the verified flow even when the optional override is not configured.
export const accountLifecycleEnabled =
  process.env.RETIVOX_ACCOUNT_LIFECYCLE_ENABLED === 'true' ||
  (process.env.VERCEL_ENV === 'production' &&
    process.env.RETIVOX_ACCOUNT_LIFECYCLE_ENABLED !== 'false')

export type AccountLifecycleResult = {
  operationId: string
  status: 'pending_auth_cleanup' | 'cleanup_failed' | 'completed'
  businessClosed: boolean
}

function createVerifier() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) throw new Error('Authentication is not configured')
  return createSupabaseClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
}

/** Reauthenticate the actor, commit scoped access revocation, then retire only
 * identities returned by the trusted transaction. The temporary verification
 * session is revoked even when the database action fails. */
async function runLifecycleOperation(input: {
  actorId: string
  actorEmail: string
  password: string
  rpc: string
  args: Record<string, string | null>
}): Promise<AccountLifecycleResult> {
  if (!accountLifecycleEnabled) {
    throw new Error('Self-service account changes are temporarily unavailable. Contact Retivox support for assistance.')
  }
  if (!input.password || input.password.length > 256) {
    throw new Error('Enter your current password to confirm this action')
  }

  const verifier = createVerifier()
  const service = createServiceRoleClient()
  let verifierToken: string | null = null
  let rpcResult: LifecycleRpcResult | null = null
  try {
    const { data: verified, error: verificationError } = await verifier.auth.signInWithPassword({
      email: input.actorEmail,
      password: input.password,
    })
    if (verificationError || verified.user?.id !== input.actorId || !verified.session?.access_token) {
      throw new Error('The password could not be verified. Accounts that use a sign-in code or external provider need assisted deletion through Retivox support.')
    }
    verifierToken = verified.session.access_token

    const { data, error } = await service.rpc(input.rpc, input.args)
    if (error) throw new Error('Access could not be revoked. No account removal was completed.')
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('The account service returned an invalid result')
    }
    rpcResult = data as LifecycleRpcResult
    if (!rpcResult.operation_id || !Array.isArray(rpcResult.auth_user_ids)) {
      throw new Error('The account service returned an incomplete result')
    }

    const retiredIds: string[] = []
    let cleanupFailed = false
    for (const userId of rpcResult.auth_user_ids) {
      const { error: deleteError } = await service.auth.admin.deleteUser(userId)
      if (!deleteError || deleteError.status === 404 || deleteError.code === 'user_not_found') {
        retiredIds.push(userId)
      } else {
        cleanupFailed = true
      }
    }

    const cleanupError = cleanupFailed ? 'Authentication account retirement is queued for retry' : null
    const { data: cleanupStatus, error: recordError } = await service.rpc(
      'retivox_account_lifecycle_record_auth_cleanup',
      {
        p_operation_id: rpcResult.operation_id,
        p_deleted_user_ids: retiredIds,
        p_error: cleanupError,
      },
    )
    if (recordError) {
      // The database already revoked business access. Surface this as pending
      // cleanup so a platform operator can safely retry the idempotent step.
      return {
        operationId: rpcResult.operation_id,
        status: 'cleanup_failed',
        businessClosed: rpcResult.business_closed === true,
      }
    }

    return {
      operationId: rpcResult.operation_id,
      status: cleanupStatus === 'completed' ? 'completed' : 'cleanup_failed',
      businessClosed: rpcResult.business_closed === true,
    }
  } finally {
    if (verifierToken) {
      // The default admin scope is global; keep the actor's existing sessions
      // intact and revoke only this short-lived reauthentication session.
      await service.auth.admin.signOut(verifierToken, 'local').catch(() => undefined)
    }
    await verifier.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }
}

export async function deleteOwnerAccount(input: {
  actorId: string
  actorEmail: string
  password: string
  requestId: string
  reasonCode: string
  feedback: string | null
}) {
  return runLifecycleOperation({
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    password: input.password,
    rpc: 'retivox_account_lifecycle_request_owner_delete',
    args: {
      p_actor_user_id: input.actorId,
      p_request_id: input.requestId,
      p_reason_code: input.reasonCode,
      p_feedback: input.feedback,
    },
  })
}

export async function removeBusinessStaff(input: {
  actorId: string
  actorEmail: string
  password: string
  businessId: string
  targetUserId: string
  requestId: string
  reasonCode: string
}) {
  return runLifecycleOperation({
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    password: input.password,
    rpc: 'retivox_account_lifecycle_remove_staff',
    args: {
      p_actor_user_id: input.actorId,
      p_business_id: input.businessId,
      p_target_user_id: input.targetUserId,
      p_request_id: input.requestId,
      p_reason_code: input.reasonCode,
    },
  })
}
