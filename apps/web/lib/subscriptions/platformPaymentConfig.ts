export type PlatformManualPaymentOption = {
  id: string
  method: 'mpesa_manual' | 'bank_transfer' | 'cash_deposit' | 'other'
  label: string
  destination: string
  accountName: string
  accountReference: string
  instructions: string
  active: boolean
}

export type PlatformSubscriptionPaymentConfig = {
  manual_payment_options: PlatformManualPaymentOption[]
  support_phone: string | null
  support_email: string | null
  support_whatsapp: string | null
  support_website: string | null
  support_message: string
  support_phone_enabled: boolean
  support_email_enabled: boolean
  support_whatsapp_enabled: boolean
  support_website_enabled: boolean
  support_hours: string
  support_availability_message: string
  support_address: string
  support_address_enabled: boolean
  support_instructions: string
}

export const EMPTY_PLATFORM_SUBSCRIPTION_PAYMENT_CONFIG: PlatformSubscriptionPaymentConfig = {
  manual_payment_options: [],
  support_phone: null,
  support_email: null,
  support_whatsapp: null,
  support_website: null,
  support_message: 'Need help with your subscription payment? Call or message us.',
  support_phone_enabled: false,
  support_email_enabled: false,
  support_whatsapp_enabled: false,
  support_website_enabled: false,
  support_hours: '',
  support_availability_message: '',
  support_address: '',
  support_address_enabled: false,
  support_instructions: '',
}

export function parsePlatformManualPaymentOptions(value: unknown): PlatformManualPaymentOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return []
    const option = item as Record<string, unknown>
    if (
      typeof option.id !== 'string' ||
      !['mpesa_manual', 'bank_transfer', 'cash_deposit', 'other'].includes(String(option.method)) ||
      typeof option.label !== 'string' || typeof option.destination !== 'string'
    ) return []
    return [{
      id: option.id,
      method: option.method as PlatformManualPaymentOption['method'],
      label: option.label,
      destination: option.destination,
      accountName: typeof option.accountName === 'string' ? option.accountName : '',
      accountReference: typeof option.accountReference === 'string' ? option.accountReference : '',
      instructions: typeof option.instructions === 'string' ? option.instructions : '',
      active: option.active === true,
    }]
  })
}

export function parsePlatformSubscriptionPaymentConfig(value: unknown): PlatformSubscriptionPaymentConfig {
  const row = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  return {
    manual_payment_options: parsePlatformManualPaymentOptions(row.manual_payment_options),
    support_phone: typeof row.support_phone === 'string' ? row.support_phone : null,
    support_email: typeof row.support_email === 'string' ? row.support_email : null,
    support_whatsapp: typeof row.support_whatsapp === 'string' ? row.support_whatsapp : null,
    support_website: typeof row.support_website === 'string' ? row.support_website : null,
    support_message: typeof row.support_message === 'string'
      ? row.support_message
      : EMPTY_PLATFORM_SUBSCRIPTION_PAYMENT_CONFIG.support_message,
    support_phone_enabled: row.support_phone_enabled === true,
    support_email_enabled: row.support_email_enabled === true,
    support_whatsapp_enabled: row.support_whatsapp_enabled === true,
    support_website_enabled: row.support_website_enabled === true,
    support_hours: typeof row.support_hours === 'string' ? row.support_hours : '',
    support_availability_message: typeof row.support_availability_message === 'string' ? row.support_availability_message : '',
    support_address: typeof row.support_address === 'string' ? row.support_address : '',
    support_address_enabled: row.support_address_enabled === true,
    support_instructions: typeof row.support_instructions === 'string' ? row.support_instructions : '',
  }
}
