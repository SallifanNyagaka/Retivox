/**
 * Owner settings dashboard page.
 *
 * Loads business profile, owner account, and subscription information before
 * rendering the interactive settings dashboard.
 */

import { GlobalRole } from '@smartretail/shared'
import { requireRole } from '../../../../lib/auth/helpers'
import { createClient } from '../../../../lib/supabase/server'
import { createServiceRoleClient } from '../../../../lib/supabase/admin'
import logger from '../../../../lib/logger'
import { effectiveSubscriptionStatus } from '../../../../lib/subscriptions/status'
import { Card } from '../../../../components/ui/Card'
import Link from 'next/link'
import SettingsPageClient from './SettingsPageClient'
import { accountLifecycleEnabled } from '../../../../lib/accountLifecycle'
import type { BusinessSettingsRow, LoginReviewRow, SubscriptionPaymentRequestRow, SubscriptionPlanOption, SubscriptionRow, UserProfileRow } from './types'
import { EMPTY_PLATFORM_SUBSCRIPTION_PAYMENT_CONFIG, parsePlatformSubscriptionPaymentConfig, type PlatformSubscriptionPaymentConfig } from '../../../../lib/subscriptions/platformPaymentConfig'

/**
 * Owner settings page server component.
 */
export default async function SettingsPage() {
  const profile = await requireRole([GlobalRole.Owner])
  const businessId = profile.business_id

  if (!businessId) {
    throw new Error('Owner profile missing business ID')
  }

  let business: BusinessSettingsRow | null = null
  let ownerProfile: UserProfileRow | null = null
  let subscription: SubscriptionRow | null = null
  let subscriptionPlans: SubscriptionPlanOption[] = []
  let subscriptionPaymentConfig: PlatformSubscriptionPaymentConfig = EMPTY_PLATFORM_SUBSCRIPTION_PAYMENT_CONFIG
  let subscriptionPaymentRequests: SubscriptionPaymentRequestRow[] = []
  let loginReviews: LoginReviewRow[] = []
  let pageError: string | null = null
  let passwordAuthenticatedSession = false

  try {
    const supabase = await createClient()
    const serviceClient = createServiceRoleClient()
    const { data: claimsResult } = await supabase.auth.getClaims()
    const amr = (claimsResult?.claims as { amr?: unknown } | undefined)?.amr
    passwordAuthenticatedSession = accountLifecycleEnabled && Array.isArray(amr) && amr.some((method) =>
      method && typeof method === 'object' && 'method' in method && method.method === 'password'
    )

    const [businessResponse, ownerResponse, subscriptionResponse, paymentRequestsResponse, reviewsResponse, plansResponse, paymentConfigResponse] = await Promise.all([
      supabase
        .from('businesses')
        .select('id, name, country, currency, timezone, subscription_plan, subscription_status')
        .eq('id', businessId)
        .single(),
      supabase
        .from('users')
        .select('id, name, email, phone')
        .eq('business_id', businessId)
        .eq('id', profile.id)
        .single(),
      supabase
        .from('subscriptions')
        .select('id, plan, status, cancelled_at, branch_count, monthly_amount, currency, current_period_start, current_period_end, paid_period_amount, lifetime_purchase_credit, billing_interval, license_type, next_plan_key, next_billing_interval, next_period_start, auto_renew_enabled, auto_renew_status')
        .eq('business_id', businessId)
        .maybeSingle(),
      supabase.rpc('owner_my_subscription_payment_requests', {
        p_limit: 10,
      }),
      supabase.rpc('owner_my_login_reviews', {
        p_limit: 10,
      }),
      serviceClient
        .from('platform_subscription_plans')
        .select('id, plan_key, name, description, monthly_amount, annual_discount_percent, yearly_amount, lifetime_amount, monthly_enabled, yearly_enabled, lifetime_enabled, trial_days, features, currency, branch_limit, sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      serviceClient.from('platform_subscription_payment_config').select('*').eq('id', true).maybeSingle(),
    ])

    if (businessResponse.error) {
      throw businessResponse.error
    }

    if (ownerResponse.error) {
      throw ownerResponse.error
    }

    if (subscriptionResponse.error) {
      throw subscriptionResponse.error
    }

    if (paymentRequestsResponse.error) {
      throw paymentRequestsResponse.error
    }

    if (reviewsResponse.error) {
      throw reviewsResponse.error
    }
    if (plansResponse.error) {
      throw plansResponse.error
    }

    business = businessResponse.data as BusinessSettingsRow
    ownerProfile = ownerResponse.data as UserProfileRow
    const subscriptionData = (subscriptionResponse.data ?? null) as SubscriptionRow | null
    subscription = subscriptionData
      ? {
          ...subscriptionData,
          status: effectiveSubscriptionStatus(
            subscriptionData.cancelled_at ? 'cancelled' : subscriptionData.plan === 'trial' ? 'trial' : subscriptionData.status,
            subscriptionData.current_period_end,
            Date.now(),
            { isTrial: subscriptionData.plan === 'trial', cancelledAt: subscriptionData.cancelled_at },
          ),
        }
      : null
    if (business && subscription) {
      business = {
        ...business,
        subscription_status: subscription.status,
      }
    }
    subscriptionPaymentRequests = (paymentRequestsResponse.data ?? []) as SubscriptionPaymentRequestRow[]
    loginReviews = (reviewsResponse.data ?? []) as LoginReviewRow[]
    subscriptionPlans = (plansResponse.data ?? []) as SubscriptionPlanOption[]
    subscriptionPaymentConfig = parsePlatformSubscriptionPaymentConfig(paymentConfigResponse.data)
  } catch (error: unknown) {
    logger.error('SettingsPage data fetch failed', { businessId, error })
    pageError = error instanceof Error ? error.message : 'Unable to load settings'
  }

  if (pageError || !business || !ownerProfile) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h1
            className="font-bold"
            style={{
              fontSize: '22px',
              color: 'var(--color-text-primary)',
              letterSpacing: '-0.3px',
            }}
          >
            Settings
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
            Manage business preferences, account security, and subscription details.
          </p>
        </div>

        <Card>
          <p style={{ fontSize: '14px', color: 'var(--color-danger)', margin: 0 }}>
            Failed to load settings. Please refresh and try again.
          </p>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Card padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 style={{ margin: 0, color: 'var(--color-text-primary)', fontSize: 15, fontWeight: 800 }}>Payment methods & provider setup</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted)', fontSize: 13 }}>
              Configure M-Pesa prompts, card and bank checkout, and PayBill/Till reconciliation. Cash and Mobile manual remain available offline.
            </p>
          </div>
          <Link href="/dashboard/owner/settings/payments" className="btn-primary" style={{ textDecoration: 'none', borderRadius: 9, padding: '9px 13px' }}>
            Configure payments
          </Link>
        </div>
      </Card>
      <SettingsPageClient
        billingAsOf={new Date().toISOString()}
        business={business}
        ownerProfile={ownerProfile}
        passwordAuthenticatedSession={passwordAuthenticatedSession}
        subscription={subscription}
        subscriptionPlans={subscriptionPlans}
        subscriptionPaymentConfig={subscriptionPaymentConfig}
        subscriptionPaymentRequests={subscriptionPaymentRequests}
        loginReviews={loginReviews}
      />
    </div>
  )
}
