'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PlatformSubmitButton } from './PlatformSubmitButton'
import {
  Activity, Archive, Bell, Building2, ChevronRight, Clock3, CreditCard, Download,
  LayoutDashboard, LifeBuoy, LogOut, Mail, Menu, Moon, PanelLeftClose,
  PanelLeftOpen, Search, Settings, ShieldCheck, Sun, Tags, TrendingUp,
  Users, Wrench, X,
} from 'lucide-react'

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; view?: string; count?: number }
type NavGroup = { label: string; items: NavItem[] }

const primaryGroups: NavGroup[] = [
  { label: 'Workspace', items: [
    { href: '/platform', label: 'Overview', icon: LayoutDashboard },
    { href: '/platform/businesses', label: 'Businesses', icon: Building2 },
    { href: '/platform/users', label: 'Users', icon: Users },
  ] },
  { label: 'Finance', items: [
    { href: '/platform/payments?view=subscriptions', view: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
    { href: '/platform/payments?view=revenue', view: 'revenue', label: 'Revenue', icon: TrendingUp },
    { href: '/platform/payments?view=overview', view: 'overview', label: 'Payments', icon: CreditCard },
    { href: '/platform/pricing', label: 'Plans and pricing', icon: Tags },
    { href: '/platform/promotions', label: 'Promotions', icon: Tags },
  ] },
  { label: 'Customer operations', items: [
    { href: '/platform/integrations', label: 'Service requests', icon: Wrench },
    { href: '/platform/support', label: 'Customer support', icon: LifeBuoy },
    { href: '/platform/communications', label: 'Communications', icon: Mail },
    { href: '/platform/reviews', label: 'Reviews', icon: Activity },
    { href: '/platform/dormant', label: 'Dormancy', icon: Clock3 },
  ] },
  { label: 'Administration', items: [
    { href: '/platform/releases', label: 'Application releases', icon: Download },
    { href: '/platform/settings', label: 'Platform settings', icon: Settings },
    { href: '/platform/login-attempts', label: 'Login security', icon: ShieldCheck },
    { href: '/platform/account-history', label: 'Audit history', icon: Archive },
  ] },
]

function itemIsActive(pathname: string, search: string, item: NavItem) {
  if (pathname !== item.href.split('?')[0]) return false
  if (pathname === '/platform') return search.length === 0
  if (pathname !== '/platform/payments') return true
  const requestedView = new URLSearchParams(search).get('view') ?? 'overview'
  const view = requestedView === 'payments' ? 'transactions' : requestedView
  return (item.view ?? 'overview') === view
}

const breadcrumbLabels: Record<string, string> = {
  platform: 'Overview', businesses: 'Businesses', users: 'Users', payments: 'Payments',
  pricing: 'Plans and pricing', promotions: 'Promotions', integrations: 'Service requests',
  support: 'Customer support', communications: 'Communications', settings: 'Platform settings',
  dormant: 'Dormancy', reviews: 'Reviews', 'login-attempts': 'Login security',
  'account-history': 'Audit history', releases: 'Application releases',
}

function Breadcrumbs({ pathname, search }: { pathname: string; search: string }) {
  const segments = pathname.split('/').filter(Boolean)
  const view = pathname === '/platform/payments' ? new URLSearchParams(search).get('view') : null
  const first = segments[1]
  const area = ['businesses', 'users'].includes(first) ? 'Workspace'
    : ['payments', 'pricing', 'promotions'].includes(first) ? 'Finance'
      : ['integrations', 'support', 'communications', 'reviews', 'dormant'].includes(first) ? 'Customer operations' : 'Administration'
  const trail = [area, ...segments.slice(1).map((segment) => breadcrumbLabels[segment] ?? (segment.length > 18 ? 'Business details' : segment))]
  if (segments.length === 1) trail.splice(0, trail.length, 'Workspace', 'Overview')
  if (view) trail.push(({ configuration: 'Configuration', review: 'Pending review', transactions: 'Transactions', payments: 'Transactions', subscriptions: 'Subscriptions', revenue: 'Revenue' } as Record<string, string>)[view] ?? 'Payments')
  return <nav aria-label="Breadcrumb" className="platform-breadcrumbs">
    {trail.map((label, index) => <span key={`${label}-${index}`} className="platform-breadcrumb-item">
      {index > 0 ? <ChevronRight size={14} aria-hidden="true" /> : null}
      <span aria-current={index === trail.length - 1 ? 'page' : undefined}>{label}</span>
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
  const [mobileOpen, setMobileOpen] = useState(false)
  const [desktopCollapsed, setDesktopCollapsed] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [dark, setDark] = useState(false)
  const navRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const search = useMemo(() => searchParams.toString(), [searchParams])

  useEffect(() => {
    const saved = window.localStorage.getItem('retivox-platform-theme')
    const enabled = saved === 'dark'
    setDark(enabled)
    document.documentElement.classList.toggle('dark', enabled)
    const media = window.matchMedia('(max-width: 959px)')
    const updateViewport = () => setIsMobile(media.matches)
    updateViewport()
    media.addEventListener('change', updateViewport)
    return () => media.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const firstButton = navRef.current?.querySelector<HTMLButtonElement>('[data-drawer-close]')
    firstButton?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        menuButtonRef.current?.focus()
      }
      if (event.key === 'Tab' && navRef.current) {
        const controls = [...navRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')]
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileOpen])

  useEffect(() => { setMobileOpen(false) }, [pathname, search])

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

  return <div className={`platform-console${desktopCollapsed ? ' is-collapsed' : ''}`} data-mobile-open={mobileOpen}>
    {mobileOpen ? <button type="button" aria-label="Close navigation" onClick={() => { setMobileOpen(false); menuButtonRef.current?.focus() }} className="platform-backdrop" /> : null}
    <aside ref={navRef} role={isMobile && mobileOpen ? 'dialog' : undefined} aria-label="Platform navigation panel" aria-modal={isMobile && mobileOpen ? true : undefined} aria-hidden={isMobile && !mobileOpen} inert={isMobile && !mobileOpen} className="platform-sidebar">
      <div className="platform-sidebar-brand">
        <Link href="/platform" className="platform-brand-link" aria-label="Retivox developer console">
          <span className="platform-brand-mark">R</span>
          <span className="platform-brand-copy"><strong>Retivox</strong><small>Developer console</small></span>
        </Link>
        <button type="button" data-drawer-close aria-label={isMobile ? 'Close navigation' : desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={isMobile ? 'Close navigation' : desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => { if (isMobile) { setMobileOpen(false); menuButtonRef.current?.focus() } else { setDesktopCollapsed((value) => !value) } }} className="platform-sidebar-toggle">
          {isMobile ? <X size={18} /> : desktopCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <nav aria-label="Platform navigation" className="platform-nav-scroll">
        {groups.map((group) => <section key={group.label} className="platform-nav-group">
          <h2 className="platform-nav-heading">{group.label}</h2>
          <ul>
            {group.items.map((item) => {
              const Icon = item.icon
              const active = itemIsActive(pathname, search, item)
              return <li key={item.href}>
                <Link href={item.href} title={desktopCollapsed ? item.label : undefined} aria-current={active ? 'page' : undefined} className={`platform-nav-link${active ? ' is-active' : ''}`}>
                  <Icon size={19} aria-hidden="true" />
                  <span className="platform-nav-label">{item.label}</span>
                  {item.count ? <span className="platform-nav-count">{item.count > 99 ? '99+' : item.count}</span> : null}
                </Link>
              </li>
            })}
          </ul>
        </section>)}
      </nav>
      <div className="platform-sidebar-account">
        <div className="platform-profile" title={`${user.name} Â· ${user.email} Â· ${user.role}`}>
          <span className="platform-avatar" aria-hidden="true">{user.name.slice(0,1).toUpperCase()}</span>
          <span className="platform-profile-copy" title={`${user.name} Â· ${user.email}`}>
            <strong>{user.name}</strong><small>{user.email}</small><span>{user.role}</span>
          </span>
        </div>
        <form action={logoutAction} className="platform-logout-form">
          <PlatformSubmitButton title="Sign out" aria-label="Sign out" pendingText="Signing outâ€¦" className="platform-logout"><LogOut size={17} /><span>Sign out</span></PlatformSubmitButton>
        </form>
      </div>
    </aside>
    <div className="platform-workspace">
      <header className="platform-topbar">
        <button ref={menuButtonRef} type="button" aria-label={isMobile ? 'Open navigation' : desktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={isMobile ? mobileOpen : !desktopCollapsed} onClick={() => isMobile ? setMobileOpen(true) : setDesktopCollapsed((value) => !value)} className="platform-menu-button">
          {isMobile ? <Menu size={19} /> : desktopCollapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
        <Breadcrumbs pathname={pathname} search={search} />
        <form action="/platform/businesses" className="platform-global-search">
          <Search size={17} aria-hidden="true" />
          <input name="search" aria-label="Search businesses and users" placeholder="Search businesses or users" />
          <PlatformSubmitButton aria-label="Search businesses and users" title="Search" pendingText="â€¦" className="platform-search-submit">Search</PlatformSubmitButton>
        </form>
        <div className="platform-topbar-actions">
          <Link href="/platform/support" aria-label={`Platform notifications${supportCount ? `, ${supportCount} open support requests` : ''}`} title="Notifications" className="platform-icon-button">
            <Bell size={18} />{(supportCount ?? 0) > 0 ? <span className="platform-notification-count">{(supportCount ?? 0) > 9 ? '9+' : supportCount}</span> : null}
          </Link>
          <button type="button" onClick={toggleTheme} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'} className="platform-icon-button">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
        <div className="platform-topbar-profile" title={`${user.name} Â· ${user.email}`}>
          <span>{user.name}</span><small>{user.role}</small>
        </div>
      </header>
      <main className="platform-page-content">{children}</main>
    </div>
  </div>
}
