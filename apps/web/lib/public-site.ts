import 'server-only'

import { unstable_cache } from 'next/cache'
import { windowsReleaseRevalidateSeconds } from './public-release-cache'
import { createServiceRoleClient } from './supabase/admin'

const officialGooglePlayUrl = 'https://play.google.com/store/apps/details?id=com.retivox.retivox_client'

export function getGooglePlayUrl() {
  const configuredUrl = process.env.NEXT_PUBLIC_GOOGLE_PLAY_URL?.trim()
  return configuredUrl?.startsWith('https://play.google.com/store/apps/')
    ? configuredUrl
    : officialGooglePlayUrl
}

export type PublicPlan = {
  plan_key: string
  name: string
  description: string
  monthly_amount: number
  yearly_amount: number
  lifetime_amount: number | null
  monthly_enabled: boolean
  yearly_enabled: boolean
  lifetime_enabled: boolean
  trial_days: number
  currency: string
  branch_limit: number | null
  sort_order: number
}

export type PublicContacts = {
  phone: string | null
  email: string | null
  whatsapp: string | null
  website: string | null
  hours: string | null
  message: string | null
}

export const getPublicSiteData = unstable_cache(async () => {
  try {
    const service = createServiceRoleClient()
    const [plansResult, contactResult] = await Promise.all([
      service.from('platform_subscription_plans')
        .select('plan_key,name,description,monthly_amount,yearly_amount,lifetime_amount,monthly_enabled,yearly_enabled,lifetime_enabled,trial_days,currency,branch_limit,sort_order')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      service.from('platform_subscription_payment_config')
        .select('support_phone,support_email,support_whatsapp,support_website,support_hours,support_message,support_phone_enabled,support_email_enabled,support_whatsapp_enabled,support_website_enabled')
        .eq('id', true)
        .maybeSingle(),
    ])

    const validPhone = (enabled: unknown, value: unknown) => enabled === true && typeof value === 'string' && value.trim() ? value.trim() : null
    const rawWebsite = validPhone(contactResult.data?.support_website_enabled, contactResult.data?.support_website)
    let website: string | null = null
    if (rawWebsite) {
      try {
        const parsed = new URL(rawWebsite)
        if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) website = parsed.toString()
      } catch { /* Invalid configured URLs are never published. */ }
    }
    const rawEmail = validPhone(contactResult.data?.support_email_enabled, contactResult.data?.support_email)
    const email = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null
    const rawWhatsapp = validPhone(contactResult.data?.support_whatsapp_enabled, contactResult.data?.support_whatsapp)
    const whatsapp = rawWhatsapp && /^[+\d\s().-]+$/.test(rawWhatsapp) ? rawWhatsapp : null
    const plans = (plansResult.error ? [] : plansResult.data ?? []).map((row) => ({
      ...row,
      monthly_amount: Number(row.monthly_amount ?? 0),
      yearly_amount: Number(row.yearly_amount ?? 0),
      lifetime_amount: row.lifetime_amount == null ? null : Number(row.lifetime_amount),
      trial_days: Number(row.trial_days ?? 0),
      branch_limit: row.branch_limit == null ? null : Number(row.branch_limit),
    })) as PublicPlan[]

    return {
      plans,
      contacts: {
        phone: validPhone(contactResult.data?.support_phone_enabled, contactResult.data?.support_phone),
        email,
        whatsapp,
        website,
        hours: typeof contactResult.data?.support_hours === 'string' ? contactResult.data.support_hours.trim() || null : null,
        message: typeof contactResult.data?.support_message === 'string' ? contactResult.data.support_message.trim() || null : null,
      } satisfies PublicContacts,
    }
  } catch {
    return { plans: [] as PublicPlan[], contacts: { phone: null, email: null, whatsapp: null, website: null, hours: null, message: null } satisfies PublicContacts }
  }
}, ['retivox-public-site-v1'], { revalidate: 300 })

export function formatPublicPrice(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString('en', { maximumFractionDigits: 2 })}`
  }
}

export function phoneHref(phone: string) {
  return `tel:${phone.replace(/[^+\d]/g, '')}`
}

export function whatsappHref(phone: string) {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = `254${digits.slice(1)}`
  return digits ? `https://wa.me/${digits}` : null
}

export type WindowsRelease = {
  version: string
  title: string
  notes: string
  releaseUrl: string
  publishedAt: string | null
  asset: { name: string; url: string; size: number } | null
  checksumAsset: { name: string; url: string } | null
}

export function getWindowsReleaseRepository() {
  return process.env.RETIVOX_PUBLIC_RELEASE_REPOSITORY?.trim() || 'SallifanNyagaka/retivox-releases'
}

export const getLatestWindowsRelease = unstable_cache(async (): Promise<WindowsRelease | null> => {
  const repository = getWindowsReleaseRepository()
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) return null
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=20`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Retivox-release-metadata' },
      next: { revalidate: windowsReleaseRevalidateSeconds },
    })
    if (!response.ok) return null
    const releases: unknown = await response.json()
    if (!Array.isArray(releases)) return null
    for (const release of releases) {
      if (!release || typeof release !== 'object') continue
      const item = release as Record<string, unknown>
      if (item.draft === true || item.prerelease === true || typeof item.tag_name !== 'string' || typeof item.html_url !== 'string') continue
      let releaseUrl: URL
      try { releaseUrl = new URL(item.html_url) } catch { continue }
      if (releaseUrl.origin !== 'https://github.com') continue
      const assets = Array.isArray(item.assets) ? item.assets : []
      const installer = assets.find((asset) => {
        if (!asset || typeof asset !== 'object') return false
        const value = asset as Record<string, unknown>
        if (typeof value.name !== 'string' || typeof value.browser_download_url !== 'string') return false
        const name = value.name.toLowerCase()
        if (!/\.(exe|msi)$/.test(name)) return false
        try { return new URL(value.browser_download_url).origin === 'https://github.com' } catch { return false }
      }) as Record<string, unknown> | undefined
      const checksum = assets.find((asset) => {
        if (!asset || typeof asset !== 'object') return false
        const value = asset as Record<string, unknown>
        if (typeof value.name !== 'string' || !value.name.toLowerCase().includes('sha256')) return false
        try { return new URL(String(value.browser_download_url)).origin === 'https://github.com' } catch { return false }
      }) as Record<string, unknown> | undefined
      const title = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.tag_name
      return {
        version: item.tag_name,
        title,
        notes: typeof item.body === 'string' ? item.body.slice(0, 12000) : '',
        releaseUrl: releaseUrl.toString(),
        publishedAt: typeof item.published_at === 'string' ? item.published_at : null,
        asset: installer ? { name: String(installer.name), url: String(installer.browser_download_url), size: Number(installer.size ?? 0) } : null,
        checksumAsset: checksum ? { name: String(checksum.name), url: String(checksum.browser_download_url) } : null,
      }
    }
  } catch {
    return null
  }
  return null
}, ['retivox-windows-release-v1'], { revalidate: windowsReleaseRevalidateSeconds })
