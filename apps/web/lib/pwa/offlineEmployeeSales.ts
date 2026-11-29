'use client'

import { createClient } from '../supabase/client'

export type OfflineEmployeeSaleItem = {
  productId: string
  uomId: string
  quantity: number
  recoveryItemId: string | null
  expectedBranchId?: string | null
  confirmedLineTotal?: number | null
  originalConfirmedLineTotal?: number | null
  priceCorrectionConfirmed?: boolean
}

export type OfflineEmployeeSaleInput = {
  userId: string
  businessId?: string | null
  branchId?: string | null
  items: OfflineEmployeeSaleItem[]
  paymentMethod: 'mpesa_manual' | 'cash' | 'card' | 'bank_transfer' | 'other'
  amountPaid: number | null
  amountTendered: number | null
  totalAmount: number
  originalTotalAmount?: number
  isCredit: boolean
  discountAmount: number
  customerName: string | null
  customerPhone: string | null
  customerEmail: string | null
  dueDate: string | null
  mpesaRefCode: string | null
  manualPaymentMethodId?: string | null
  manualPaymentMethodVersion?: number | null
  recordedAt: string
}

type OfflineEmployeeSale = OfflineEmployeeSaleInput & {
  id: string
  status: 'pending' | 'syncing' | 'reviewing' | 'synced' | 'needs_attention' | 'cancelled'
  createdAt: string
  lastAttemptAt: string | null
  syncedAt: string | null
  transactionId: string | null
  lastError: string | null
  confirmedServerSnapshot?: Record<string, unknown> | null
}

export type OfflineSaleSyncSummary = {
  synced: number
  needsAttention: number
  pending: number
}

type OfflineSaleVerification = {
  outcome: 'accepted' | 'not_found' | 'unknown' | 'busy'
  message: string
}

export type OfflineEmployeeSaleQueueItem = Pick<OfflineEmployeeSale,
  'id' | 'businessId' | 'branchId' | 'status' | 'createdAt' | 'lastAttemptAt' | 'transactionId' | 'lastError' | 'recordedAt' | 'paymentMethod' | 'amountPaid' | 'amountTendered' | 'totalAmount' | 'originalTotalAmount' | 'discountAmount' | 'isCredit' | 'items'
>

const DATABASE_NAME = 'retivox-pwa'
const DATABASE_VERSION = 1
const STORE_NAME = 'offline_employee_sales'

