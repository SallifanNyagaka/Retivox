'use client'

import { useFormStatus } from 'react-dom'
import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  pendingLabel: string
  className: string
  ariaLabel?: string
}

export function NotificationActionButton({ children, pendingLabel, className, ariaLabel }: Props) {
  const { pending } = useFormStatus()
  return (
    <button
      className={className}
      type="submit"
      disabled={pending}
      aria-busy={pending}
      aria-label={ariaLabel}
    >
      {pending ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />
          {pendingLabel}
        </span>
      ) : children}
    </button>
  )
}
