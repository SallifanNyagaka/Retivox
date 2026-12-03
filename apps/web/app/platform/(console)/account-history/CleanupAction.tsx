'use client'

import { useActionState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { retryAccountLifecycleCleanup, type LifecycleCleanupState } from '../actions'

const initial: LifecycleCleanupState = { error: null, success: false }

export default function CleanupAction({ operationId }: { operationId: string }) {
  const [state, action, pending] = useActionState(retryAccountLifecycleCleanup, initial)
  return (
    <form action={action} className="flex flex-col items-start gap-1">
      <input type="hidden" name="operationId" value={operationId} />
      <button type="submit" disabled={pending} className="rounded-lg px-3 py-2 text-xs font-bold" style={{ background: '#17634b', color: 'white', opacity: pending ? 0.6 : 1 }}>
        {pending ? <><LoaderCircle size={13} className="mr-1 inline animate-spin" />Retrying…</> : 'Retry Auth cleanup'}
      </button>
      {state.error ? <span role="status" className="max-w-48 text-xs text-red-700">{state.error}</span> : null}
      {state.message ? <span role="status" className="text-xs text-emerald-700">{state.message}</span> : null}
    </form>
  )
}
