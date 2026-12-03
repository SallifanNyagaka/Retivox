import { LoaderCircle } from 'lucide-react'

export default function PlatformConsoleLoading() {
  return <div role="status" aria-live="polite" className="flex min-h-[52vh] w-full min-w-0 flex-col gap-5 py-5 md:py-6">
    <div className="flex items-center gap-3 rounded-xl border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
      <LoaderCircle size={20} className="animate-spin" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
      <div>
        <p className="m-0 text-sm font-semibold">Loading platform workspace</p>
        <p className="m-0 mt-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>Fetching the latest view…</p>
      </div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-xl border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} />)}
    </div>
    <div className="h-72 animate-pulse rounded-xl border" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }} aria-hidden="true" />
  </div>
}
