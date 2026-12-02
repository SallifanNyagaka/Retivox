'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Activity, Archive, Bell, Building2, ChevronRight, Clock3, CreditCard,
  LayoutDashboard, LifeBuoy, LogOut, Mail, Menu, Moon, PanelLeftClose,
  PanelLeftOpen, Search, Settings, ShieldCheck, Sun, Tags, TrendingUp,
  Users, Wrench, X,
} from 'lucide-react'

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; count?: number }
type NavGroup = { label: string; items: NavItem[] }

const primaryGroups: NavGroup[] = [
  { label: 'Workspace', items: [
    { href: '/platform', label: 'Overview', icon: LayoutDashboard },
    { href: '/platform/businesses', label: 'Businesses', icon: Building2 },
    { href: '/platform/users', label: 'Users', icon: Users },
    { href: '/platform/payments#subscriptions', label: 'Subscriptions', icon: CreditCard },
    { href: '/platform/payments#revenue', label: 'Revenue', icon: TrendingUp },
  ] },
  { label: 'Operations', items: [
    { href: '/platform/integrations', label: 'Service requests', icon: Wrench },
    { href: '/platform/support', label: 'Customer support', icon: LifeBuoy },
    { href: '/platform/communications', label: 'Communications', icon: Mail },
  ] },
  { label: 'Administration', items: [
    { href: '/platform/pricing', label: 'Plans and pricing', icon: Tags },
    { href: '/platform/settings', label: 'Platform settings', icon: Settings },
    { href: '/platform/account-history', label: 'Audit history', icon: Archive },
    { href: '/platform/login-attempts', label: 'Login security', icon: ShieldCheck },
    { href: '/platform/dormant', label: 'Dormancy', icon: Clock3 },
    { href: '/platform/reviews', label: 'Reviews', icon: Activity },
    { href: '/platform/promotions', label: 'Promotions', icon: Tags },
    { href: '/platform/payments?view=configuration', label: 'Payment configuration', icon: CreditCard },
  ] },
]

function itemIsActive(pathname: string, search: string, item: NavItem) {
  const [href, query] = item.href.split('?')
  if (pathname !== href.split('#')[0]) return false
  if (!query) return pathname === '/platform' ? search.length === 0 : true
  return new URLSearchParams(query).get('view') === new URLSearchParams(search).get('view')
}

function Breadcrumbs({ pathname }: { pathname: string }) {
  const labels: Record<string, string> = {
    platform: 'Platform', businesses: 'Businesses', users: 'Users', payments: 'Payments',
    pricing: 'Plans and pricing', promotions: 'Promotions', integrations: 'Service requests',
    support: 'Customer support', communications: 'Communications', settings: 'Platform settings',
    dormant: 'Dormancy', reviews: 'Reviews', 'login-attempts': 'Login security',
    'account-history': 'Audit history',
  }
  const segments = pathname.split('/').filter(Boolean)
  return <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
    {segments.map((segment, index) => <span key={`${segment}-${index}`} className="flex min-w-0 items-center gap-1.5">
      {index > 0 ? <ChevronRight size={13} aria-hidden="true" /> : null}
      <span className={index === segments.length - 1 ? 'truncate font-semibold' : 'truncate'} style={{ color: index === segments.length - 1 ? 'var(--color-text-primary)' : undefined }}>
        {labels[segment] ?? (segment.length > 18 ? 'Business details' : segment)}
      </span>
    </span>)}
  </nav>
}

