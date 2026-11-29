import { createServer, type Server } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import ts from 'typescript'

const employeeId = 'employee-pwa-test'
const businessId = 'business-pwa-test'
const branchId = 'branch-pwa-test'
const productId = 'product-pwa-test'
const uomId = 'uom-pwa-test'
const installedBrowser = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync)

const moduleSourcePath = resolve(process.cwd(), 'lib/pwa/offlineEmployeeSales.ts')
const moduleSource = readFileSync(moduleSourcePath, 'utf8')
  .replace("import { createClient } from '../supabase/client'", 'const createClient = () => (window as any).__supabaseMock')
  .replace(/^export\s+/gm, '')
const transpiledModule = ts.transpileModule(moduleSource, {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
}).outputText
const browserHarness = `${transpiledModule}
window.__offlineSalesApi = {
  queueOfflineEmployeeSale,
  listOfflineEmployeeSales,
  syncOfflineEmployeeSales,
  verifyOfflineSaleBeforeCorrection,
  saveOfflineSalePriceCorrection,
  retryOfflineEmployeeSale,
}
window.__readOfflineSale = async (id) => {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('retivox-pwa', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  return new Promise((resolve, reject) => {
    const request = database.transaction('offline_employee_sales', 'readonly').objectStore('offline_employee_sales').get(id)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => { database.close(); resolve(request.result ?? null) }
  })
}
`

let server: Server
let testOrigin = ''

if (installedBrowser) test.use({ launchOptions: { executablePath: installedBrowser } })

test.beforeAll(async () => {
  server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><html><head><title>Retivox PWA queue test</title></head><body></body></html>')
  })
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  testOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()))
})

async function prepareBrowser(page: Page) {
  await page.goto(testOrigin)
  await page.addScriptTag({ content: browserHarness })
  await page.evaluate((userId) => {
    const scope = window as any
    scope.__supabaseMock = {
      saleResponses: [],
      statusResponse: { data: [{ outcome: 'unknown', sale: null }], error: null },
      legacyResponse: { data: null, error: null },
      saleCalls: [],
      statusCalls: [],
      saleStarted: null,
      resolveSale: null,
      auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) },
      rpc: async (name: string, args: Record<string, unknown>) => {
        if (name === 'employee_offline_sale_acceptance_status_v1') {
          scope.__supabaseMock.statusCalls.push(args)
          if (scope.__supabaseMock.waitForStatus) {
            return new Promise((resolve) => { scope.__supabaseMock.resolveStatus = () => resolve(scope.__supabaseMock.statusResponse) })
          }
          return scope.__supabaseMock.statusResponse
        }
        if (name === 'employee_record_transaction_offline_with_payment_method_v1') {
          scope.__supabaseMock.saleCalls.push(args)
          if (scope.__supabaseMock.waitForSale) {
            return new Promise((resolve) => {
              scope.__supabaseMock.resolveSale = (response: unknown) => resolve(response)
              scope.__supabaseMock.saleStarted?.()
            })
          }
          return scope.__supabaseMock.saleResponses.shift() ?? {
            data: [{ transaction_id: 'server-transaction-pwa-test', status: 'recorded', total_amount: 10 }],
            error: null,
          }
        }
        throw new Error(`Unexpected RPC ${name}`)
      },
      from: () => {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => scope.__supabaseMock.legacyResponse,
        }
        return query
      },
    }
}, employeeId)
}

function saleInput(overrides: Record<string, unknown> = {}) {
  return {
    userId: employeeId,
    businessId,
    branchId,
    items: [{
      productId,
      uomId,
      quantity: 1,
      recoveryItemId: null,
      expectedBranchId: branchId,
      confirmedLineTotal: 10,
    }],
    paymentMethod: 'cash',
    amountPaid: 4,
    amountTendered: 10,
    totalAmount: 10,
    isCredit: true,
    discountAmount: 0,
    customerName: 'PWA test customer',
    customerPhone: '254700000111',
    customerEmail: 'pwa-test@example.invalid',
    dueDate: '2026-12-15',
    mpesaRefCode: null,
    recordedAt: '2026-11-29T09:00:00.000Z',
    ...overrides,
  }
}

