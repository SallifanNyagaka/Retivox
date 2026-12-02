/**
 * Auth layout — wraps login and register pages.
 * Full screen centered layout with Retivox background.
 */

import type { ReactNode } from 'react'
import PublicSupportLinks from '../../components/support/PublicSupportLinks'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ backgroundColor: 'var(--color-background)' }}
      className="min-h-screen w-full flex flex-col items-center justify-center gap-4 p-4"
    >
      {children}
      <PublicSupportLinks />
    </div>
  )
}
