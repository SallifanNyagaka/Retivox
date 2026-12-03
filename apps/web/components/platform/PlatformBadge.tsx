import type { ReactNode } from 'react'
import { Badge, type BadgeVariant } from '../ui/Badge'

export function formatPlatformLabel(value: string) {
  return value.replaceAll('_', ' ').replace(/\bmpesa\b/gi, 'M-Pesa').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

/** Platform-only presentation wrapper. Status text is formatted without changing stored values. */
export function PlatformBadge({ variant, children }: { variant: BadgeVariant; children: ReactNode }) {
  const label = typeof children === 'string'
    ? formatPlatformLabel(children)
    : children

  return <Badge variant={variant}>{label}</Badge>
}
