import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  NOTIFICATIONS_REFRESH_EVENT,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/auth'
import { UserAvatar } from './UserAvatar'
import { useAuth } from '../context/useAuth'
import { ROLE_LABELS, type NotificationItem } from '../types/auth'
import { getUserDisplayName, getUserProfilePicture } from '../utils/profile'
import {
  BellIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  GraduationCapIcon,
  LogOutIcon,
  MenuIcon,
  PencilIcon,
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
  const location = useLocation()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationsLoading, setNotificationsLoading] = useState(false)

  const headerMenusRef = useRef<HTMLDivElement>(null)

  const loadNotifications = useCallback(async () => {
    if (!user) return
    try {
      const data = await fetchNotifications()
      setNotifications(data.notifications)
      setUnreadCount(data.unread_count)
    } catch {
      // Silently preserve previous notification state if polling fails transiently
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    fetchNotifications(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setNotifications(data.notifications)
          setUnreadCount(data.unread_count)
        }
      })
      .catch(() => {})

    const handleRefresh = () => {
      void loadNotifications()
    }
    const handleFocus = () => {
      void loadNotifications()
    }
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    window.addEventListener('focus', handleFocus)
    const interval = window.setInterval(() => {
      void loadNotifications()
    }, 25000)

    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
      window.removeEventListener('focus', handleFocus)
      window.clearInterval(interval)
    }
  }, [loadNotifications, location.pathname, user])

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.is_read) {
      try {
        const res = await markNotificationRead(item.id)
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? res.notification : n)),
        )
        setUnreadCount(res.unread_count)
      } catch {
        // Ignore transient failure
      }
    }
    setNotificationsOpen(false)
    if (item.link) {
      navigate(item.link)
    }
  }

  const handleMarkAllRead = async () => {
    setNotificationsLoading(true)
    try {
      await markAllNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
    } finally {
      setNotificationsLoading(false)
    }
  }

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

  const fullName = getUserDisplayName(user)
  const avatarUrl = getUserProfilePicture(user)

  return (
    <div className="dashboard-canvas flex min-h-screen text-charcoal">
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
                  `relative flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition duration-150 ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
                  } ${
                    isActive
                      ? 'bg-university-600/95 text-white shadow-xs ring-1 ring-white/15'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && !sidebarCollapsed && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 bottom-1.5 left-1 w-1 rounded-full bg-sky-300"
                      />
                    )}
                    <span className="flex items-center gap-3 overflow-hidden">
                      <span className="shrink-0 text-white">{item.icon}</span>
                      <span
                        className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                      >
                        {item.label}
                      </span>
                    </span>
                    {item.badge && (
                      <span
                        className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-sky-400/20 text-sky-200'
                        } ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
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
            <UserAvatar
              src={avatarUrl}
              firstName={user?.first_name}
              lastName={user?.last_name}
              email={user?.email}
              size="sm"
              shape="circle"
              tone="navy"
            />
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
            className={`mt-1 flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-red-400 transition hover:bg-red-500/15 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60 ${
              sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
            }`}
          >
            <LogOutIcon className="h-4 w-4 shrink-0 text-red-400" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>
              {loggingOut ? 'Signing out...' : 'Sign out'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Frosted Top Navigation */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 shadow-2xs backdrop-blur-md sm:px-6 lg:px-8">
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
                  const next = !notificationsOpen
                  setNotificationsOpen(next)
                  setAccountMenuOpen(false)
                  if (next) {
                    void loadNotifications()
                  }
                }}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-university-50 hover:text-university-600"
              >
                <BellIcon className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-xs tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications"
                  className="absolute top-full right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-charcoal">
                        Notifications
                      </p>
                      {unreadCount > 0 && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 tabular-nums">
                          {unreadCount} new
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        disabled={notificationsLoading}
                        onClick={() => void handleMarkAllRead()}
                        className="cursor-pointer text-xs font-semibold text-university-600 hover:underline disabled:opacity-50"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs leading-relaxed text-slate-500">
                      No notifications yet. Team invitations, acceptance responses,
                      and research applications will appear here in real time.
                    </p>
                  ) : (
                    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {notifications.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => void handleOpenNotification(item)}
                            className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition hover:bg-university-50/60 ${
                              item.is_read ? 'bg-white' : 'bg-university-50/35'
                            }`}
                          >
                            <span
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                item.is_read ? 'bg-slate-300' : 'bg-university-600'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-charcoal">
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                                {item.message}
                              </p>
                              <p className="mt-1 text-[10px] font-medium text-slate-400">
                                {new Date(item.created_at).toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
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
                <UserAvatar
                  src={avatarUrl}
                  firstName={user?.first_name}
                  lastName={user?.last_name}
                  email={user?.email}
                  size="xs"
                  shape="circle"
                  tone="soft"
                />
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
                  className="absolute top-full right-0 z-50 mt-2 w-60 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl"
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
                    View Profile
                  </Link>
                  <Link
                    to="/profile/edit"
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 transition hover:bg-university-50 hover:text-university-600"
                  >
                    <PencilIcon className="h-4 w-4" />
                    Edit Profile
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    disabled={loggingOut}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-sm font-semibold text-red-600 transition hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <LogOutIcon className="h-4 w-4 text-red-600" />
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
