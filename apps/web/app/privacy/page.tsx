import type { Metadata } from 'next'
import Link from 'next/link'
import PublicSiteShell from '../../components/public/PublicSiteShell'
import styles from '../../components/public/public-site.module.css'

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'How Retivox handles account, business, customer, transaction and device information.',
  robots: { index: true, follow: true },
}

export default function PrivacyPolicyPage() {
  return <PublicSiteShell>
    <section className={styles.pageHero}><div className={styles.container}><p className={styles.eyebrow}>Privacy and data</p><h1>Retivox privacy policy</h1><p>This policy describes the current Retivox web, Windows and Android services. It identifies current data flows and known retention limitations; it is not a substitute for a final legal review.</p></div></section>
    <article className={`${styles.container} ${styles.prose}`}>
      <div className={styles.notice}>The Retivox service operator’s legal entity, postal address, jurisdiction-specific legal bases and retention periods still need confirmation. The current account-closure workflow preserves some business and financial history; see <Link href="/account-deletion">account deletion</Link>.</div>
      <h2>Information we process</h2>
      <ul>
        <li><strong>Account and access:</strong> name, email, phone where provided, authentication identity, role, business membership, branch access and session/security records.</li>
        <li><strong>Business operations:</strong> business and branch details, products, prices, barcode values, stock, supplier deliveries, sales, receipts, expenses, transfers, customer balances, staff and audit activity entered by authorized users.</li>
        <li><strong>Customer information:</strong> contact and transaction details that a Retivox business chooses to record about its own customers. The business is responsible for providing appropriate notices and entering information it is authorized to use.</li>
        <li><strong>Payments:</strong> payment method, amount, status, provider references, payer details and verification records. Card and mobile money processing is handled through configured providers; Retivox does not ask users to enter a provider passkey, PIN or one-time code into Retivox.</li>
        <li><strong>Device and diagnostics:</strong> device-local preferences and cached records needed for offline operation. The native app can write diagnostic error logs to the device. Logs are not intentionally uploaded automatically; if a user sends them to support they may contain technical context and should be reviewed for sensitive information first.</li>
      </ul>
      <h2>Camera and barcode scanning</h2><p>The Android application requests camera access for barcode scanning. Camera frames are used on-device to recognize a barcode; the scanned code may then be used to search the product catalog or be included in a business record that the user saves and synchronizes. Retivox does not use barcode scanning as a general-purpose photo upload feature.</p>
      <h2>Local storage and synchronization</h2><p>The web PWA and native applications store selected business records and pending operations on the device to support offline use. Pending sales and other queued changes synchronize with Retivox when connectivity returns. A record stored locally is not necessarily accepted by the server or confirmation of payment. Some authentication secrets are stored using platform secure storage; operational caches and database records are stored in the application’s local storage area. Users should secure devices, use device lock and avoid sharing devices. Clearing browser storage or app data can remove local-only records.</p>
      <h2>How information is used</h2><p>We process information to authenticate users, provide authorized business and platform features, synchronize offline activity, calculate and display business summaries from recorded data, process and reconcile payments, provide support, secure the service, diagnose failures and meet operational or legal obligations. We do not state that every calculation or business record has been independently audited.</p>
      <h2>Cloud services and recipients</h2><p>Retivox uses Supabase for authentication, database and backend services, and Vercel to host the Next.js web application and its API routes. Payment processing may involve Safaricom Daraja for M-Pesa and Pesapal for hosted payment checkout or notifications, depending on the configured flow. Windows release assets and update metadata may be delivered through GitHub Releases. Google Play may distribute the Android app if it is published there. These providers process information needed for their respective services under their own terms and privacy notices. Business customer records are not sold by Retivox.</p>
      <h2>Payment details</h2><p>Retivox stores payment outcomes and references needed to reconcile transactions and subscriptions. M-Pesa PINs, one-time codes, consumer secrets and provider passkeys must be entered only in the provider’s trusted interface where applicable and are not part of ordinary Retivox transaction data. A business’s customers’ physical-goods payments are separate from payments for Retivox software access.</p>
      <h2>Retention and account deletion</h2><p>Account closure revokes access and, after the approved lifecycle operation, removes the authentication identity. The current implementation does not automatically delete all business sales, receipts, inventory movements, customer balances, expenses, payment/subscription history or audit records. Some business history may remain when it is needed for continuity of other owners or business records. Retivox has not set a verified retention schedule or legal basis for every retained category, and no general automatic purge or anonymization period is promised here. This policy needs legal and operational review before public commercial launch.</p>
      <p>Owners can start an eligible secure account closure in account settings. Users who cannot sign in can submit an external request at <Link href="/account-deletion">the account deletion page</Link>. Requests may require identity verification and review of pending offline activity. The page explains current retention limits.</p>
      <h2>Security</h2><p>Retivox uses role and business-scoped authorization in its application and backend, secure transport for network requests, and platform secure storage for supported credentials. No internet-connected system or local device can be guaranteed risk-free. Users should protect credentials, control staff access and report suspected account compromise through <Link href="/support">support</Link>.</p>
      <h2>Children</h2><p>Retivox is designed for business operators, not for children. We do not intentionally target children. If a business enters information about a minor, that business must ensure it has a lawful reason to do so and follows applicable requirements.</p>
      <h2>Privacy enquiries</h2><p>Use the public channels on the <Link href="/support">support page</Link> to ask about personal information or submit an account request. Contact details are loaded from Retivox’s published platform settings.</p>
      <h2>Changes</h2><p>We may update this policy when the service or its data practices change. The current version will be published at this URL. Material changes should be communicated through the service when appropriate.</p>
    </article>
  </PublicSiteShell>
}
