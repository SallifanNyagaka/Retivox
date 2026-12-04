import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../../components/public/PublicSiteShell'
import styles from '../../components/public/public-site.module.css'
import { getPublicSiteData, phoneHref, whatsappHref } from '../../lib/public-site'

export const metadata: Metadata = { title: 'Support', description: 'Contact Retivox support using the public channels configured by Retivox.' }

export default async function SupportPage() {
  const { contacts } = await getPublicSiteData()
  const whatsapp = contacts.whatsapp ? whatsappHref(contacts.whatsapp) : null
  return <PublicSiteShell>
    <section className={styles.pageHero}><div className={styles.container}><p className={styles.eyebrow}>Retivox help</p><h1>Support for your account and app.</h1><p>Contact details on this page come from the Retivox platform support configuration.</p></div></section>
    <section className={styles.section}><div className={`${styles.container} ${styles.contactGrid}`}>
      {contacts.phone ? <article className={styles.contactCard}><h2>Call Retivox</h2><p>Speak to support using the published business support number.</p><a className={styles.buttonPrimary} href={phoneHref(contacts.phone)}>{contacts.phone}</a></article> : null}
      {contacts.email ? <article className={styles.contactCard}><h2>Email support</h2><p>Send account or application questions to the published support address.</p><a className={styles.buttonPrimary} href={`mailto:${contacts.email}`}>{contacts.email}</a></article> : null}
      {whatsapp ? <article className={styles.contactCard}><h2>WhatsApp</h2><p>Open a conversation with the configured support number.</p><a className={styles.buttonPrimary} href={whatsapp} target="_blank" rel="noreferrer">Message support</a></article> : null}
      {contacts.website ? <article className={styles.contactCard}><h2>Support website</h2><p>Use the configured support website.</p><a className={styles.buttonPrimary} href={contacts.website} target="_blank" rel="noreferrer">Open support website</a></article> : null}
      {contacts.hours ? <article className={styles.contactCard}><h2>Support hours</h2><p>{contacts.hours}</p>{contacts.message ? <p>{contacts.message}</p> : null}</article> : null}
      {!contacts.phone && !contacts.email && !whatsapp && !contacts.website ? <article className={styles.contactCard}><h2>Contact settings unavailable</h2><p>Retivox support contact details have not been published yet.</p></article> : null}
      <article className={styles.contactCard}><h2>Account deletion</h2><p>Start an account deletion request or review the information Retivox retains after closure.</p><Link className={styles.buttonSecondary} href="/account-deletion">Account deletion options</Link></article>
    </div></section>
  </PublicSiteShell>
}