export default function PlatformConsoleShell({
  children, user, supportCount, serviceCount, logoutAction,
}: {
  children: ReactNode
  user: { name: string; email: string; role: string }
  supportCount: number | null
  serviceCount: number | null
  logoutAction: () => Promise<void>
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [dark, setDark] = useState(false)
  const search = useMemo(() => searchParams.toString(), [searchParams])

  useEffect(() => {
    const saved = window.localStorage.getItem('retivox-platform-theme')
    const enabled = saved === 'dark'
    setDark(enabled)
    document.documentElement.classList.toggle('dark', enabled)
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    window.localStorage.setItem('retivox-platform-theme', next ? 'dark' : 'light')
  }

  const groups = primaryGroups.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      count: item.label === 'Customer support' ? supportCount ?? undefined
        : item.label === 'Service requests' ? serviceCount ?? undefined : undefined,
    })),
  }))

  const nav = <nav aria-label="Platform navigation" className="flex flex-col gap-5">
    {groups.map((group) => <section key={group.label}>
      {!collapsed ? <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--color-text-muted)' }}>{group.label}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {group.items.map((item) => {
          const Icon = item.icon
          const active = itemIsActive(pathname, search, item)
          return <li key={item.href}>
            <Link href={item.href} onClick={() => setMobileOpen(false)} title={collapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors"
              style={{ color: active ? 'var(--color-primary)' : 'var(--color-text-muted)', background: active ? 'var(--color-primary-light)' : 'transparent', textDecoration: 'none' }}>
              <Icon size={17} className="shrink-0" aria-hidden="true" />
              {!collapsed ? <span className="min-w-0 flex-1 truncate">{item.label}</span> : null}
              {!collapsed && item.count ? <span className="min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold" style={{ background: 'var(--color-danger-light)', color: 'var(--color-danger)' }}>{item.count > 99 ? '99+' : item.count}</span> : null}
            </Link>
          </li>
        })}
      </ul>
    </section>)}
  </nav>

  return <div className="min-h-screen" style={{ background: 'var(--color-background)', color: 'var(--color-text-primary)', ['--platform-sidebar-width' as string]: collapsed ? '76px' : '244px' }}>
    <aside className="fixed inset-y-0 left-0 z-30 hidden border-r md:flex md:flex-col" style={{ width: collapsed ? 76 : 244, background: 'var(--color-surface)', borderColor: 'var(--color-border)', transition: 'width 160ms ease' }}>
      <div className="flex h-16 items-center justify-between border-b px-4" style={{ borderColor: 'var(--color-border)' }}>
        {!collapsed ? <Link href="/platform" className="flex items-center gap-2 font-bold tracking-tight" style={{ color: 'var(--color-primary)', textDecoration: 'none' }}><span className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: 'var(--color-primary)' }}>R</span><span>Retivox <span className="font-normal" style={{ color: 'var(--color-text-muted)' }}>Platform</span></span></Link> : <span className="mx-auto grid h-8 w-8 place-items-center rounded-lg font-bold text-white" style={{ background: 'var(--color-primary)' }}>R</span>}
        <button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="grid h-8 w-8 place-items-center rounded-md border" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)', background: 'var(--color-surface)' }}>{collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5">{nav}</div>
      <div className="border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
        <div className={`mb-2 flex items-center gap-2 ${collapsed ? 'justify-center' : ''}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold" style={{ background: 'var(--color-accent-light)', color: 'var(--color-text-primary)' }}>{user.name.slice(0,1).toUpperCase()}</span>
          {!collapsed ? <span className="min-w-0"><span className="block truncate text-xs font-semibold">{user.name}</span><span className="block truncate text-[10px] capitalize" style={{ color: 'var(--color-text-muted)' }}>{user.role}</span></span> : null}
        </div>
        {!collapsed ? <form action={logoutAction}><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold" style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)' }}><LogOut size={15} /> Sign out</button></form> : null}
      </div>
    </aside>

    {mobileOpen ? <div className="fixed inset-0 z-50 md:hidden">
      <button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-black/40" />
      <aside className="relative flex h-full w-[min(84vw,320px)] flex-col border-r p-4 shadow-xl" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
        <div className="mb-5 flex items-center justify-between"><Link href="/platform" className="font-bold" style={{ color: 'var(--color-primary)', textDecoration: 'none' }}>Retivox Platform</Link><button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={19} /></button></div>
        <div className="min-h-0 flex-1 overflow-y-auto">{nav}</div>
        <form action={logoutAction} className="pt-4"><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold" style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)' }}><LogOut size={16} /> Sign out</button></form>
      </aside>
    </div> : null}

    <div className="min-h-screen md:ml-[var(--platform-sidebar-width)]" style={{ transition: 'margin 160ms ease' }}>
      <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-3 border-b px-4 py-2 md:px-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
        <button type="button" aria-label="Open navigation" onClick={() => setMobileOpen(true)} className="grid h-9 w-9 place-items-center rounded-md border md:hidden" style={{ borderColor: 'var(--color-border)' }}><Menu size={18} /></button>
        <div className="hidden min-w-48 flex-1 md:block"><Breadcrumbs pathname={pathname} /></div>
        <form action="/platform/businesses" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 md:max-w-sm" style={{ height: 38, borderColor: 'var(--color-border)', background: 'var(--color-background)' }}>
          <Search size={15} style={{ color: 'var(--color-text-muted)' }} />
          <input name="search" aria-label="Search businesses and users" placeholder="Search businesses or users" className="w-full min-w-0 bg-transparent text-xs outline-none" style={{ color: 'var(--color-text-primary)' }} />
        </form>
        <Link href="/platform/support" aria-label={`Platform notifications${supportCount ? `, ${supportCount} open support requests` : ''}`} className="relative grid h-9 w-9 place-items-center rounded-lg border" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>
          <Bell size={17} />{(supportCount ?? 0) > 0 ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-bold text-white" style={{ background: 'var(--color-danger)' }}>{(supportCount ?? 0) > 9 ? '9+' : supportCount}</span> : null}
        </Link>
        <button type="button" onClick={toggleTheme} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} className="grid h-9 w-9 place-items-center rounded-lg border" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        <div className="hidden max-w-44 text-right sm:block"><p className="truncate text-xs font-semibold">{user.name}</p><p className="truncate text-[10px] capitalize" style={{ color: 'var(--color-text-muted)' }}>{user.role} · {user.email}</p></div>
      </header>
      <div className="px-4 pt-3 md:hidden"><Breadcrumbs pathname={pathname} /></div>
      <main className="mx-auto w-full max-w-[1600px] px-4 py-5 md:px-6 md:py-6">{children}</main>
    </div>
  </div>
}
