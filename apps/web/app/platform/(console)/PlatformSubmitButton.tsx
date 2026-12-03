'use client'

import { useFormStatus } from 'react-dom'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  children: ReactNode
  pendingText?: string
}

export function PlatformSubmitButton({
  children,
  pendingText = 'Working…',
  disabled,
  className = '',
  style,
  ...props
}: Props) {
  const { pending } = useFormStatus()

  return <button
    {...props}
    type="submit"
    disabled={disabled || pending}
    aria-busy={pending || undefined}
    className={`inline-flex items-center justify-center gap-2 disabled:cursor-wait ${className}`}
    style={{ ...style, ...(pending ? { opacity: 0.72 } : {}) }}
  >
    {pending ? <><LoaderCircle size={15} className="animate-spin" aria-hidden="true" /><span>{pendingText}</span></> : children}
  </button>
}