async function queueSale(page: Page, input = saleInput()) {
  return page.evaluate(async (sale) => (window as any).__offlineSalesApi.queueOfflineEmployeeSale(sale), input)
}

async function makeSaleNeedsAttention(page: Page, input = saleInput()) {
  const sale = await queueSale(page, input)
  await page.evaluate(() => {
    (window as any).__supabaseMock.saleResponses.push({
      data: null,
      error: { message: 'A product price changed since checkout.', status: 400 },
    })
  })
  const summary = await page.evaluate(async (userId) => (window as any).__offlineSalesApi.syncOfflineEmployeeSales(userId), employeeId)
  expect(summary.needsAttention).toBe(1)
  return sale
}

function authoritativeSale(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id: 'authoritative-transaction-pwa-test',
    local_id: id,
    business_id: businessId,
    branch_id: branchId,
    employee_id: employeeId,
    subtotal: 12,
    discount_amount: 0,
    total_amount: 12,
    recorded_at: '2026-11-29T09:00:00.000Z',
    status: 'recorded',
    transaction_items: [{
      id: 'server-item-pwa-test',
      product_id: productId,
      recovery_item_id: null,
      uom_id: uomId,
      quantity_in_uom: 1,
      base_quantity: 1,
      unit_price_at_sale: 12,
      line_total: 12,
      line_discount_amount: 0,
      net_line_total: 12,
    }],
    ...overrides,
  }
}

