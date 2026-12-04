import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../../components/public/PublicSiteShell'
import styles from '../../components/public/public-site.module.css'
import { getPublicSiteData, phoneHref, whatsappHref } from '../../lib/public-site'

export const metadata: Metadata = { title: 'Account deletion request', description: 'Request deletion of a Retivox account and learn how account and business records are handled.' }

export default async function AccountDeletionPage() {
  const { contacts } = await getPublicSiteData()
  const subject = encodeURIComponent('Retivox account deletion request')
  const body = encodeURIComponent('I am requesting deletion of my Retivox account.\n\nAccount email: \nBusiness name (if applicable): \n\nPlease tell me if you need additional identity verification. I understand that Retivox will verify my identity before acting on this request.')
  const emailHref = contacts.email ? `mailto:${contacts.email}?subject=${subject}&body=${body}` : null
  const whatsapp = contacts.whatsapp ? whatsappHref(contacts.whatsapp) : null
  return <PublicSiteShell>
    <section className={styles.pageHero}><div className={styles.container}><p className={styles.eyebrow}>Your data choices</p><h1>Request account deletion.</h1><p>This page is the external account deletion request resource for Retivox. You can initiate a request without installing the app.</p></div></section>
    <section className={styles.section}><div className={`${styles.container} ${styles.prose}`}>
      <div className={styles.notice}>Do not send your password, PIN, one-time code, payment passkey or other sign-in secret in a deletion request. Retivox will verify identity through a secure follow-up step.</div>
      <h2>Start a request</h2>
      {emailHref ? <p><a className={styles.buttonPrimary} href={emailHref}>Email a deletion request to Retivox</a></p> : <p>Use one of the configured support channels below and clearly state that you are requesting Retivox account deletion. Support contact details are set in the Retivox platform.</p>}
      {contacts.phone ? <p><a href={phoneHref(contacts.phone)}>Call {contacts.phone}</a></p> : null}
      {contacts.email ? <p><a href={`mailto:${contacts.email}`}>Email {contacts.email}</a></p> : null}
      {whatsapp ? <p><a href={whatsapp} target="_blank" rel="noreferrer">Request assistance through WhatsApp</a></p> : null}
      {contacts.website ? <p><a href={contacts.website} target="_blank" rel="noreferrer">Open the configured support website</a></p> : null}
      {!contacts.email && !contacts.phone && !whatsapp && !contacts.website ? <div className={styles.notice}>Retivox has not published a support contact. The platform owner must configure a public support email or phone before this request route can receive external requests.</div> : null}
      <h2>Owners can also close an eligible account online</h2>
      <p>An active owner with an email-and-password account can sign in to the web app, open Settings, and use the Danger zone. The existing flow requires password reauthentication, checks the current device’s pending sale queue, and warns about offline devices before access is revoked. Accounts using unsupported sign-in methods should use the support request above for assisted identity verification.</p>
      <p><Link href="/app">Open the Retivox web app</Link></p>
      <h2>What happens to records?</h2>
      <p>Retivox currently revokes account access and removes the authentication identity after the approved closure operation. Business sales, receipts, inventory movements, customer balances, expenses, subscription/payment history and audit records are preserved by the current implementation, especially where business continuity or other owners apply. Retivox has not established a verified retention schedule for every record category. This policy and any retention period require legal and operational review; do not treat this disclosure as a legal determination.</p>
      <p>Requests are subject to identity verification and pending offline transaction review. The support team should explain any additional steps, records retained, and expected handling before completing an assisted request.</p>
      <h2>Privacy details</h2><p>Read the <Link href="/privacy">Retivox privacy policy</Link> for current information about account and business data.</p>
    </div></section>
  </PublicSiteShell>
}