function createLocalId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `sale-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onerror = () => reject(request.error ?? new Error('Unable to open offline storage'))
    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('userId', 'userId', { unique: false })
        store.createIndex('status', 'status', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
  })
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()

  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const request = work(transaction.objectStore(STORE_NAME))

    request.onerror = () => reject(request.error ?? new Error('Offline storage request failed'))
    request.onsuccess = () => resolve(request.result)
    transaction.oncomplete = () => database.close()
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Offline storage update failed'))
    }
  })
}

async function getSalesForUser(userId: string): Promise<OfflineEmployeeSale[]> {
  const database = await openDatabase()

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).index('userId').getAll(userId)

    request.onerror = () => reject(request.error ?? new Error('Unable to read offline sales'))
    request.onsuccess = () => {
      database.close()
      resolve((request.result as OfflineEmployeeSale[]).sort((first, second) => first.createdAt.localeCompare(second.createdAt)))
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Unable to read offline sales'))
    }
  })
}

async function saveSale(sale: OfflineEmployeeSale) {
  await withStore('readwrite', (store) => store.put(sale))
}

export async function listOfflineEmployeeSales(userId: string): Promise<OfflineEmployeeSaleQueueItem[]> {
  const sales = await getSalesForUser(userId)
  return sales
    .filter((sale) => sale.status !== 'synced' && sale.status !== 'cancelled')
    .map(({ id, businessId, branchId, status, createdAt, lastAttemptAt, transactionId, lastError, recordedAt, paymentMethod, amountPaid, amountTendered, totalAmount, discountAmount, isCredit, items }) => ({
      id, businessId, branchId, status, createdAt, lastAttemptAt, transactionId, lastError, recordedAt, paymentMethod, amountPaid, amountTendered, totalAmount, discountAmount, isCredit, items,
    }))
}

async function getSaleForUser(userId: string, id: string) {
  const sale = await withStore('readonly', (store) => store.get(id)) as OfflineEmployeeSale | undefined
  return sale?.userId === userId ? sale : null
}

async function updateSaleIf(
  userId: string,
  id: string,
  canUpdate: (sale: OfflineEmployeeSale) => boolean,
  update: (sale: OfflineEmployeeSale) => OfflineEmployeeSale,
) {
  const database = await openDatabase()
  return new Promise<OfflineEmployeeSale | null>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    let updated: OfflineEmployeeSale | null = null
    const request = store.get(id)

    request.onsuccess = () => {
      const sale = request.result as OfflineEmployeeSale | undefined
      if (!sale || sale.userId !== userId || !canUpdate(sale)) return
      updated = update(sale)
      store.put(updated)
    }
    request.onerror = () => reject(request.error ?? new Error('Unable to update offline sale'))
    transaction.oncomplete = () => {
      database.close()
      resolve(updated)
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Unable to update offline sale'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Offline sale update was interrupted'))
    }
  })
}

export async function cancelOfflineEmployeeSale(userId: string, id: string) {
  const sale = await updateSaleIf(
    userId,
    id,
    (current) => current.status === 'pending' || current.status === 'needs_attention',
    (current) => ({ ...current, status: 'cancelled', lastError: null }),
  )
  return sale !== null
}

/**
 * Keeps an employee sale locally until the same signed-in employee reconnects.
 * The UUID is sent to the database wrapper so a retry can never duplicate it.
 */
export async function queueOfflineEmployeeSale(input: OfflineEmployeeSaleInput) {
  const sale: OfflineEmployeeSale = {
    ...input,
    id: createLocalId(),
    status: 'pending',
    createdAt: new Date().toISOString(),
    lastAttemptAt: null,
    syncedAt: null,
    transactionId: null,
    lastError: null,
  }

  await saveSale(sale)
  return sale
}

/**
 * Sends pending offline employee sales through the existing idempotent RPC.
 */
export async function syncOfflineEmployeeSales(
  userId: string,
  options: { saleId?: string; force?: boolean } = {},
): Promise<OfflineSaleSyncSummary> {
  if (!navigator.onLine) {
    return { synced: 0, needsAttention: 0, pending: 0 }
  }

  const sales = await getSalesForUser(userId)
  const staleCutoff = Date.now() - 2 * 60 * 1000
  const pendingSales = sales.filter((sale) => {
    if (options.saleId && sale.id !== options.saleId) return false
    if (sale.status === 'pending') return true
    if (sale.status === 'needs_attention') return Boolean(options.force)
    return sale.status === 'syncing' && (!sale.lastAttemptAt || Date.parse(sale.lastAttemptAt) < staleCutoff)
  })
  const supabase = createClient()
  let synced = 0
  let needsAttention = 0

  for (const sale of pendingSales) {
    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData.session?.user.id !== userId) break

    const attemptAt = new Date().toISOString()
    const claimed = await updateSaleIf(
      userId,
      sale.id,
      (current) => {
        if (current.status === 'pending') return true
        if (current.status === 'needs_attention') return Boolean(options.force)
        return current.status === 'syncing' && current.lastAttemptAt === sale.lastAttemptAt &&
          (!current.lastAttemptAt || Date.parse(current.lastAttemptAt) < staleCutoff)
      },
      (current) => ({ ...current, status: 'syncing', lastAttemptAt: attemptAt, lastError: null }),
    )
    if (!claimed) continue

    try {
      const response = await supabase.rpc('employee_record_transaction_offline_with_payment_method_v1', {
        p_items: claimed.items,
        p_payment_method: claimed.paymentMethod,
        p_amount_paid: claimed.amountPaid ?? null,
        p_amount_tendered: claimed.amountTendered ?? null,
        p_customer_email: claimed.customerEmail ?? null,
        p_due_date: claimed.dueDate ?? null,
        p_is_credit: claimed.isCredit ?? false,
        p_discount_amount: claimed.discountAmount,
        p_customer_name: claimed.customerName,
        p_customer_phone: claimed.customerPhone,
        p_reference_code: claimed.mpesaRefCode,
        p_recorded_at: claimed.recordedAt,
        p_local_id: claimed.id,
        p_manual_payment_method_id: claimed.manualPaymentMethodId ?? null,
        p_manual_payment_method_version: claimed.manualPaymentMethodVersion ?? null,
      })

      if (response.error) {
        const message = response.error.message || 'Sale sync failed.'
        const errorStatus = 'status' in response.error ? Number(response.error.status) : NaN
        const transient =
          !navigator.onLine ||
          errorStatus >= 500 ||
          /fetch|network|timeout|temporar|connection|aborted|jwt|session expired|unauthorized|not authenticated/i.test(message)
        await saveSale({
          ...claimed,
          status: transient ? 'pending' : 'needs_attention',
          lastError: transient
            ? 'Connection interrupted. Retivox will retry this saved sale.'
            : message.slice(0, 300),
        })
        if (!transient) needsAttention += 1
        continue
      }

      const result = Array.isArray(response.data) ? response.data[0] : response.data
      await saveSale({
        ...claimed,
        status: 'synced',
        syncedAt: new Date().toISOString(),
        transactionId: result?.transaction_id ? String(result.transaction_id) : null,
        lastError: null,
      })
      synced += 1
    } catch (error) {
      await saveSale({
        ...claimed,
        status: 'pending',
        lastError: error instanceof Error ? error.message.slice(0, 300) : 'Connection interrupted. Retivox will retry this saved sale.',
      })
    }
  }

  const remaining = (await getSalesForUser(userId)).filter((sale) => sale.status === 'pending' || sale.status === 'syncing')
  return { synced, needsAttention, pending: remaining.length }
}

export async function retryOfflineEmployeeSale(userId: string, id: string) {
  const sale = await getSaleForUser(userId, id)
  if (!sale || sale.status === 'synced' || sale.status === 'cancelled') {
    return { synced: 0, needsAttention: 0, pending: 0 }
  }
  if (sale.status === 'needs_attention') {
    await updateSaleIf(
      userId,
      id,
      (current) => current.status === 'needs_attention',
      (current) => ({ ...current, status: 'pending', lastError: null }),
    )
  }
  return syncOfflineEmployeeSales(userId, { saleId: id, force: true })
}

/**
 * Claims a needs-attention sale against other tabs' sync attempts, then checks
 * its stable local ID against the server before exposing any correction UI.
 * A failed or ambiguous lookup releases the claim and never means "not found".
 */
export async function verifyOfflineSaleBeforeCorrection(userId: string, id: string): Promise<OfflineSaleVerification> {
  if (!navigator.onLine) return { outcome: 'unknown' as const, message: 'Connect to the internet to verify whether this sale already reached the server.' }

  const claimed = await updateSaleIf(
    userId,
    id,
    (sale) => sale.status === 'needs_attention',
    (sale) => ({ ...sale, status: 'reviewing', lastError: 'Checking whether this sale was already accepted by the server.' }),
  )
  if (!claimed) return { outcome: 'busy' as const, message: 'This sale is syncing or already completed. Refresh its status before reviewing it.' }

  try {
    const supabase = createClient()
    const { data: session } = await supabase.auth.getSession()
    if (session.session?.user.id !== userId) throw new Error('Sign in as the employee who recorded this sale.')
    const savedSale = await getSaleForUser(userId, id)
    if (!savedSale) throw new Error('The saved sale could not be found in this account.')
    let data: Record<string, unknown> | null = null
    if (savedSale.businessId && savedSale.branchId) {
      const { data: statusRows, error } = await supabase.rpc('employee_offline_sale_acceptance_status_v1', {
        p_business_id: savedSale.businessId,
        p_branch_id: savedSale.branchId,
        p_local_id: id,
      })
      if (error) throw error
      const result = Array.isArray(statusRows) ? statusRows[0] : statusRows
      if (!result || typeof result !== 'object') throw new Error('The server returned an incomplete sale status.')
      const outcome = (result as Record<string, unknown>).outcome
      if (outcome === 'not_found') {
        return { outcome: 'not_found' as const, message: 'The server confirmed this sale has not been recorded in its saved business and branch. It is locked for correction.' }
      }
      if (outcome !== 'accepted' || !(result as Record<string, unknown>).sale || typeof (result as Record<string, unknown>).sale !== 'object') {
        throw new Error('The server could not authoritatively verify this sale.')
      }
      data = (result as Record<string, unknown>).sale as Record<string, unknown>
    } else {
      // Older queue entries do not have a saved business/branch context. This
      // scoped table read can still reconcile a visible accepted record, but
      // an empty RLS-filtered response is handled as unknown below.
      const { data: visibleSale, error } = await supabase
        .from('transactions')
        .select('id,local_id,business_id,employee_id,subtotal,discount_amount,total_amount,transaction_items(id,product_id,recovery_item_id,uom_id,quantity_in_uom,base_quantity,unit_price_at_sale,line_total,line_discount_amount,net_line_total)')
        .eq('local_id', id)
        .eq('employee_id', userId)
        .maybeSingle()
      if (error) throw error
      data = visibleSale as Record<string, unknown> | null
    }
    if (data) {
      if (String(data.employee_id) !== userId || (savedSale.businessId && String(data.business_id) !== savedSale.businessId)) {
        throw new Error('The accepted server sale does not match the saved account scope.')
      }
      const authoritativeTotal = Number(data.total_amount)
      const serverItems = Array.isArray(data.transaction_items) ? data.transaction_items as Record<string, unknown>[] : []
      if (!Number.isFinite(authoritativeTotal) || authoritativeTotal < 0 || serverItems.length === 0) {
        throw new Error('The accepted server sale did not include a complete receipt snapshot.')
      }
      const reconciledItems = savedSale.items.map((item) => {
        const matches = serverItems.filter((serverItem) =>
          String(serverItem.product_id) === item.productId
          && String(serverItem.uom_id) === item.uomId
          && Boolean(serverItem.recovery_item_id) === Boolean(item.recoveryItemId),
        )
        const quantity = matches.reduce((sum, serverItem) => sum + Number(serverItem.quantity_in_uom ?? 0), 0)
        const lineTotal = matches.reduce((sum, serverItem) => sum + Number(serverItem.line_total ?? 0), 0)
        if (!matches.length || !Number.isFinite(quantity) || Math.abs(quantity - item.quantity) > 0.0001 || !Number.isFinite(lineTotal) || lineTotal < 0) {
          throw new Error('The accepted server sale lines could not be matched to this saved receipt.')
        }
        return {
          ...item,
          originalConfirmedLineTotal: item.originalConfirmedLineTotal ?? item.confirmedLineTotal ?? null,
          confirmedLineTotal: Math.round(lineTotal * 100) / 100,
        }
      })
      const expectedGroups = new Set(savedSale.items.map((item) => `${item.productId}|${item.uomId}|${Boolean(item.recoveryItemId)}`))
      const actualGroups = new Set(serverItems.map((item) => `${String(item.product_id)}|${String(item.uom_id)}|${Boolean(item.recovery_item_id)}`))
      if (reconciledItems.length === 0 || expectedGroups.size !== actualGroups.size || [...actualGroups].some((key) => !expectedGroups.has(key))) {
        throw new Error('The accepted server sale lines could not be reconciled.')
      }
      const reconciled = await updateSaleIf(
        userId,
        id,
        (sale) => sale.status === 'reviewing',
        (sale) => ({
          ...sale,
          items: reconciledItems,
          originalTotalAmount: sale.originalTotalAmount ?? sale.totalAmount,
          totalAmount: authoritativeTotal,
          status: 'synced',
          transactionId: String(data.id),
          syncedAt: new Date().toISOString(),
          confirmedServerSnapshot: data as Record<string, unknown>,
          lastError: null,
        }),
      )
      if (!reconciled) return { outcome: 'busy' as const, message: 'This sale changed while its accepted server receipt was being reconciled. Refresh its status before continuing.' }
      return { outcome: 'accepted' as const, message: 'This sale was already accepted. Its server record has been reconciled; editing and resubmission are disabled.' }
    }
    // A normal table SELECT can return no row when RLS hides a transaction,
    // so an empty result is not authoritative proof that this sale was never
    // accepted. Keep the queue item locked until a scoped server status RPC is
    // available to distinguish "not accepted" from "not visible".
    await updateSaleIf(
      userId,
      id,
      (sale) => sale.status === 'reviewing',
      (sale) => ({ ...sale, status: 'needs_attention', lastError: 'The server did not provide an authoritative acceptance status. This sale was not changed.' }),
    )
    return { outcome: 'unknown' as const, message: 'The server could not authoritatively confirm whether this sale was recorded. No correction was made; try again after the sale status can be verified.' }
  } catch (error) {
    await updateSaleIf(
      userId,
      id,
      (sale) => sale.status === 'reviewing',
      (sale) => ({ ...sale, status: 'needs_attention', lastError: error instanceof Error ? `Could not verify server status: ${error.message}`.slice(0, 300) : 'Could not verify server status.' }),
    )
    return { outcome: 'unknown' as const, message: error instanceof Error ? `Could not verify server status: ${error.message}` : 'Could not verify server status.' }
  }
}

export async function releaseOfflineSaleCorrectionReview(userId: string, id: string) {
  return updateSaleIf(
    userId,
    id,
    (sale) => sale.status === 'reviewing',
    (sale) => ({
      ...sale,
      status: 'needs_attention',
      lastError: 'Price correction review was cancelled before saving.',
    }),
  )
}

export async function saveOfflineSalePriceCorrection(
  userId: string,
  id: string,
  confirmedLineTotals: number[],
) {
  return updateSaleIf(
    userId,
    id,
    (sale) => Boolean(sale.businessId && sale.branchId)
      && sale.status === 'reviewing'
      && sale.items.length === confirmedLineTotals.length,
    (sale) => ({
      ...sale,
      items: sale.items.map((item, index) => ({
        ...item,
        originalConfirmedLineTotal: item.originalConfirmedLineTotal ?? item.confirmedLineTotal ?? null,
        confirmedLineTotal: confirmedLineTotals[index],
        priceCorrectionConfirmed: true,
      })),
      originalTotalAmount: sale.originalTotalAmount ?? sale.totalAmount,
      status: 'needs_attention',
      lastError: 'Price correction confirmed by the operator. Review the payment difference before syncing.',
    }),
  )
}
