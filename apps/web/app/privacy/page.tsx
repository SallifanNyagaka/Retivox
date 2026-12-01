import Link from 'next/link'

export const metadata = { title: 'Account closure and records | Retivox' }

export default function AccountClosurePrivacyNotice() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 text-slate-800">
      <Link href="/" className="text-sm font-semibold text-emerald-800">Retivox</Link>
      <h1 className="mt-5 text-3xl font-bold tracking-tight">Account closure and business records</h1>
      <p className="mt-3 leading-7 text-slate-600">This notice describes the current account closure behavior in Retivox. It is an operational disclosure and does not claim that every legal retention period has been independently established.</p>

      <h2 className="mt-8 text-xl font-semibold">When an owner closes an account</h2>
      <p className="mt-2 leading-7">The owner’s active business access is revoked immediately. If that person is the last owner, the business and its branches are archived, staff memberships are disabled, and future subscription renewal is stopped. If another owner remains, the business stays active for that owner. Account authentication is deleted after the access-revocation transaction succeeds; if provider cleanup fails, access remains revoked and a restricted platform operator can retry the cleanup.</p>

      <h2 className="mt-8 text-xl font-semibold">Information kept to preserve business history</h2>
      <p className="mt-2 leading-7">Sales, receipts, inventory movements, customer balances, expenses, subscription and payment history, and audit records are not deleted by account closure. They remain available only through Retivox’s authorized operational and support controls. Profile contact details are removed from the retired business profile. Account lifecycle records and optional feedback are retained pending the retention policy review. No automatic anonymization or purge schedule is enabled.</p>

      <h2 className="mt-8 text-xl font-semibold">Retention and deletion requests</h2>
      <p className="mt-2 leading-7">Retivox currently does not automatically purge or anonymize archived business, financial, customer or lifecycle records solely because an account is closed. The period and lawful basis for retaining each category require a separate retention schedule. The platform&#39;s existing 12-month default is not treated as a legally verified period. A policy review remains outstanding.</p>

      <h2 className="mt-8 text-xl font-semibold">Offline devices and future registration</h2>
      <p className="mt-2 leading-7">The device initiating closure checks its local pending-sale queue and requires it to be resolved first. Retivox cannot inspect another device that is offline. After access is revoked, unsynchronized operations from that device are not automatically accepted. Once authentication cleanup is complete, the former email address can be used to register again. A new account does not regain access to archived business records or permissions.</p>

      <p className="mt-8 border-t pt-5 text-sm leading-6 text-slate-500">This notice should be reviewed with Retivox’s complete privacy terms and the applicable data-retention schedule before the account-closure feature is enabled in production.</p>
    </main>
  )
}
