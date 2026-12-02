import type { ReactNode } from 'react'
import { requirePlatformUser } from '../../../lib/platform/auth'
import { createServiceRoleClient } from '../../../lib/supabase/admin'
import { logoutPlatformUser } from '../actions'
import PlatformConsoleShell from './PlatformConsoleShell'

export default async function PlatformConsoleLayout({ children }: { children: ReactNode }) {
  const user = await requirePlatformUser()
  const serviceClient = createServiceRoleClient()
  const [supportResult, serviceResult] = await Promise.all([
    serviceClient.from('customer_support_tickets').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress', 'awaiting_customer']),
    serviceClient.from('integration_setup_requests').select('id', { count: 'exact', head: true }).in('status', ['requested', 'quoted', 'awaiting_information', 'awaiting_payment', 'in_progress', 'verification']),
  ])

  return <PlatformConsoleShell
    user={user}
    supportCount={supportResult.error ? null : supportResult.count ?? 0}
    serviceCount={serviceResult.error ? null : serviceResult.count ?? 0}
    logoutAction={logoutPlatformUser}
  >{children}</PlatformConsoleShell>
}
