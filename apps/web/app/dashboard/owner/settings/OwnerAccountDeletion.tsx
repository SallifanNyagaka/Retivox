'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState } from 'react'
import { startTransition } from 'react'
import Modal from '../../../../components/ui/Modal'
import LoadingOverlay from '../../../../components/ui/LoadingOverlay'
import { listOfflineEmployeeSales, syncOfflineEmployeeSales } from '../../../../lib/pwa/offlineEmployeeSales'
import type { FormState, UserProfileRow } from './types'
import { deleteOwnerAccountAction } from './actions'

type Props = {
  owner: UserProfileRow
  businessName: string
  selfServiceEnabled: boolean
  supportEmail: string | null
  supportPhone: string | null
  supportWebsite: string | null
}

const initialState: FormState = { error: null, success: false }

export default function OwnerAccountDeletion({ owner, businessName, selfServiceEnabled, supportEmail, supportPhone, supportWebsite }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [queueError, setQueueError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [requestId, setRequestId] = useState('')
  const [state, action, isPending] = useActionState(deleteOwnerAccountAction, initialState)

  useEffect(() => {
    if (state.success) router.replace('/login?account=deleted')
  }, [router, state.success])

  const inspectQueue = async () => {
    setQueueError(null)
    try {
      const pending = await listOfflineEmployeeSales(owner.id)
      setPendingCount(pending.length)
    } catch {
      setPendingCount(null)
      setQueueError('This device’s saved sale queue could not be checked. Account closure is blocked until it can be checked safely.')
    }
  }

  const openDialog = () => {
    setOpen(true)
    setConfirmation('')
    setRequestId(crypto.randomUUID())
    void inspectQueue()
  }

  const syncQueue = async () => {
    setSyncing(true)
    try {
      await syncOfflineEmployeeSales(owner.id)
      await inspectQueue()
    } catch {
      setQueueError('Pending sales could not all be synchronized. Review them before closing this account.')
    } finally {
      setSyncing(false)
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmation !== 'DELETE') return
    const data = new FormData(event.currentTarget)
    startTransition(() => action(data))
  }

  return (
    <section className="rounded-2xl border p-5" style={{ borderColor: 'var(--color-danger)', background: 'var(--color-danger-light)' }}>
      {isPending && <LoadingOverlay message="Revoking account access and closing the business…" />}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="m-0 text-base font-bold" style={{ color: 'var(--color-danger)' }}>Danger zone</h2>
          <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--color-text-primary)' }}>
            Permanently remove your owner access. If another owner remains, the business stays active for them.
          </p>
        </div>
        {selfServiceEnabled ? (
          <button type="button" className="btn-danger" onClick={openDialog}>Delete owner account</button>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <p className="m-0">Self-service deletion is temporarily disabled in this release and is restricted to email/password accounts. Contact Retivox support for assisted deletion.</p>
            <div className="flex flex-wrap gap-3">
              {supportPhone ? <a href={`tel:${supportPhone.replace(/[^+\d]/g, '')}`} className="font-semibold underline">Call support</a> : null}
              {supportEmail ? <a href={`mailto:${supportEmail}`} className="font-semibold underline">Email support</a> : null}
              {supportWebsite ? <a href={supportWebsite} target="_blank" rel="noreferrer" className="font-semibold underline">Support website</a> : null}
              {!supportPhone && !supportEmail && !supportWebsite ? <Link href="/privacy" className="font-semibold underline">Read account closure notice</Link> : null}
            </div>
          </div>
        )}
      </div>

      <Modal isOpen={open} title="Delete owner account" onClose={() => !isPending && setOpen(false)}>
        <form onSubmit={onSubmit} className="flex max-h-[78vh] flex-col gap-4 overflow-y-auto pr-1">
          <input type="hidden" name="requestId" value={requestId} />
          <div className="rounded-xl border p-4 text-sm" style={{ borderColor: 'var(--color-danger)', color: 'var(--color-text-primary)' }}>
            <p className="m-0 font-semibold">This removes your sign-in and access to {businessName}.</p>
            <ul className="my-2 list-disc space-y-1 pl-5">
              <li>If you are the only owner, the business and its branches will be archived and staff access revoked.</li>
              <li>If another owner remains, the business continues under that owner.</li>
              <li>Sales, inventory, receivables, subscription and audit history are preserved pending the retention policy review; payment history is not refunded.</li>
              <li>Your account contact details are removed from the active profile. You can register again after Auth cleanup completes.</li>
            </ul>
            <p className="m-0 text-xs">Other offline devices cannot be inspected here. Their unsynchronized transactions may be rejected after access is revoked.</p>
            <Link className="mt-2 inline-block text-xs font-semibold underline" href="/privacy" target="_blank">Read the account closure and records notice</Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3" style={{ borderColor: 'var(--color-border)' }}>
            <div>
              <p className="m-0 text-sm font-semibold">Optional data export</p>
              <p className="m-0 text-xs" style={{ color: 'var(--color-text-muted)' }}>Download available business reports before deletion.</p>
            </div>
            <Link className="btn-outline" href="/dashboard/owner/exports" target="_blank">Open exports</Link>
          </div>

          <div className="rounded-xl border p-3" style={{ borderColor: queueError || (pendingCount ?? 0) > 0 ? 'var(--color-danger)' : 'var(--color-border)' }}>
            <p className="m-0 text-sm font-semibold">This device’s pending sales</p>
            {pendingCount === null && !queueError ? <p className="mt-1 mb-0 text-xs">Checking saved sales…</p> : null}
            {queueError ? <p role="alert" className="mt-1 mb-0 text-sm">{queueError}</p> : null}
            {pendingCount !== null && !queueError ? <p className="mt-1 mb-0 text-sm">{pendingCount} sale(s) waiting for server confirmation.</p> : null}
            {(pendingCount ?? 0) > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-outline" disabled={syncing || isPending} onClick={syncQueue}>
                  {syncing ? 'Syncing…' : 'Sync pending sales'}
                </button>
                <Link className="btn-outline" href="/dashboard/transactions" target="_blank">Review sales</Link>
              </div>
            ) : null}
          </div>

          <label className="flex flex-col gap-1 text-sm">
            Reason
            <select name="reasonCode" required defaultValue="prefer_not_to_say" className="rounded-lg border bg-transparent px-3 py-2">
              <option value="business_closed">Business closed</option><option value="subscription_cost">Subscription cost</option>
              <option value="missing_functionality">Missing functionality</option><option value="performance">Application performance</option>
              <option value="difficult_to_use">Difficult to use</option><option value="switching_system">Switching systems</option>
              <option value="no_longer_needed">No longer needed</option><option value="other">Other reason</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Optional feedback
            <textarea name="feedback" maxLength={1000} rows={2} className="rounded-lg border bg-transparent px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">Current account password
            <input name="password" type="password" autoComplete="current-password" required maxLength={256} className="rounded-lg border bg-transparent px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">Type DELETE to confirm
            <input name="confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" className="rounded-lg border bg-transparent px-3 py-2" />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input name="acknowledged" type="checkbox" required className="mt-1" />
            I understand that access is revoked immediately and the business may be archived.
          </label>
          {state.error ? <p role="alert" className="m-0 text-sm" style={{ color: 'var(--color-danger)' }}>{state.error}</p> : null}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-outline" disabled={isPending} onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn-danger" disabled={isPending || syncing || pendingCount !== 0 || Boolean(queueError) || confirmation !== 'DELETE'}>
              {isPending ? 'Deleting account…' : 'Delete account'}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  )
}
