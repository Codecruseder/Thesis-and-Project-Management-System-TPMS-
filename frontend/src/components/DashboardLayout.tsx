import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { ROLE_LABELS } from '../types/auth'
import {
  BellIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  GraduationCapIcon,
  LogOutIcon,
  MenuIcon,
  UserIcon,
  XIcon,
} from './icons'

export interface DashboardNavItem {
  id: string
  label: string
  icon: ReactNode
  to?: string
  disabled?: boolean
  badge?: string
}

interface DashboardLayoutProps {
  pageTitle: string
  breadcrumb: string
  navItems: DashboardNavItem[]
  children: ReactNode
}

export function DashboardLayout({
  pageTitle,
  breadcrumb,
  navItems,
  children,
}: DashboardLayoutProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const headerMenusRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        headerMenusRef.current &&
        !headerMenusRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false)
        setAccountMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false)
        setAccountMenuOpen(false)
        setMobileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      navigate('/login')
    } finally {
      setLoggingOut(false)
    }
  }

  const initials =
    `${user?.first_name?.[0] ?? ''}${user?.last_name?.[0] ?? ''}`.toUpperCase() ||
    user?.email?.[0]?.toUpperCase() ||
    'U'

  const fullName =
    user ? `${user.first_name} ${user.last_name}`.trim() || user.email : ''

  return (
    <div className="flex min-h-screen bg-cool-grey text-charcoal">
      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Deep Navy Sidebar */}
      <aside
        aria-label="Dashboard sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex-col bg-navy-950 text-white transition-all duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen ${
          mobileMenuOpen ? 'flex translate-x-0' : 'hidden lg:translate-x-0'
        } ${sidebarCollapsed ? 'w-64 lg:w-20' : 'w-64'}`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <Link
            to="/"
            className="flex items-center gap-3 overflow-hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-university-600 text-white shadow-xs">
              <GraduationCapIcon className="h-5 w-5" />
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-white">
                  TPMS
                </p>
                <p
                  title="Thesis and Project Management System"
                  className="truncate text-[11px] text-white/65"
                >
                  Thesis and Project Management System
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md text-white/70 transition hover:bg-white/10 hover:text-white lg:flex"
          >
            <ChevronLeftIcon
              className={`h-4 w-4 transition-transform ${
                sidebarCollapsed ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white/75 transition hover:bg-white/10 hover:text-white lg:hidden"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Dashboard navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          {navItems.map((item) => {
            if (item.disabled || !item.to) {
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled
                  title={`${item.label} — available in an upcoming milestone`}
                  className={`flex w-full cursor-not-allowed items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-white/45 transition ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
                  }`}
                >
                  <span className="flex items-center gap-3 overflow-hidden">
                    <span className="shrink-0 text-white/45">{item.icon}</span>
                    <span
                      className={`truncate ${
                        sidebarCollapsed ? 'lg:hidden' : ''
                      }`}
                    >
                      {item.label}
                    </span>
                  </span>
                  {item.badge && (
                    <span
                      className={`rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/70 ${
                        sidebarCollapsed ? 'lg:hidden' : ''
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            }

            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.to === '/' || item.to.startsWith('/dashboard/')}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={sidebarCollapsed ? item.label : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition duration-150 ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
                  } ${
                    isActive
                      ? 'bg-university-600 text-white shadow-xs'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3 overflow-hidden">
                  <span className="shrink-0 text-white">{item.icon}</span>
                  <span
                    className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                  >
                    {item.label}
                  </span>
                </span>
              </NavLink>
            )
          })}
        </nav>

        {/* Bottom Account Summary */}
        <div className="border-t border-white/10 p-3">
          <Link
            to="/profile"
            title={sidebarCollapsed ? `${fullName} (${user?.email ?? ''})` : undefined}
            aria-label={sidebarCollapsed ? `Profile for ${fullName}` : undefined}
            onClick={() => setMobileMenuOpen(false)}
            className={`flex items-center gap-3 rounded-lg p-2 transition hover:bg-white/10 ${
              sidebarCollapsed ? 'lg:justify-center' : ''
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-university-600 text-xs font-bold text-white">
              {initials}
            </span>
            <div
              className={`min-w-0 flex-1 ${sidebarCollapsed ? 'lg:hidden' : ''}`}
            >
              <p className="truncate text-sm font-medium text-white">
                {fullName}
              </p>
              <p className="truncate text-xs text-white/65">{user?.email}</p>
            </div>
          </Link>

          <button
            type="button"
            title={sidebarCollapsed ? 'Sign out' : undefined}
            aria-label={sidebarCollapsed ? 'Sign out' : undefined}
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className={`mt-1 flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 ${
              sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
            }`}
          >
            <LogOutIcon className="h-4 w-4 shrink-0" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* White Top Navigation */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-2xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-charcoal lg:hidden"
            >
              <MenuIcon className="h-5 w-5" />
            </button>

            <div>
              <p className="text-xs font-medium text-slate-500">
                TPMS / {breadcrumb}
              </p>
              <h1 className="text-base font-bold text-charcoal sm:text-lg">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div ref={headerMenusRef} className="relative flex items-center gap-2 sm:gap-3">
            {/* Notification Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((prev) => !prev)
                  setAccountMenuOpen(false)
                }}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-university-50 hover:text-university-600"
              >
                <BellIcon className="h-4 w-4" />
              </button>

              {notificationsOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications"
                  className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg"
                >
                  <p className="text-sm font-semibold text-charcoal">
                    Notifications
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                    No notifications yet. Alerts for team invitations, advisor
                    responses, and milestone deadlines will appear here once
                    those modules are active.
                  </p>
                </div>
              )}
            </div>

            {/* Profile / Account Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen((prev) => !prev)
                  setNotificationsOpen(false)
                }}
                aria-expanded={accountMenuOpen}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-1.5 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-university-50 text-xs font-bold text-university-600">
                  {initials}
                </span>
                <div className="hidden text-left sm:block">
                  <p className="text-xs font-semibold text-charcoal">
                    {fullName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {user ? ROLE_LABELS[user.role] : ''}
                  </p>
                </div>
                <ChevronDownIcon className="h-4 w-4 text-slate-400" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg"
                >
                  <div className="border-b border-slate-100 px-4 py-2.5">
                    <p className="truncate text-sm font-semibold text-charcoal">
                      {fullName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {user?.email}
                    </p>
                  </div>
                  <Link
                    to="/profile"
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-university-50 hover:text-university-600"
                  >
                    <UserIcon className="h-4 w-4" />
                    Profile &amp; Settings
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    disabled={loggingOut}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-sm text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <LogOutIcon className="h-4 w-4" />
                    {loggingOut ? 'Signing out...' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  )
}
