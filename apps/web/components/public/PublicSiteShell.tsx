import type { ReactNode } from 'react'
import Link from 'next/link'
import { getPublicSiteData, phoneHref, whatsappHref } from '../../lib/public-site'
import styles from './public-site.module.css'

const nav = [
  ['Features', '/#features'],
  ['Pricing', '/pricing'],
  ['Downloads', '/downloads'],
  ['Support', '/support'],
] as const

export default async function PublicSiteShell({ children }: { children: ReactNode }) {
  const { contacts } = await getPublicSiteData()
  const whatsapp = contacts.whatsapp ? whatsappHref(contacts.whatsapp) : null
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <Link href="/" className={styles.brand} aria-label="Retivox home">
            <img src="/retivox-icon.svg" alt="" width="36" height="36" />
            <span>Retivox</span>
          </Link>
          <nav className={styles.nav} aria-label="Main navigation">
            {nav.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
          </nav>
          <div className={styles.headerActions}>
            <Link className={styles.signIn} href="/app">Sign in</Link>
            <Link className={styles.buttonSmall} href="/register">Start free trial</Link>
          </div>
        </div>
      </header>
      <main>{children}</main>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerGrid}`}>
          <div>
            <Link href="/" className={styles.brand}><img src="/retivox-icon.svg" alt="" width="32" height="32" /><span>Retivox</span></Link>
            <p className={styles.muted}>Sales, stock and business operations in one workspace, with offline support for day-to-day work.</p>
            {contacts.message ? <p className={styles.muted}>{contacts.message}</p> : null}
          </div>
          <div><strong>Explore</strong><Link href="/pricing">Pricing</Link><Link href="/downloads">Downloads</Link><Link href="/app">Web app</Link><Link href="/support">Support</Link></div>
          <div><strong>Policies</strong><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/account-deletion">Account deletion</Link></div>
          <div><strong>Contact</strong>
            {contacts.phone ? <a href={phoneHref(contacts.phone)}>{contacts.phone}</a> : null}
            {contacts.email ? <a href={`mailto:${contacts.email}`}>{contacts.email}</a> : null}
            {whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp</a> : null}
            {contacts.website ? <a href={contacts.website} target="_blank" rel="noreferrer">Support website</a> : null}
            {contacts.hours ? <span className={styles.muted}>{contacts.hours}</span> : null}
            {!contacts.phone && !contacts.email && !whatsapp && !contacts.website ? <span className={styles.muted}>Support contacts are being updated.</span> : null}
          </div>
        </div>
        <div className={`${styles.container} ${styles.footerBottom}`}><span>Retivox business management</span><span>Public website and business app share one deployment.</span></div>
      </footer>
    </div>
  )
}