test.describe('PWA offline sale correction in a real browser with mocked Auth/API', () => {
  test('reconciles an accepted queued sale from the authoritative receipt without changing payment evidence', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate((snapshot) => {
      (window as any).__supabaseMock.statusResponse = { data: [{ outcome: 'accepted', sale: snapshot }], error: null }
    }, authoritativeSale(sale.id))

    const result = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    const saved = await page.evaluate(async (id) => (window as any).__readOfflineSale(id), sale.id)

    expect(result.outcome).toBe('accepted')
    expect(saved.id).toBe(sale.id)
    expect(saved.status).toBe('synced')
    expect(saved.transactionId).toBe('authoritative-transaction-pwa-test')
    expect(saved.totalAmount).toBe(12)
    expect(saved.items[0].confirmedLineTotal).toBe(12)
    expect(saved.amountPaid).toBe(4)
    expect(saved.amountTendered).toBe(10)
    expect(saved.customerName).toBe('PWA test customer')
    expect(saved.customerPhone).toBe('254700000111')
    expect(saved.customerEmail).toBe('pwa-test@example.invalid')
    expect(saved.confirmedServerSnapshot.total_amount).toBe(12)
    expect((await page.evaluate(() => (window as any).__supabaseMock.saleCalls)).length).toBe(1)
  })

  test('completes an authorized not-found correction and syncs the same local ID', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = { data: [{ outcome: 'not_found', sale: null }], error: null }
    })

    const result = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    expect(result.outcome).toBe('not_found')

    const corrected = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })
    expect(corrected.status).toBe('needs_attention')
    expect(corrected.items[0].originalConfirmedLineTotal).toBe(10)
    expect(corrected.items[0].confirmedLineTotal).toBe(10)
    expect(corrected.items[0].priceCorrectionConfirmed).toBe(true)

    await page.evaluate(() => {
      (window as any).__supabaseMock.saleResponses.push({
        data: [{ transaction_id: 'corrected-transaction-pwa-test', status: 'recorded', total_amount: 10 }],
        error: null,
      })
    })
    const summary = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.retryOfflineEmployeeSale(userId, id),
    { userId: employeeId, id: sale.id })
    const calls = await page.evaluate(() => (window as any).__supabaseMock.saleCalls)
    const saved = await page.evaluate(async (id) => (window as any).__readOfflineSale(id), sale.id)

    expect(summary.synced).toBe(1)
    expect(calls.at(-1).p_local_id).toBe(sale.id)
    expect(calls.at(-1).p_items[0].priceCorrectionConfirmed).toBe(true)
    expect(calls.at(-1).p_items[0].expectedBranchId).toBe(branchId)
    expect(saved.id).toBe(sale.id)
    expect(saved.transactionId).toBe('corrected-transaction-pwa-test')
    expect(saved.amountPaid).toBe(4)
    expect(saved.totalAmount).toBe(10)
  })

  test('unknown status prevents correction and keeps the queued sale intact', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = { data: [], error: null }
    })

    const result = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    const correction = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })
    const saved = await page.evaluate(async (id) => (window as any).__readOfflineSale(id), sale.id)

    expect(result.outcome).toBe('unknown')
    expect(correction).toBeNull()
    expect(saved.status).toBe('needs_attention')
    expect(saved.items[0].priceCorrectionConfirmed).toBeUndefined()
    expect(saved.id).toBe(sale.id)
  })

  test('business and branch scope errors fail closed', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = {
        data: null,
        error: { message: 'The saved sale branch can no longer be verified', status: 42501 },
      }
    })

    const result = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    const calls = await page.evaluate(() => (window as any).__supabaseMock.statusCalls)
    const correction = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })

    expect(result.outcome).toBe('unknown')
    expect(calls[0]).toEqual({ p_business_id: businessId, p_branch_id: branchId, p_local_id: sale.id })
    expect(correction).toBeNull()
  })

  test('a business scope mismatch is unknown and cannot authorize correction', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page, saleInput({ businessId: 'different-business', branchId: 'different-branch' }))
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = {
        data: null,
        error: { message: 'Unable to verify this saved sale', status: 42501 },
      }
    })

    const result = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    const correction = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })
    const statusCall = await page.evaluate(() => (window as any).__supabaseMock.statusCalls[0])

    expect(result.outcome).toBe('unknown')
    expect(statusCall.p_business_id).toBe('different-business')
    expect(correction).toBeNull()
  })

  test('a sync accepting the original after status verification cannot duplicate it during correction retry', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = { data: [{ outcome: 'not_found', sale: null }], error: null }
    })
    const verification = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    expect(verification.outcome).toBe('not_found')
    await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })

    await page.evaluate(() => {
      const mock = (window as any).__supabaseMock
      mock.serverTransactions = [{ localId: mock.saleCalls[0].p_local_id, paymentCount: 1 }]
      mock.saleResponses.push({
        data: null,
        error: { message: 'Local sale ID was already used with different sale details', status: 409 },
      })
    })
    const retry = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.retryOfflineEmployeeSale(userId, id),
    { userId: employeeId, id: sale.id })
    const state = await page.evaluate(async (id) => ({
      sale: await (window as any).__readOfflineSale(id),
      serverTransactions: (window as any).__supabaseMock.serverTransactions,
      saleCalls: (window as any).__supabaseMock.saleCalls,
    }), sale.id)

    expect(retry.needsAttention).toBe(1)
    expect(state.sale.id).toBe(sale.id)
    expect(state.sale.amountPaid).toBe(4)
    expect(state.sale.status).toBe('needs_attention')
    expect(state.serverTransactions).toHaveLength(1)
    expect(state.serverTransactions[0].paymentCount).toBe(1)
    expect(state.saleCalls.at(-1).p_local_id).toBe(sale.id)
  })

  test('an in-flight sync owns the queue claim and cannot be duplicated by correction review', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await queueSale(page)
    await page.evaluate(() => {
      const mock = (window as any).__supabaseMock
      mock.waitForSale = true
      mock.saleStarted = () => { mock.saleStartedResolve?.() }
      mock.saleStartedPromise = new Promise<void>((resolve) => { mock.saleStartedResolve = resolve })
    })
    const syncPromise = page.evaluate(async (userId) =>
      (window as any).__offlineSalesApi.syncOfflineEmployeeSales(userId), employeeId)
    await page.evaluate(() => (window as any).__supabaseMock.saleStartedPromise)

    const review = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    const beforeResolve = await page.evaluate(() => ({
      calls: (window as any).__supabaseMock.saleCalls.length,
      statusChecks: (window as any).__supabaseMock.statusCalls.length,
    }))
    await page.evaluate(() => {
      const mock = (window as any).__supabaseMock
      mock.resolveSale({ data: [{ transaction_id: 'one-transaction-only', total_amount: 10 }], error: null })
    })
    const summary = await syncPromise

    expect(review.outcome).toBe('busy')
    expect(beforeResolve.calls).toBe(1)
    expect(beforeResolve.statusChecks).toBe(0)
    expect(summary.synced).toBe(1)
    expect((await page.evaluate(() => (window as any).__supabaseMock.saleCalls)).length).toBe(1)
  })

  test('interrupted correction survives reload and legacy unscoped rows remain protected', async ({ page }) => {
    await prepareBrowser(page)
    const sale = await makeSaleNeedsAttention(page)
    await page.evaluate(() => {
      (window as any).__supabaseMock.statusResponse = { data: [{ outcome: 'not_found', sale: null }], error: null }
    })
    const verification = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: sale.id })
    expect(verification.outcome).toBe('not_found')
    await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: sale.id })

    await page.reload()
    await page.addScriptTag({ content: browserHarness })
    await page.evaluate((userId) => {
      const scope = window as any
      scope.__supabaseMock = {
        saleResponses: [{ data: [{ transaction_id: 'recovered-transaction', total_amount: 10 }], error: null }],
        statusResponse: { data: [], error: null },
        saleCalls: [], statusCalls: [],
        auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) },
        rpc: async (name: string, args: unknown) => {
          if (name !== 'employee_record_transaction_offline_with_payment_method_v1') throw new Error(`Unexpected RPC ${name}`)
          scope.__supabaseMock.saleCalls.push(args)
          return scope.__supabaseMock.saleResponses.shift()
        },
        from: () => { throw new Error('Scoped sale unexpectedly used table fallback') },
      }
    }, employeeId)
    const recovered = await page.evaluate(async (id) => (window as any).__readOfflineSale(id), sale.id)
    expect(recovered.status).toBe('needs_attention')
    expect(recovered.items[0].originalConfirmedLineTotal).toBe(10)
    expect(recovered.amountPaid).toBe(4)
    const retry = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.retryOfflineEmployeeSale(userId, id),
    { userId: employeeId, id: sale.id })
    expect(retry.synced).toBe(1)
    expect((await page.evaluate(() => (window as any).__supabaseMock.saleCalls[0])).p_local_id).toBe(sale.id)

    await page.goto(testOrigin)
    await page.addScriptTag({ content: browserHarness })
    await page.evaluate((userId) => {
      const scope = window as any
      scope.__supabaseMock = {
        saleResponses: [{ data: null, error: { message: 'A product price changed since checkout.', status: 400 } }],
        statusResponse: { data: [], error: null },
        legacyResponse: { data: null, error: null },
        saleCalls: [], statusCalls: [],
        auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) },
        rpc: async (name: string, args: unknown) => {
          scope.__supabaseMock.saleCalls.push(args)
          return scope.__supabaseMock.saleResponses.shift()
        },
        from: () => {
          const query = { select: () => query, eq: () => query, maybeSingle: async () => scope.__supabaseMock.legacyResponse }
          return query
        },
      }
    }, employeeId)
    const legacy = await queueSale(page, saleInput({
      businessId: null,
      branchId: null,
      items: [{ productId, uomId, quantity: 1, recoveryItemId: null }],
    }))
    await page.evaluate(async (userId) => (window as any).__offlineSalesApi.syncOfflineEmployeeSales(userId), employeeId)
    const legacyResult = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.verifyOfflineSaleBeforeCorrection(userId, id),
    { userId: employeeId, id: legacy.id })
    const legacyCorrection = await page.evaluate(async ({ userId, id }) =>
      (window as any).__offlineSalesApi.saveOfflineSalePriceCorrection(userId, id, [10]),
    { userId: employeeId, id: legacy.id })
    const legacySaved = await page.evaluate(async (id) => (window as any).__readOfflineSale(id), legacy.id)

    expect(legacyResult.outcome).toBe('unknown')
    expect(legacyCorrection).toBeNull()
    expect(legacySaved.status).toBe('needs_attention')
    expect(legacySaved.amountPaid).toBe(4)
    expect(legacySaved.id).toBe(legacy.id)
  })
})
