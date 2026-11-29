'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  cancelOfflineEmployeeSale,
  listOfflineEmployeeSales,
  retryOfflineEmployeeSale,
  releaseOfflineSaleCorrectionReview,
  saveOfflineSalePriceCorrection,
  verifyOfflineSaleBeforeCorrection,
  type OfflineEmployeeSaleQueueItem,
} from '../../../../lib/pwa/offlineEmployeeSales'
import { createClient } from '../../../../lib/supabase/client'

function money(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

export default function OfflineSalesQueuePanel({ userId, currency }: { userId: string; currency: string }) {
  const [sales, setSales] = useState<OfflineEmployeeSaleQueueItem[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setSales(await listOfflineEmployeeSales(userId))
      setMessage(null)
    } catch {
      setMessage('Saved offline sales could not be read from this browser.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    setOnline(navigator.onLine)
    void refresh()
    const update = () => {
      setOnline(navigator.onLine)
      void refresh()
    }
    window.addEventListener('online', update)
    window.addEventListener('retivox:offline-sales-synced', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('retivox:offline-sales-synced', update)
    }
  }, [refresh])

  async function forceSync(saleId: string) {
    setBusyId(saleId)
    setMessage(null)
    try {
      const { data } = await createClient().auth.getSession()
      if (data.session?.user.id !== userId) {
        setMessage('Sign in as the employee who recorded these sales before syncing them.')
        return
      }
      const result = await retryOfflineEmployeeSale(userId, saleId)
      setMessage(result.synced ? 'Sale synced successfully.' : result.needsAttention ? 'The server rejected this sale. Review the details before trying again.' : 'Sale remains saved and will retry when the connection is available.')
      window.dispatchEvent(new Event('retivox:offline-sales-synced'))
      await refresh()
    } catch {
      setMessage('Sync could not complete. The sale remains saved on this device.')
    } finally {
      setBusyId(null)
    }
  }

  async function cancel(saleId: string) {
    if (!window.confirm('Cancel this saved sale? It will remain in this browser as cancelled and will not be synced.')) return
    setBusyId(saleId)
    try {
      const cancelled = await cancelOfflineEmployeeSale(userId, saleId)
      setMessage(cancelled ? 'Saved sale cancelled.' : 'This sale is currently syncing or has already been completed.')
      await refresh()
    } catch {
      setMessage('Could not cancel the saved sale.')
    } finally {
      setBusyId(null)
    }
  }

  async function reviewCorrection(sale: OfflineEmployeeSaleQueueItem) {
    setBusyId(sale.id)
    setMessage(null)
    let ownsReviewClaim = false
    try {
      const { data } = await createClient().auth.getSession()
      if (data.session?.user.id !== userId) {
        setMessage('Sign in as the employee who recorded this sale before reviewing it.')
        return
      }
      const verification = await verifyOfflineSaleBeforeCorrection(userId, sale.id)
      if (verification.outcome !== 'not_found') {
        setMessage(verification.message)
        await refresh()
        return
      }
      ownsReviewClaim = true
      const totals: number[] = []
      for (let index = 0; index < sale.items.length; index++) {
        const raw = window.prompt(`Enter the confirmed line total for item ${index + 1} from the original receipt. Do not use today's catalog price.`)
        if (raw === null) return
        const value = Number(raw)
        if (!Number.isFinite(value) || value < 0) {
          setMessage('Each confirmed line total must be a valid non-negative amount.')
          return
        }
        totals.push(Math.round(value * 100) / 100)
      }
      const correctedSubtotal = totals.reduce((sum, value) => sum + value, 0)
      const correctedTotal = Math.round((correctedSubtotal - sale.discountAmount) * 100) / 100
      if (correctedTotal < 0) {
        setMessage('The saved discount is greater than the corrected line subtotal. Review the sale without syncing it.')
        return
      }
      const difference = Math.round((correctedTotal - sale.totalAmount) * 100) / 100
      const differenceText = difference === 0 ? 'No difference.' : `${difference > 0 ? 'Increase' : 'Decrease'}: ${money(Math.abs(difference), currency)}.`
      const recordedPaid = sale.isCredit ? Number(sale.amountPaid ?? 0) : Number(sale.totalAmount)
      const paymentDifference = Math.round((correctedTotal - recordedPaid) * 100) / 100
      const paymentDifferenceText = paymentDifference === 0
        ? 'No difference from the amount recorded as paid.'
        : `${paymentDifference > 0 ? 'Remaining difference' : 'Recorded overpayment'} versus amount paid: ${money(Math.abs(paymentDifference), currency)}.`
      if (!window.confirm(`Original recorded total: ${money(sale.totalAmount, currency)}. Corrected subtotal: ${money(correctedSubtotal, currency)}. Saved discount: ${money(sale.discountAmount, currency)}. Corrected transaction total: ${money(correctedTotal, currency)}. ${differenceText} Amount recorded as paid: ${money(recordedPaid, currency)}. ${paymentDifferenceText} Existing recorded payments and customer balance will not be changed. Confirm these line values from the original sale evidence?`)) return
      const saved = await saveOfflineSalePriceCorrection(userId, sale.id, totals)
      if (!saved) {
        setMessage('Correction was not saved because the sale status changed. Refresh and verify it again.')
        return
      }
      ownsReviewClaim = false
      if (difference !== 0) {
        setMessage('Correction saved with the original values retained. The payment difference remains unresolved, so this sale was not synced and no payment or balance was changed.')
        await refresh()
        return
      }
      const result = await retryOfflineEmployeeSale(userId, sale.id)
      setMessage(result.needsAttention > 0
        ? 'Correction saved, but the server still requires review. No payment or balance was changed.'
        : 'Correction saved and sync was retried. Review the sale status before taking further action.')
      await refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not safely review this sale.')
    } finally {
      if (ownsReviewClaim) {
        await releaseOfflineSaleCorrectionReview(userId, sale.id)
        await refresh()
      }
      setBusyId(null)
    }
  }

  if (loading || (sales.length === 0 && !message)) return null

  return (
    <section className="w-full rounded-xl border p-4 text-left" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} aria-label="Offline sales waiting to sync">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold" style={{ color: 'var(--color-text-primary)' }}>Saved sales waiting to sync ({sales.length})</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--color-text-muted)' }}>These sales are stored for this signed-in employee on this device.</p>
        </div>
        <button type="button" className="btn-outline" onClick={() => void refresh()} style={{ padding: '8px 14px', borderRadius: 8 }}>Refresh</button>
      </div>
      {message && <p role="status" className="mt-3 text-sm" style={{ color: 'var(--color-danger)' }}>{message}</p>}
      {sales.length > 0 && (
        <ul className="mt-3 divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {sales.map((sale) => (
            <li key={sale.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium" style={{ color: 'var(--color-text-primary)' }}>
                  {sale.items.length} item{sale.items.length === 1 ? '' : 's'} · {sale.paymentMethod.replaceAll('_', ' ')} · {money(Number.isFinite(sale.totalAmount) ? sale.totalAmount : sale.amountPaid ?? 0, currency)}
                </p>
                <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
                  {new Date(sale.recordedAt).toLocaleString()} · {sale.status.replaceAll('_', ' ')}
                  {sale.lastError ? ` · ${sale.lastError}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                {sale.status === 'needs_attention' && (
                  <button type="button" className="btn-outline" disabled={busyId !== null || !online} onClick={() => void reviewCorrection(sale)} style={{ padding: '7px 12px', borderRadius: 8 }}>
                    Review price
                  </button>
                )}
                <button type="button" className="btn-primary" disabled={busyId !== null || !online} onClick={() => void forceSync(sale.id)} style={{ padding: '7px 12px', borderRadius: 8 }}>
                  {busyId === sale.id ? 'Working…' : 'Force sync'}
                </button>
                <button type="button" className="btn-outline" disabled={busyId !== null || sale.status === 'syncing'} onClick={() => void cancel(sale.id)} style={{ padding: '7px 12px', borderRadius: 8 }}>Cancel</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
