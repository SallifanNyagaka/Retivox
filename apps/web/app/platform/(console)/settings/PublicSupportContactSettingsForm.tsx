'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle } from 'lucide-react'
import type { PlatformSubscriptionPaymentConfig } from '../../../../lib/subscriptions/platformPaymentConfig'
import { savePublicSupportContactSettings } from '../actions'

const inputStyle = { width: '100%', minHeight: 40, border: '1px solid var(--color-border)', borderRadius: 9, padding: '8px 10px', background: 'var(--color-background)', color: 'var(--color-text-primary)', fontSize: 13 } as const
const labelStyle = { display: 'grid', gap: 6, color: 'var(--color-text-primary)', fontSize: 12, fontWeight: 700 } as const

export default function PublicSupportContactSettingsForm({ config }: { config: PlatformSubscriptionPaymentConfig & { updated_at?: string | null } }) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setMessage('')
    try {
      const result = await savePublicSupportContactSettings(data)
      if (!result.success) setMessage(result.error ?? 'Unable to save public support contacts.')
      else {
        setMessage('Public support contacts saved.')
        router.refresh()
      }
    } catch {
      setMessage('Unable to save public support contacts.')
    } finally {
      setSaving(false)
    }
  }

  return <form onSubmit={submit} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <p className="lg:col-span-2 text-sm leading-6" style={{ color: 'var(--color-text-muted)' }}>
      Only channels you enable below are published to customers. Public values are served separately from private platform and provider credentials.
    </p>
    <ContactField label="Support email" name="support_email" type="email" value={config.support_email ?? ''} placeholder="help@example.com" enabled={config.support_email_enabled} />
    <ContactField label="Support phone" name="support_phone" type="tel" value={config.support_phone ?? ''} placeholder="+254…" enabled={config.support_phone_enabled} />
    <ContactField label="WhatsApp number" name="support_whatsapp" type="tel" value={config.support_whatsapp ?? ''} placeholder="+254…" enabled={config.support_whatsapp_enabled} />
    <ContactField label="Support website" name="support_website" type="url" value={config.support_website ?? ''} placeholder="https://example.com/help" enabled={config.support_website_enabled} />
    <label style={labelStyle} className="lg:col-span-2">Support hours
      <input name="support_hours" maxLength={120} defaultValue={config.support_hours} placeholder="Monday–Friday, 8:00–17:00 EAT" style={inputStyle} />
    </label>
    <label style={labelStyle} className="lg:col-span-2">Availability message
      <input name="support_availability_message" maxLength={300} defaultValue={config.support_availability_message} placeholder="We usually respond within one business day." style={inputStyle} />
    </label>
    <label style={labelStyle} className="lg:col-span-2">Public business address (optional)
      <input name="support_address" maxLength={240} defaultValue={config.support_address} placeholder="Only add an address customers may visit." style={inputStyle} />
      <VisibilityToggle name="support_address_enabled" label="Show this address to customers" checked={config.support_address_enabled} />
    </label>
    <label style={labelStyle} className="lg:col-span-2">Support instructions
      <textarea name="support_instructions" maxLength={1000} rows={3} defaultValue={config.support_instructions} placeholder="Tell customers what information to include when they contact Retivox." style={{ ...inputStyle, resize: 'vertical' }} />
    </label>
    {config.updated_at ? <p className="lg:col-span-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>Last updated {new Date(config.updated_at).toLocaleString()}.</p> : null}
    {message ? <p role="status" className="lg:col-span-2 text-sm" style={{ color: message.endsWith('saved.') ? 'var(--color-success)' : 'var(--color-danger)' }}>{message}</p> : null}
    <div className="lg:col-span-2"><button type="submit" disabled={saving} aria-busy={saving} className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2.5">{saving ? <><LoaderCircle size={15} className="animate-spin" />Saving…</> : 'Save public contact settings'}</button></div>
  </form>
}

function ContactField({ label, name, type, value, placeholder, enabled }: { label: string; name: string; type: string; value: string; placeholder: string; enabled: boolean }) {
  const toggleName = `${name}_enabled`
  return <label style={labelStyle}>{label}
    <input name={name} type={type} maxLength={type === 'url' ? 500 : type === 'email' ? 254 : 32} defaultValue={value} placeholder={placeholder} style={inputStyle} />
    <VisibilityToggle name={toggleName} label={`Show ${label.toLowerCase()} to customers`} checked={enabled} />
  </label>
}

function VisibilityToggle({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return <label className="mt-1 flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
    <input type="checkbox" name={name} defaultChecked={checked} />{label}
  </label>
}
